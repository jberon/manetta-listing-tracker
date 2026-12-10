import test from "node:test";
import assert from "node:assert/strict";
import { classifyProviderFailure, decideProviderRefresh, providerScopesMatch, PROVIDER_FRESH_SUCCESS_MS } from "./providerRefreshPolicy";

const now = new Date("2026-01-02T12:00:00.000Z");

test("provider failures distinguish quota, auth, coverage, and transient errors", () => {
  assert.equal(classifyProviderFailure({ status: 429, message: "slow down" }, now).failureKind, "rate_limited");
  assert.equal(classifyProviderFailure({ status: 403, message: "monthly quota limit exceeded" }, now).failureKind, "quota_exhausted");
  assert.equal(classifyProviderFailure({ status: 403, message: "invalid API key authentication" }, now).failureKind, "authentication");
  assert.equal(classifyProviderFailure({ status: 403, message: "unsupported coverage area" }, now).failureKind, "permanent");
  assert.equal(classifyProviderFailure({ status: 403, message: "API key is not associated with an active subscription" }, now).failureKind, "configuration");
  assert.equal(classifyProviderFailure({ status: 403, message: "billing is inactive" }, now).failureKind, "configuration");
  assert.equal(classifyProviderFailure({ status: 503, message: "unavailable" }, now).failureKind, "transient");
  assert.equal(classifyProviderFailure({ status: "configuration", message: "missing setting" }, now).failureKind, "configuration");
});

test("provider cooldown honors retry metadata and otherwise is conservative", () => {
  assert.equal(
    classifyProviderFailure({ status: 429, retryAfter: "120" }, now).nextAttemptAt,
    "2026-01-02T12:02:00.000Z",
  );
  assert.equal(
    classifyProviderFailure({ status: 403, message: "quota exceeded" }, now).nextAttemptAt,
    "2026-01-03T12:00:00.000Z",
  );
});

test("refresh policy reuses fresh success and opens durable quota circuits", () => {
  const reused = decideProviderRefresh([{ completedAt: new Date(now.getTime() - 1000), health: { status: "ok" } }], now);
  assert.equal(reused.action, "reuse");
  assert.equal(PROVIDER_FRESH_SUCCESS_MS, 18 * 60 * 60 * 1000);
  const cooldown = decideProviderRefresh([{
    completedAt: now,
    health: { status: "error", failureKind: "quota_exhausted", nextAttemptAt: "2026-01-03T12:00:00.000Z" },
  }], now);
  assert.equal(cooldown.action, "cooldown");
  assert.equal(decideProviderRefresh([{
    health: { status: "error", failureKind: "rate_limited", nextAttemptAt: "2026-01-02T13:00:00.000Z" },
  }], now).action, "cooldown");
});

test("Parse Crexi partial coverage cannot be reused as exhaustive inventory", () => {
  const decision = decideProviderRefresh([{
    completedAt: new Date(now.getTime() - 1000),
    health: {
      status: "fresh",
      provider: "Parse Crexi",
      coverage: {
        mode: "bounded-page-search",
        status: "partial",
        exhaustive: false,
      },
    },
  }], now);
  assert.equal(decision.action, "refresh");
});

test("failed runs cannot reuse their timestamp or fall through to an older success", () => {
  const decision = decideProviderRefresh([
    {
      completedAt: null,
      health: { status: "failed", lastSuccessAt: "2026-01-02T11:59:59.000Z" },
    },
    {
      completedAt: new Date(now.getTime() - 1000),
      health: { status: "fresh" },
    },
  ], now);
  assert.equal(decision.action, "refresh");
});

const broadScope = {
  anchorAddress: "135 Greenwood Ave, Midland Park, NJ",
  anchorLatitude: 41.0,
  anchorLongitude: -74.1,
  maxDrivingMiles: 10,
  allowedClasses: ["commercial", "industrial", "mixed-use", "land", "multi-family"],
  usePreference: "broad",
  includeResidentialFallbacks: true,
  maxAllInBudget: 2_000_000,
  activeAlerts: true,
};

test("provider scope matching is directional for classes and radius", () => {
  const narrow = {
    ...broadScope,
    maxDrivingMiles: 7,
    allowedClasses: ["commercial", "industrial"],
    usePreference: "industrial-first",
    includeResidentialFallbacks: false,
  };
  assert.equal(providerScopesMatch(broadScope, narrow), true);
  assert.equal(providerScopesMatch(narrow, broadScope), false);
  assert.equal(providerScopesMatch(broadScope, { ...broadScope, maxDrivingMiles: 11 }), false);
  assert.equal(providerScopesMatch({ ...broadScope, maxDrivingMiles: 7 }, broadScope), false);
});

test("provider scope ignores evaluation-only changes but rejects a different anchor", () => {
  assert.equal(providerScopesMatch(broadScope, {
    ...broadScope,
    maxAllInBudget: 500_000,
    activeAlerts: false,
    plannedBuildingSqft: 9_000,
    parkingProgramSqft: 20_000,
    siteConstraintReservePercent: 50,
    projectStrategy: "new_construction",
    newConstructionAllowance: 300_000,
  }), true);
  assert.equal(providerScopesMatch(broadScope, { ...broadScope, anchorLatitude: 41.1 }), false);
  const withoutCoordinates = { ...broadScope, anchorLatitude: undefined, anchorLongitude: undefined };
  assert.equal(providerScopesMatch(
    withoutCoordinates,
    { ...withoutCoordinates, anchorAddress: "135  Greenwood Ave., Midland Park NJ" },
  ), true);
});

test("provider scope identity prevents reuse across providers or discovery versions", () => {
  const parseScope = {
    ...broadScope,
    provider: "parse-crexi",
    sourceVersion: "crexi-search-properties-detail-v1",
    scopeVersion: "crexi-nj-bbox-commercial-v1",
  };
  assert.equal(providerScopesMatch(parseScope, parseScope), true);
  assert.equal(providerScopesMatch(parseScope, { ...parseScope, provider: "legacy-provider" }), false);
  assert.equal(providerScopesMatch(parseScope, { ...parseScope, sourceVersion: "crexi-search-properties-detail-v2" }), false);
  assert.equal(providerScopesMatch(parseScope, { ...parseScope, scopeVersion: "crexi-other-scope-v1" }), false);
});