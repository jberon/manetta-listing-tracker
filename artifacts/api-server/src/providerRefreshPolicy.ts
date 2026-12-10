export const PROVIDER_FRESH_SUCCESS_MS = 18 * 60 * 60 * 1000;

type ProviderScope = {
  provider?: unknown;
  sourceVersion?: unknown;
  scopeVersion?: unknown;
  anchorAddress?: unknown;
  anchorLatitude?: unknown;
  anchorLongitude?: unknown;
  maxDrivingMiles?: unknown;
  maxAllInBudget?: unknown;
  allowedClasses?: unknown;
  usePreference?: unknown;
  includeResidentialFallbacks?: unknown;
};

function normalizedAddress(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  return value.toLowerCase().replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();
}

function hasCoordinates(scope: ProviderScope): scope is ProviderScope & {
  anchorLatitude: number;
  anchorLongitude: number;
} {
  return typeof scope.anchorLatitude === "number" && Number.isFinite(scope.anchorLatitude) &&
    typeof scope.anchorLongitude === "number" && Number.isFinite(scope.anchorLongitude);
}

function requestedResidentialFallbacks(scope: ProviderScope): boolean {
  return scope.usePreference !== "industrial-first" || scope.includeResidentialFallbacks === true;
}

/**
 * Directional inventory-scope compatibility: previous discovery may satisfy
 * current discovery, but a narrower previous request cannot satisfy a broader one.
 */
export function providerScopesMatch(previous: unknown, current: unknown): boolean {
  if (!previous || !current || typeof previous !== "object" || typeof current !== "object") return false;
  const prior = previous as ProviderScope;
  const next = current as ProviderScope;
  for (const key of ["provider", "sourceVersion", "scopeVersion"] as const) {
    if ((prior[key] !== undefined || next[key] !== undefined) && prior[key] !== next[key]) return false;
  }
  if (hasCoordinates(prior) && hasCoordinates(next)) {
    if (prior.anchorLatitude !== next.anchorLatitude || prior.anchorLongitude !== next.anchorLongitude) return false;
  } else {
    const priorAddress = normalizedAddress(prior.anchorAddress);
    const nextAddress = normalizedAddress(next.anchorAddress);
    if (!priorAddress || !nextAddress || priorAddress !== nextAddress) return false;
  }
  if (
    typeof prior.maxDrivingMiles !== "number" ||
    typeof next.maxDrivingMiles !== "number" ||
    !Number.isFinite(prior.maxDrivingMiles) ||
    !Number.isFinite(next.maxDrivingMiles) ||
    prior.maxDrivingMiles < next.maxDrivingMiles
  ) return false;
  if (
    typeof prior.maxAllInBudget !== "number" ||
    typeof next.maxAllInBudget !== "number" ||
    !Number.isFinite(prior.maxAllInBudget) ||
    !Number.isFinite(next.maxAllInBudget) ||
    prior.maxAllInBudget < next.maxAllInBudget
  ) return false;
  if (!Array.isArray(prior.allowedClasses) || !Array.isArray(next.allowedClasses)) return false;
  const priorClasses = new Set(prior.allowedClasses.filter((value): value is string => typeof value === "string"));
  if (!next.allowedClasses.every(value => typeof value === "string" && priorClasses.has(value))) return false;
  if (requestedResidentialFallbacks(next) && !requestedResidentialFallbacks(prior)) return false;
  return true;
}

export type ProviderFailureKind =
  | "quota_exhausted"
  | "authentication"
  | "rate_limited"
  | "transient"
  | "configuration"
  | "permanent";

export type ProviderFailureInput = {
  status?: number | "configuration" | "network";
  message?: string;
  retryAfter?: string | number | Date;
  resetAt?: string | number | Date;
};

const duration = {
  quota_exhausted: 24 * 60 * 60 * 1000,
  authentication: 24 * 60 * 60 * 1000,
  rate_limited: 60 * 60 * 1000,
  transient: 5 * 60 * 1000,
  configuration: 24 * 60 * 60 * 1000,
  permanent: 12 * 60 * 60 * 1000,
} satisfies Record<ProviderFailureKind, number>;

function metadataDate(value: ProviderFailureInput["retryAfter"], now: Date): Date | undefined {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === "number") {
    const milliseconds = value > 10_000_000_000 ? value : value > 1_000_000_000 ? value * 1000 : now.getTime() + value * 1000;
    const parsed = new Date(milliseconds);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
  }
  if (typeof value !== "string" || !value.trim()) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return metadataDate(seconds, now);
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export function classifyProviderFailure(input: ProviderFailureInput, now = new Date()) {
  const message = (input.message || "").toLowerCase();
  let failureKind: ProviderFailureKind;
  if (input.status === "configuration") failureKind = "configuration";
  else if (/\b(quota|monthly limit|subscription limit|usage limit|exceeded.*limit)\b/.test(message)) failureKind = "quota_exhausted";
  else if (input.status === 429) failureKind = "rate_limited";
  else if (/\b(billing|subscription (?:is )?inactive|inactive subscription|active subscription|subscription required|not subscribed|not authorized for lease coverage)\b/.test(message)) failureKind = "configuration";
  else if (/\b(authentication|unauthenticated|invalid (api )?key|missing (api )?key|not authorized|unauthorized)\b/.test(message) || input.status === 401) failureKind = "authentication";
  else if (/\b(coverage|not covered|unsupported (area|market|property))\b/.test(message)) failureKind = "permanent";
  else if (input.status === "network" || (typeof input.status === "number" && input.status >= 500)) failureKind = "transient";
  else failureKind = "permanent";
  const supplied = metadataDate(input.resetAt, now) ?? metadataDate(input.retryAfter, now);
  const conservative = new Date(now.getTime() + duration[failureKind]);
  const nextAttemptAt = supplied && supplied > now ? supplied : conservative;
  return { failureKind, nextAttemptAt: nextAttemptAt.toISOString() };
}

export type ProviderRunState = {
  completedAt?: Date | string | null;
  health?: Record<string, unknown> | null;
};

export type ProviderRefreshDecision =
  | { action: "refresh"; reason: string }
  | { action: "reuse"; reason: string; lastSuccessAt: string; nextRefreshAt: string }
  | { action: "cooldown"; reason: string; failureKind: ProviderFailureKind; nextAttemptAt: string };

function dateOf(value: unknown): Date | undefined {
  if (!(typeof value === "string" || value instanceof Date)) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function decideProviderRefresh(
  history: ProviderRunState[],
  now = new Date(),
  freshMs = PROVIDER_FRESH_SUCCESS_MS,
): ProviderRefreshDecision {
  for (const entry of history) {
    const health = entry.health || {};
    const nextAttempt = dateOf(health.nextAttemptAt);
    const kind = health.failureKind;
    if (
      nextAttempt && nextAttempt > now &&
      ["quota_exhausted", "authentication", "rate_limited", "configuration", "permanent"].includes(String(kind))
    ) {
      return {
        action: "cooldown",
        reason: `Circuit open after ${String(kind)} failure`,
        failureKind: kind as ProviderFailureKind,
        nextAttemptAt: nextAttempt.toISOString(),
      };
    }
    const status = health.status;
    if (["fresh", "ok", "degraded", "cached"].includes(String(status))) {
      if (
        ["Parse Crexi", "Parse CBRE"].includes(String(health.provider)) &&
        (!health.coverage || typeof health.coverage !== "object" ||
          (health.coverage as Record<string, unknown>).exhaustive !== true)
      ) {
        return {
          action: "refresh",
          reason: "Latest Parse Crexi discovery does not prove exhaustive live-search coverage",
        };
      }
      const lastSuccess = dateOf(health.lastSuccessAt) ?? dateOf(entry.completedAt);
      if (lastSuccess && now.getTime() - lastSuccess.getTime() < freshMs) {
        return {
          action: "reuse",
          reason: "Latest compatible provider discovery is still fresh",
          lastSuccessAt: lastSuccess.toISOString(),
          nextRefreshAt: new Date(lastSuccess.getTime() + freshMs).toISOString(),
        };
      }
      break;
    }
    // A failed run must not fall through to an older successful timestamp:
    // the latest attempted refresh is the boundary for reuse decisions.
    if (["failed", "error"].includes(String(status))) break;
  }
  return { action: "refresh", reason: "No fresh compatible success or open circuit" };
}