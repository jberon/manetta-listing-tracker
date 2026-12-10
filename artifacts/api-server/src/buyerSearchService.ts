import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "./db";
import { buyerCandidates, buyerDueDiligence, buyerEvidence, buyerNotifications, buyerResults, buyerSearchRuns, buyerSearches, buyerSearchChanges, DEFAULT_BUYER_SEARCH } from "@workspace/db";
import { buyerSearchCriteriaSchema, insertBuyerSearchSchema } from "@workspace/db";
import { evaluateBuyerCandidate, deriveCapacityEstimate, buyerEvidenceInputSchema, buyerChecklistInputSchema, capacityEvidenceStatus, criteriaSnapshotsMatch, isAdministrativeWardLabel, resolveResidentialDevelopmentEvidence, resolveZoningEvidence } from "./buyerRequirements";
import { createNominatimGeocoder, createOsrmRouter, routeWithinDrivingRadius, straightLineMiles, type RouteResult } from "./geospatial";
import { commercialCandidateStorageValues, type CommercialCandidate } from "./commercialRentcast";
import { CREXI_MAX_DETAIL_REQUESTS, CREXI_SEARCH_SCOPE_VERSION, CREXI_SOURCE_VERSION, CrexiCoverageError } from "./commercialCrexi";
import { CBRE_MAX_DETAIL_REQUESTS, CBRE_SEARCH_SCOPE_VERSION, CBRE_SOURCE_VERSION, CbreCoverageError } from "./commercialCbre";
import { cbreStateFromAddress } from "./commercialCbre";
import { getCommercialInventoryProvider } from "./commercialProviders";
import {
  RESEARCH_SCOPE_VERSION,
  RESEARCH_SOURCE_VERSION,
  enrichReviewedResearchCandidates,
  searchCommercialResearch,
} from "./commercialResearch";
import { NJTPA_ZONING_ATLAS_SOURCE_TITLE, fetchOfficialZoning, selectNewOfficialEvidence, type FetchLike, type OfficialDistrictEvidence } from "./officialZoning";
import { classifyProviderFailure, decideProviderRefresh, providerScopesMatch, PROVIDER_FRESH_SUCCESS_MS } from "./providerRefreshPolicy";

const CHECKLIST = ["ownership/title", "zoning", "buildability/site plan", "parking/capacity", "utilities", "environmental", "access/traffic", "price/terms"];
const health = (
  crexi: Record<string, unknown> = {},
  geocoding: Record<string, unknown> = { status: "not_checked", provider: "nominatim" },
  cbre: Record<string, unknown> = {},
  research: Record<string, unknown> = {},
) => ({
  crexi,
  cbre,
  research,
  geocoding,
  routing: { status: "ok", provider: "osrm" } as Record<string, unknown>,
  officialZoning: { status: "not_checked", provider: NJTPA_ZONING_ATLAS_SOURCE_TITLE } as Record<string, unknown>,
});
function candidateKey(source: string, id: string) { return `${source}:${id}`; }
const RESEARCH_ANCHOR = { latitude: 40.9954885, longitude: -74.1507129 };
const RESEARCH_ELIGIBLE_RADIUS_MILES = 12;

function researchEligibility(criteria: {
  anchorAddress: string;
  anchorLatitude?: number;
  anchorLongitude?: number;
  includeResearchLeads?: boolean;
}) {
  if (criteria.includeResearchLeads === true) {
    return { eligible: true, reason: "explicit_search_eligibility" };
  }
  const address = criteria.anchorAddress.toLowerCase();
  if (/\bmidland\s+park\b|\b07432\b/.test(address)) {
    return { eligible: true, reason: "intended_buyer_anchor_location" };
  }
  if (criteria.anchorLatitude !== undefined && criteria.anchorLongitude !== undefined) {
    const miles = straightLineMiles(RESEARCH_ANCHOR, {
      latitude: criteria.anchorLatitude,
      longitude: criteria.anchorLongitude,
    });
    if (miles <= RESEARCH_ELIGIBLE_RADIUS_MILES) {
      return { eligible: true, reason: "anchor_within_research_source_area", miles };
    }
  }
  return {
    eligible: false,
    reason: "anchor_outside_research_source_area",
  };
}

function retainedCandidate(snapshot: Record<string, unknown>): CommercialCandidate | undefined {
  const source = typeof snapshot.source === "string" ? snapshot.source : undefined;
  const sourceId = typeof snapshot.sourceId === "string" ? snapshot.sourceId : undefined;
  const address = typeof snapshot.address === "string" ? snapshot.address : undefined;
  if (!source || !sourceId || !address) return undefined;
  const value = <T>(key: string) => snapshot[key] == null ? undefined : snapshot[key] as T;
  const freshness = value<string | Date>("freshnessAt");
  const providerEvidence = value<Record<string, unknown>>("providerEvidence");
  const transactionType = value<CommercialCandidate["transactionType"]>("transactionType") ||
    (providerEvidence?.transactionType === "lease" ? "lease" : undefined);
  return {
    source,
    sourceId,
    address,
    latitude: value<number>("latitude"),
    longitude: value<number>("longitude"),
    rawPropertyType: value<string>("rawPropertyType"),
    normalizedClass: value<CommercialCandidate["normalizedClass"]>("normalizedClass") || "unknown",
    askingPrice: value<number>("askingPrice"),
    buildingSqft: value<number>("buildingSqft"),
    lotSqft: value<number>("lotSqft"),
    listingUrl: value<string>("listingUrl"),
    freshnessAt: freshness instanceof Date ? freshness.toISOString() : freshness,
    unitCount: value<number>("unitCount"),
    parking: value<number>("parking"),
    parcelId: value<string>("parcelId"),
    zoning: value<string>("zoning"),
    providerEvidence,
    transactionType,
    leaseRate: value<number>("leaseRate") ?? (typeof providerEvidence?.leaseRate === "number" ? providerEvidence.leaseRate : undefined),
    leaseRateUnit: value<string>("leaseRateUnit") ?? (typeof providerEvidence?.leaseRateUnit === "string" ? providerEvidence.leaseRateUnit : undefined),
    leaseTerm: value<string>("leaseTerm") ?? (typeof providerEvidence?.leaseTerm === "string" ? providerEvidence.leaseTerm : undefined),
    raw: value<Record<string, unknown>>("raw") || snapshot,
  };
}

function isPostgresError(error: unknown, code: string): boolean {
  let current = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth++) {
    if ((current as { code?: string }).code === code) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

type EvidenceRecord = typeof buyerEvidence.$inferSelect;
type CandidateRecord = typeof buyerCandidates.$inferSelect;

function evidenceText(record: EvidenceRecord | undefined, field: string): string | undefined {
  if (!record?.value || typeof record.value !== "object") return undefined;
  const value = (record.value as Record<string, unknown>)[field];
  return typeof value === "string" ? value : undefined;
}

function evaluateStoredCandidate(
  criteria: Parameters<typeof evaluateBuyerCandidate>[0],
  candidate: CandidateRecord,
  evidence: EvidenceRecord[],
  drivingMiles?: number,
) {
  const latestByField = new Map<string, EvidenceRecord>();
  for (const record of evidence) if (!latestByField.has(record.field)) latestByField.set(record.field, record);
  const resolvedZoning = resolveZoningEvidence(evidence.filter(record => record.field === "zoning"));
  const zoning = resolvedZoning?.record;
  const zoningDesignation = candidate.zoning || evidenceText(zoning, "designation");
  const residentialDevelopment = resolveResidentialDevelopmentEvidence(
    evidence.filter(record => record.field === "residentialDevelopment"),
  )?.evidence;
  const capacityRecord = latestByField.get("siteCapacityVehicles");
  const capacity = capacityRecord?.status !== "unknown" && typeof capacityRecord?.value === "number"
    ? capacityRecord.value
    : undefined;
  const estimated = deriveCapacityEstimate(candidate.lotSqft ?? undefined, candidate.buildingSqft ?? undefined);
  return evaluateBuyerCandidate(criteria, {
    ...candidate,
    normalizedClass: candidate.normalizedClass || undefined,
    askingPrice: candidate.askingPrice ?? undefined,
    transactionType: candidate.providerEvidence?.transactionType === "lease" ? "lease" : undefined,
    buildingSqft: candidate.buildingSqft ?? undefined,
    lotSqft: candidate.lotSqft ?? undefined,
    unitCount: candidate.unitCount ?? undefined,
    zoningVerified: latestByField.get("zoning")?.status === "pass" ? true : latestByField.get("zoning")?.status === "fail" ? false : undefined,
    buildabilityVerified: latestByField.get("buildability")?.status === "pass" ? true : latestByField.get("buildability")?.status === "fail" ? false : undefined,
    siteCapacityVehicles: capacity ?? candidate.parking ?? estimated?.vehicles,
    siteCapacityEstimate: capacity === undefined && candidate.parking == null && estimated !== undefined,
    siteCapacityVerified: capacity !== undefined,
    siteCapacityPotentialVehicles: estimated?.vehicles,
    siteAreaConsistency: candidate.providerEvidence?.siteAreaConsistency === "inconsistent"
      ? "inconsistent"
      : candidate.providerEvidence?.siteAreaConsistency === "consistent"
        ? "consistent"
        : candidate.providerEvidence?.siteAreaConsistency === "unknown"
          ? "unknown"
          : undefined,
    constructionCostVerified: candidate.providerEvidence?.constructionCostVerified === true,
    zoning: zoningDesignation,
    landUse: typeof candidate.providerEvidence?.landUse === "string" ? candidate.providerEvidence.landUse : undefined,
    evidenceSource: candidate.source,
    zoningEvidenceStatus: resolvedZoning?.parsed.compatibility,
    zoningEvidenceSource: zoning?.source || undefined,
    zoningEvidenceDate: zoning?.observedAt?.toISOString(),
    zoningEvidenceAuthoritative: resolvedZoning?.parsed.authoritative,
    zoningEvidenceUrl: evidenceText(zoning, "sourceUrl"),
    zoningEvidenceConfidence: evidenceText(zoning, "confidence"),
    zoningEvidenceAmbiguous: zoning?.value && typeof zoning.value === "object"
      ? (zoning.value as { ambiguous?: unknown }).ambiguous === true
      : undefined,
    zoningEvidenceDefinition: evidenceText(zoning, "definition"),
    zoningEvidenceMunicipality: evidenceText(zoning, "municipality"),
    residentialDevelopmentEvidence: residentialDevelopment,
  } as any, drivingMiles);
}

export type BuyerSearchServiceOptions = {
  leaseDurationMs?: number;
  heartbeatIntervalMs?: number;
  failedRunRetryBackoffMs?: number;
  /** Retained as a type-compatible no-op for callers from the retired provider. */
  loopnetSaleQueries?: unknown[];
  loopnetApiKey?: string;
  skipPaidProviders?: boolean;
  /** Development-only curated research leads and bounded LoopNet probe. */
  enableResearchLeads?: boolean;
};

type BuyerRunScheduleState = {
  status: string;
  startedAt: Date;
  completedAt: Date | null;
  leaseExpiresAt: Date | null;
};

export function buyerSearchRunsAreDue(
  runs: BuyerRunScheduleState[],
  windowStart: Date | number,
  now = new Date(),
  failedRunRetryBackoffMs = 15 * 60 * 1000,
) {
  const threshold = windowStart instanceof Date ? windowStart.getTime() : windowStart;
  if (runs.some(run =>
    run.status === "completed" &&
    run.startedAt.getTime() >= threshold
  )) return false;
  if (runs.some(run =>
    run.status === "running" &&
    run.leaseExpiresAt !== null &&
    run.leaseExpiresAt.getTime() > now.getTime()
  )) return false;
  const latestFailedAt = Math.max(
    ...runs
      .filter(run => run.status === "failed")
      .map(run => (run.completedAt || run.startedAt).getTime()),
    Number.NEGATIVE_INFINITY,
  );
  return latestFailedAt === Number.NEGATIVE_INFINITY ||
    now.getTime() - latestFailedAt >= failedRunRetryBackoffMs;
}

export class BuyerSearchService {
  private readonly leaseDurationMs: number;
  private readonly heartbeatIntervalMs: number;
  private readonly failedRunRetryBackoffMs: number;
  private readonly enableResearchLeads: boolean;
  private readonly loopnetApiKey?: string;

  constructor(options: BuyerSearchServiceOptions = {}) {
    this.leaseDurationMs = options.leaseDurationMs ?? 30 * 60 * 1000;
    this.heartbeatIntervalMs = options.heartbeatIntervalMs ?? 5 * 60 * 1000;
    this.failedRunRetryBackoffMs = options.failedRunRetryBackoffMs ?? 15 * 60 * 1000;
    this.loopnetApiKey = options.loopnetApiKey;
    const configuredResearch = process.env.BUYER_RESEARCH_LEADS_ENABLED;
    const defaultResearchEnabled = configuredResearch === "true";
    this.enableResearchLeads = options.enableResearchLeads ?? defaultResearchEnabled;
  }

  async ensureDefault() {
    const [existing] = await db.select().from(buyerSearches).where(eq(buyerSearches.name, DEFAULT_BUYER_SEARCH.name));
    if (existing) {
      const parsed = buyerSearchCriteriaSchema.parse(existing.criteria);
      const researchOptIn = (parsed as typeof parsed & { includeResearchLeads?: boolean }).includeResearchLeads;
      if (!parsed.businessUseRequired ||
        (!parsed.multiUnitAllowed && parsed.anchorAddress === DEFAULT_BUYER_SEARCH.criteria.anchorAddress) ||
        (existing.name === DEFAULT_BUYER_SEARCH.name && researchOptIn !== true)) {
        const criteria = { ...parsed, ...DEFAULT_BUYER_SEARCH.criteria, anchorAddress: parsed.anchorAddress, anchorLatitude: parsed.anchorLatitude, anchorLongitude: parsed.anchorLongitude, maxDrivingMiles: parsed.maxDrivingMiles, maxAllInBudget: parsed.maxAllInBudget, constructionAllowance: parsed.constructionAllowance, activeAlerts: parsed.activeAlerts };
        const [updated] = await db.update(buyerSearches).set({ criteria, updatedAt: new Date() }).where(eq(buyerSearches.id, existing.id)).returning();
        await db.insert(buyerSearchChanges).values({ searchId: existing.id, action: "business_compatibility_migration", before: existing, after: updated });
        return updated;
      }
      return existing;
    }
    const [created] = await db.insert(buyerSearches).values({ name: DEFAULT_BUYER_SEARCH.name, criteria: DEFAULT_BUYER_SEARCH.criteria, status: "active" }).onConflictDoNothing().returning();
    if (created) return created;
    const [concurrent] = await db.select().from(buyerSearches).where(eq(buyerSearches.name, DEFAULT_BUYER_SEARCH.name));
    return concurrent;
  }
  async list() {
    const rows = await db.select().from(buyerSearches).where(sql`${buyerSearches.status} <> 'deleted'`).orderBy(desc(buyerSearches.updatedAt));
    return rows.map(row => ({ ...row, criteria: buyerSearchCriteriaSchema.parse(row.criteria) }));
  }
  async get(id: string) {
    const [row] = await db.select().from(buyerSearches).where(eq(buyerSearches.id, id));
    return row ? { ...row, criteria: buyerSearchCriteriaSchema.parse(row.criteria) } : undefined;
  }
  async changes(id: string, limit = 50) {
    return db.select().from(buyerSearchChanges).where(eq(buyerSearchChanges.searchId, id)).orderBy(desc(buyerSearchChanges.createdAt)).limit(limit);
  }
  async create(input: unknown) {
    const data = insertBuyerSearchSchema.parse(input);
    return db.transaction(async (tx) => {
      const [created] = await tx.insert(buyerSearches).values({ name: data.name, criteria: data.criteria, status: data.status || "active" }).returning();
      await tx.insert(buyerSearchChanges).values({ searchId: created.id, action: "create", after: created });
      return created;
    });
  }
  async update(id: string, input: unknown) {
    const parsed = insertBuyerSearchSchema.partial().parse(input);
    return db.transaction(async (tx) => {
      const [current] = await tx.select().from(buyerSearches).where(eq(buyerSearches.id, id));
      if (!current || current.status === "deleted") return undefined;
      const currentCriteria = buyerSearchCriteriaSchema.parse(current.criteria);
      const criteria = parsed.criteria && parsed.criteria.anchorAddress !== currentCriteria.anchorAddress
        ? { ...parsed.criteria, anchorLatitude: undefined, anchorLongitude: undefined }
        : parsed.criteria;
      const [updated] = await tx.update(buyerSearches).set({ ...parsed, criteria, updatedAt: new Date() }).where(eq(buyerSearches.id, id)).returning();
      await tx.insert(buyerSearchChanges).values({ searchId: id, action: "update", before: current, after: updated });
      return updated;
    });
  }
  async duplicate(id: string, name: string) {
    return db.transaction(async (tx) => {
      const [source] = await tx.select().from(buyerSearches).where(eq(buyerSearches.id, id));
      if (!source) return undefined;
      const requestedName = name.trim() || `${source.name} (Copy)`;
      const existingNames = new Set(
        (await tx.select({ name: buyerSearches.name }).from(buyerSearches)).map(row => row.name),
      );
      for (let copyNumber = 1; copyNumber <= 100; copyNumber++) {
        const candidateName = copyNumber === 1
          ? requestedName
          : `${requestedName} (${copyNumber})`;
        if (existingNames.has(candidateName)) continue;
        const [created] = await tx.insert(buyerSearches)
          .values({ name: candidateName, criteria: buyerSearchCriteriaSchema.parse(source.criteria), status: "active" })
          .onConflictDoNothing({ target: buyerSearches.name })
          .returning();
        if (!created) {
          existingNames.add(candidateName);
          continue;
        }
        await tx.insert(buyerSearchChanges).values({ searchId: created.id, action: "duplicate", before: source, after: created });
        return created;
      }
      throw new Error("Could not allocate a unique duplicate workspace name");
    });
  }
  async setStatus(id: string, status: "active" | "paused" | "deleted") {
    return db.transaction(async (tx) => {
      const [before] = await tx.select().from(buyerSearches).where(eq(buyerSearches.id, id));
      if (!before) return undefined;
      const [updated] = await tx.update(buyerSearches).set({ status, updatedAt: new Date() }).where(eq(buyerSearches.id, id)).returning();
      await tx.insert(buyerSearchChanges).values({ searchId: id, action: status === "deleted" ? "delete" : "status", before, after: updated });
      return updated;
    });
  }
  async enrichOfficialZoning(id: string, options: { fetch?: FetchLike; timeoutMs?: number } = {}) {
    const search = await this.get(id);
    if (!search) throw Object.assign(new Error("Search not found"), { statusCode: 404 });
    const [latestRun] = await db
      .select()
      .from(buyerSearchRuns)
      .where(and(eq(buyerSearchRuns.searchId, id), eq(buyerSearchRuns.status, "completed")))
      .orderBy(desc(buyerSearchRuns.completedAt))
      .limit(1);
    const [mostRecentRun] = await db
      .select()
      .from(buyerSearchRuns)
      .where(eq(buyerSearchRuns.searchId, id))
      .orderBy(desc(buyerSearchRuns.startedAt))
      .limit(1);
    const emptySummary = {
      queried: 0,
      matched: 0,
      created: 0,
      unchanged: 0,
      outsideCoverage: 0,
      failed: 0,
    };
    if (!latestRun) {
      return {
        summary: emptySummary,
        health: {
          status: "not_checked",
          provider: NJTPA_ZONING_ATLAS_SOURCE_TITLE,
          ...emptySummary,
          message: "No completed buyer-search results are available to enrich",
        },
      };
    }
    const rows = await db
      .select({ result: buyerResults, candidate: buyerCandidates })
      .from(buyerResults)
      .innerJoin(buyerCandidates, eq(buyerCandidates.id, buyerResults.candidateId))
      .where(eq(buyerResults.runId, latestRun.id));
    const coordinateRows = rows.filter((row): row is typeof row & {
      candidate: CandidateRecord & { latitude: number; longitude: number };
    } => row.candidate.latitude != null && row.candidate.longitude != null);
    let matches: Array<OfficialDistrictEvidence | undefined> = [];
    let providerError: string | undefined;
    if (coordinateRows.length) {
      try {
        matches = await fetchOfficialZoning(
          coordinateRows.map(row => ({
            latitude: row.candidate.latitude,
            longitude: row.candidate.longitude,
          })),
          options,
        );
      } catch (error) {
        matches = coordinateRows.map(() => undefined);
        providerError = error instanceof Error ? error.message : "Official zoning provider unavailable";
      }
    }
    const candidateIds = rows.map(row => row.candidate.id);
    const retainedEvidence = candidateIds.length
      ? await db
        .select()
        .from(buyerEvidence)
        .where(and(eq(buyerEvidence.searchId, id), inArray(buyerEvidence.candidateId, candidateIds)))
        .orderBy(desc(buyerEvidence.observedAt))
      : [];
    const matched = coordinateRows.flatMap((row, index) =>
      matches[index] ? [{ candidateId: row.candidate.id, evidence: matches[index]! }] : []);
    const toCreate = selectNewOfficialEvidence(retainedEvidence, matched);
    const now = new Date();
    const createdRecords: EvidenceRecord[] = toCreate.map(({ candidateId, evidence }) => ({
      id: randomUUID(),
      searchId: id,
      candidateId,
      field: "zoning",
      status: evidence.compatibility === "incompatible" ? "fail" : "unknown",
      value: evidence,
      source: NJTPA_ZONING_ATLAS_SOURCE_TITLE,
      note: "Automatic official district evidence; intended use is unconfirmed unless separately determined.",
      observedAt: now,
    }));
    const evidenceByCandidate = new Map<string, EvidenceRecord[]>();
    for (const record of [...createdRecords, ...retainedEvidence]) {
      evidenceByCandidate.set(record.candidateId, [
        ...(evidenceByCandidate.get(record.candidateId) || []),
        record,
      ]);
    }
    const matchByCandidate = new Map(matched.map(item => [item.candidateId, item.evidence]));
    const retainedDistrictByCandidate = new Map<string, OfficialDistrictEvidence>();
    for (const record of retainedEvidence) {
      if (retainedDistrictByCandidate.has(record.candidateId) || !record.value || typeof record.value !== "object") continue;
      const value = record.value as Partial<OfficialDistrictEvidence>;
      if (value.kind === "automatic_official_district" && typeof value.designation === "string") {
        retainedDistrictByCandidate.set(record.candidateId, value as OfficialDistrictEvidence);
      }
    }
    const criteria = buyerSearchCriteriaSchema.parse(search.criteria);
    await db.transaction(async tx => {
      if (createdRecords.length) await tx.insert(buyerEvidence).values(createdRecords);
      for (const row of rows) {
        const district = matchByCandidate.get(row.candidate.id) || retainedDistrictByCandidate.get(row.candidate.id);
        const districtZoning = district && !isAdministrativeWardLabel(district.designation)
          ? district.designation
          : null;
        const replaceLegacyWardZoning = Boolean(
          isAdministrativeWardLabel(row.candidate.zoning) ||
          (district && !row.candidate.zoning),
        );
        const candidate = replaceLegacyWardZoning
          ? { ...row.candidate, zoning: districtZoning }
          : row.candidate;
        if (replaceLegacyWardZoning) {
          await tx.update(buyerCandidates)
             .set({ zoning: districtZoning, updatedAt: now })
             .where(eq(buyerCandidates.id, row.candidate.id));
        }
        const evaluation = evaluateStoredCandidate(
          criteria,
          candidate,
          evidenceByCandidate.get(row.candidate.id) || [],
          row.result.drivingMiles ?? undefined,
        );
        await tx.update(buyerResults).set({
          candidateSnapshot: { ...candidate } as unknown as Record<string, unknown>,
          bucket: evaluation.bucket,
          overall: evaluation.overall,
          evaluations: evaluation.evaluations as unknown as Record<string, unknown>,
          evaluatedAt: now,
        }).where(eq(buyerResults.id, row.result.id));
      }
    });
    const summary = {
      queried: coordinateRows.length,
      matched: matched.length,
      created: createdRecords.length,
      unchanged: matched.length - createdRecords.length,
      outsideCoverage: providerError ? 0 : coordinateRows.length - matched.length,
      failed: providerError ? coordinateRows.length : 0,
    };
    const enrichmentHealth = {
      status: providerError ? "error" : coordinateRows.length ? "ok" : "not_checked",
      provider: NJTPA_ZONING_ATLAS_SOURCE_TITLE,
      ...summary,
      ...(providerError
        ? { message: providerError }
        : coordinateRows.length
          ? {}
          : { message: "Latest completed results do not have coordinates" }),
    };
    const healthRuns = mostRecentRun && mostRecentRun.id !== latestRun.id
      ? [latestRun, mostRecentRun]
      : [latestRun];
    for (const run of healthRuns) {
      await db.update(buyerSearchRuns).set({
        providerStatus: {
          ...((run.providerStatus && typeof run.providerStatus === "object")
            ? run.providerStatus
            : {}),
          officialZoning: enrichmentHealth,
        },
      }).where(eq(buyerSearchRuns.id, run.id));
    }
    return {
      summary,
      health: enrichmentHealth,
    };
  }
  async updateEvidence(candidateId: string, input: unknown) {
    const data = buyerEvidenceInputSchema.parse(input);
    const search = await this.get(data.searchId);
    if (!search) throw new Error("Buyer search not found");
    const membership = await db.select({ id: buyerResults.id })
      .from(buyerResults)
      .innerJoin(buyerSearchRuns, eq(buyerSearchRuns.id, buyerResults.runId))
      .where(and(eq(buyerResults.candidateId, candidateId), eq(buyerSearchRuns.searchId, data.searchId)))
      .limit(1);
    if (!membership.length) throw new Error("Candidate is not part of the specified search");
    const criteria = buyerSearchCriteriaSchema.parse(search.criteria);
    if (data.field === "siteCapacityVehicles" && typeof data.value === "number") {
      const derivedStatus = capacityEvidenceStatus(data.value, criteria.siteCapacityMinVehicles);
      if (data.status !== derivedStatus) {
        throw new Error(`Vehicle capacity ${data.value} must be marked ${derivedStatus} for this search`);
      }
    }
    const value = data.field === "zoning" && data.zoningCompatibility
      ? { compatibility: data.zoningCompatibility, sourceType: data.zoningSourceType || "other" }
      : data.value;
    const [created] = await db.insert(buyerEvidence).values({ searchId: data.searchId, candidateId, field: data.field, status: data.status, value, source: data.source, note: data.note }).returning();
    const [latestResult] = await db.select({ result: buyerResults, candidate: buyerCandidates })
      .from(buyerResults)
      .innerJoin(buyerSearchRuns, eq(buyerSearchRuns.id, buyerResults.runId))
      .innerJoin(buyerCandidates, eq(buyerCandidates.id, buyerResults.candidateId))
      .where(and(
        eq(buyerResults.candidateId, candidateId),
        eq(buyerSearchRuns.searchId, data.searchId),
        eq(buyerSearchRuns.status, "completed"),
      ))
      .orderBy(desc(buyerSearchRuns.completedAt))
      .limit(1);
    if (latestResult) {
      const allEvidence = await db.select().from(buyerEvidence).where(and(
        eq(buyerEvidence.searchId, data.searchId),
        eq(buyerEvidence.candidateId, candidateId),
      )).orderBy(desc(buyerEvidence.observedAt));
      const refreshed = evaluateStoredCandidate(
        criteria,
        latestResult.candidate,
        allEvidence,
        latestResult.result.drivingMiles ?? undefined,
      );
      await db.update(buyerResults).set({
        bucket: refreshed.bucket,
        overall: refreshed.overall,
        evaluations: refreshed.evaluations as unknown as Record<string, unknown>,
        evaluatedAt: new Date(),
      }).where(eq(buyerResults.id, latestResult.result.id));
    }
    return created;
  }
  async updateChecklist(candidateId: string, input: unknown) {
    const data = buyerChecklistInputSchema.parse(input);
    if (!CHECKLIST.includes(data.item)) throw new Error(`Unknown due-diligence item: ${data.item}`);
    const searchId = typeof input === "object" && input !== null && "searchId" in input ? String((input as { searchId?: unknown }).searchId) : "";
    if (!searchId) throw new Error("searchId is required");
    const membership = await db.select({ id: buyerResults.id }).from(buyerResults)
      .innerJoin(buyerSearchRuns, eq(buyerSearchRuns.id, buyerResults.runId))
      .where(and(eq(buyerResults.candidateId, candidateId), eq(buyerSearchRuns.searchId, searchId))).limit(1);
    if (!membership.length) throw new Error("Candidate is not part of the specified search");
    return db.transaction(async tx => {
      const [existing] = await tx
        .select()
        .from(buyerDueDiligence)
        .where(and(
          eq(buyerDueDiligence.searchId, searchId),
          eq(buyerDueDiligence.candidateId, candidateId),
          eq(buyerDueDiligence.item, data.item),
        ))
        .limit(1);
      if (!existing) {
        const [created] = await tx.insert(buyerDueDiligence).values({
          searchId,
          candidateId,
          item: data.item,
          status: data.status,
          note: data.note,
        }).returning();
        return created;
      }
      const [updated] = await tx
        .update(buyerDueDiligence)
        .set({
          status: data.status,
          note: data.note,
          version: sql`${buyerDueDiligence.version} + 1`,
          updatedAt: new Date(),
        })
        .where(and(
          eq(buyerDueDiligence.id, existing.id),
          eq(buyerDueDiligence.version, data.expectedVersion),
        ))
        .returning();
      if (!updated) {
        throw Object.assign(
          new Error("Checklist changed in another tab; refreshed the latest value"),
          { statusCode: 409 },
        );
      }
      return updated;
    });
  }
  async execute(id: string) {
    const search = await this.get(id); if (!search) throw Object.assign(new Error("Search not found"), { statusCode: 404 });
    if (search.status !== "active") throw Object.assign(new Error("Search is not active"), { statusCode: 409 });
    let criteria = buyerSearchCriteriaSchema.parse(search.criteria);
    const expiredRuns = await db.update(buyerSearchRuns).set({
      status: "failed",
      completedAt: new Date(),
      error: "Stale running search was released after 30 minutes",
    }).where(and(
      eq(buyerSearchRuns.searchId, id),
      eq(buyerSearchRuns.status, "running"),
      or(
        isNull(buyerSearchRuns.leaseExpiresAt),
        lt(buyerSearchRuns.leaseExpiresAt, new Date()),
      ),
    )).returning({ id: buyerSearchRuns.id });
    if (expiredRuns.length) {
      const expiredIds = expiredRuns.map((entry) => entry.id);
      await db.delete(buyerResults).where(inArray(buyerResults.runId, expiredIds));
      await db.delete(buyerNotifications).where(inArray(buyerNotifications.runId, expiredIds));
    }
    const recentRuns = await db.select().from(buyerSearchRuns)
      .where(eq(buyerSearchRuns.searchId, id))
      .orderBy(desc(buyerSearchRuns.completedAt), desc(buyerSearchRuns.startedAt))
      .limit(30);
    let previousRun: typeof buyerSearchRuns.$inferSelect | undefined;
    let previousResults: typeof buyerResults.$inferSelect[] = [];
    let run: typeof buyerSearchRuns.$inferSelect;
    try {
      [run] = await db.insert(buyerSearchRuns).values({
        searchId: id,
        status: "running",
        criteriaSnapshot: criteria,
        leaseExpiresAt: new Date(Date.now() + this.leaseDurationMs),
      }).returning();
    } catch (error) {
      if (isPostgresError(error, "23505")) {
        throw Object.assign(new Error("Search is already running"), { statusCode: 409 });
      }
      throw error;
    }
    let retainedZoningHealth: Record<string, unknown> = {
      status: "not_checked",
      provider: NJTPA_ZONING_ATLAS_SOURCE_TITLE,
    };
    try {
      retainedZoningHealth = (await this.enrichOfficialZoning(id)).health;
    } catch (error) {
      retainedZoningHealth = {
        status: "error",
        provider: NJTPA_ZONING_ATLAS_SOURCE_TITLE,
        message: error instanceof Error ? error.message : "Retained-result zoning enrichment failed",
      };
    }
    let heartbeatFailure: Error | undefined;
    let heartbeatInFlight = false;
    const renewLease = async () => {
      if (heartbeatInFlight || heartbeatFailure) return;
      heartbeatInFlight = true;
      try {
        const heartbeatAt = new Date();
        const [renewed] = await db
          .update(buyerSearchRuns)
          .set({
            heartbeatAt,
            leaseExpiresAt: new Date(heartbeatAt.getTime() + this.leaseDurationMs),
          })
          .where(and(
            eq(buyerSearchRuns.id, run.id),
            eq(buyerSearchRuns.status, "running"),
          ))
          .returning({ id: buyerSearchRuns.id });
        if (!renewed) heartbeatFailure = new Error("Search run lease ownership was lost");
      } catch (error) {
        heartbeatFailure = error instanceof Error
          ? new Error(`Search run heartbeat failed: ${error.message}`)
          : new Error("Search run heartbeat failed");
      } finally {
        heartbeatInFlight = false;
      }
    };
    const heartbeatTimer = setInterval(() => { void renewLease(); }, this.heartbeatIntervalMs);
    heartbeatTimer.unref();
    const assertLeaseOwnership = () => {
      if (heartbeatFailure) throw heartbeatFailure;
    };

    let crexiHealth: Record<string, unknown> = {
      status: "not_checked",
      provider: "Parse Crexi",
      sourceVersion: CREXI_SOURCE_VERSION,
      scopeVersion: CREXI_SEARCH_SCOPE_VERSION,
    };
    let cbreHealth: Record<string, unknown> = {
      status: "not_checked",
      provider: "Parse CBRE",
      sourceVersion: CBRE_SOURCE_VERSION,
      scopeVersion: CBRE_SEARCH_SCOPE_VERSION,
    };
    let researchHealth: Record<string, unknown> = {
      status: this.enableResearchLeads ? "not_checked" : "disabled",
      provider: "Commercial research leads",
      sourceVersion: RESEARCH_SOURCE_VERSION,
      scopeVersion: RESEARCH_SCOPE_VERSION,
      accessStatus: this.enableResearchLeads ? "not_checked" : "activation_required",
      message: this.enableResearchLeads
        ? undefined
        : "Research leads are disabled until this search opts in with includeResearchLeads or service activation is provided",
    };
    let geocodingHealth: Record<string, unknown> = { status: "not_checked", provider: "nominatim" };
    try {
      const geocode = createNominatimGeocoder();
      const route = createOsrmRouter();
      const hasSavedAnchor = criteria.anchorLatitude !== undefined && criteria.anchorLongitude !== undefined;
      const anchor = hasSavedAnchor
        ? { latitude: criteria.anchorLatitude!, longitude: criteria.anchorLongitude! }
        : await geocode(criteria.anchorAddress);
      geocodingHealth = anchor
        ? { status: hasSavedAnchor ? "cached" : "ok", provider: "nominatim" }
        : { status: "error", provider: "nominatim", message: "Anchor address could not be geocoded" };
      if (!anchor) throw new Error("Anchor geocoding failed; retry or correct the address");
      criteria = buyerSearchCriteriaSchema.parse({
        ...criteria,
        anchorLatitude: anchor.latitude,
        anchorLongitude: anchor.longitude,
      });
      const heartbeatAt = new Date();
      const [anchoredRun] = await db
        .update(buyerSearchRuns)
        .set({
          criteriaSnapshot: criteria,
          heartbeatAt,
          leaseExpiresAt: new Date(heartbeatAt.getTime() + this.leaseDurationMs),
        })
        .where(and(eq(buyerSearchRuns.id, run.id), eq(buyerSearchRuns.status, "running")))
        .returning({ id: buyerSearchRuns.id });
      if (!anchoredRun) throw new Error("Search run lease ownership was lost");
      if (!hasSavedAnchor) {
        await db
          .update(buyerSearches)
          .set({
            criteria: {
              ...criteria,
              anchorLatitude: anchor.latitude,
              anchorLongitude: anchor.longitude,
            },
            updatedAt: new Date(),
          })
          .where(and(eq(buyerSearches.id, id), eq(buyerSearches.updatedAt, search.updatedAt)));
      }
      const exactRuns = recentRuns.filter(previous =>
        criteriaSnapshotsMatch(criteria, previous.criteriaSnapshot),
      );
      const providerHistory = (
        provider: "crexi" | "cbre",
        sourceVersion: string,
        scopeVersion: string,
      ) => recentRuns.filter(previous =>
        providerScopesMatch(previous.criteriaSnapshot, criteria) &&
        previous.providerStatus &&
        typeof previous.providerStatus === "object" &&
        (previous.providerStatus as Record<string, unknown>)[provider] &&
        typeof (previous.providerStatus as Record<string, unknown>)[provider] === "object" &&
        ((previous.providerStatus as Record<string, unknown>)[provider] as Record<string, unknown>).sourceVersion === sourceVersion &&
        ((previous.providerStatus as Record<string, unknown>)[provider] as Record<string, unknown>).scopeVersion === scopeVersion,
      );
      const providerCompatibleRuns = (
        provider: "crexi" | "cbre",
        sourceVersion: string,
        scopeVersion: string,
      ) => providerHistory(provider, sourceVersion, scopeVersion).filter(previous => {
        const health = (previous.providerStatus as Record<string, unknown>)[provider] as Record<string, unknown>;
        const coverage = health.coverage;
        return previous.status === "completed" &&
          health.truncated !== true &&
          coverage && typeof coverage === "object" &&
          (coverage as Record<string, unknown>).exhaustive === true;
      });
      previousRun = exactRuns.find(previous =>
        previous.status === "completed" &&
        previous.providerStatus &&
        typeof previous.providerStatus === "object" &&
        ((previous.providerStatus as Record<string, unknown>).crexi as Record<string, unknown> | undefined)?.sourceVersion === CREXI_SOURCE_VERSION &&
        ((previous.providerStatus as Record<string, unknown>).crexi as Record<string, unknown> | undefined)?.scopeVersion === CREXI_SEARCH_SCOPE_VERSION,
      );
      previousResults = previousRun
        ? await db.select().from(buyerResults).where(eq(buyerResults.runId, previousRun.id))
        : [];
      const inventoryRun = providerCompatibleRuns("crexi", CREXI_SOURCE_VERSION, CREXI_SEARCH_SCOPE_VERSION)[0];
      const cbreInventoryRun = providerCompatibleRuns("cbre", CBRE_SOURCE_VERSION, CBRE_SEARCH_SCOPE_VERSION)[0];
      const researchInventoryRun = recentRuns.find(previous =>
        previous.status === "completed" &&
        providerScopesMatch(previous.criteriaSnapshot, criteria) &&
        previous.providerStatus &&
        typeof previous.providerStatus === "object" &&
        ((previous.providerStatus as Record<string, unknown>).research as Record<string, unknown> | undefined)?.sourceVersion === RESEARCH_SOURCE_VERSION &&
        ((previous.providerStatus as Record<string, unknown>).research as Record<string, unknown> | undefined)?.scopeVersion === RESEARCH_SCOPE_VERSION,
      );
      const inventoryResults = inventoryRun
        ? inventoryRun.id === previousRun?.id
          ? previousResults
          : await db.select().from(buyerResults).where(eq(buyerResults.runId, inventoryRun.id))
        : [];
      const retainedInventory = inventoryResults
        .map(result => retainedCandidate(result.candidateSnapshot))
        .filter((candidate): candidate is CommercialCandidate =>
          candidate !== undefined &&
          candidate.source === "crexi" &&
          candidate.transactionType !== "lease" &&
          candidate.providerEvidence?.transactionType !== "lease",
        );
      const cbreInventoryResults = cbreInventoryRun
        ? await db.select().from(buyerResults).where(eq(buyerResults.runId, cbreInventoryRun.id))
        : [];
      const retainedCbreInventory = cbreInventoryResults
        .map(result => retainedCandidate(result.candidateSnapshot))
        .filter((candidate): candidate is CommercialCandidate =>
          candidate !== undefined &&
          candidate.source === "cbre" &&
          candidate.transactionType !== "lease" &&
          candidate.providerEvidence?.transactionType !== "lease",
        );
      const researchInventoryResults = researchInventoryRun
        ? await db.select().from(buyerResults).where(eq(buyerResults.runId, researchInventoryRun.id))
        : [];
      const retainedResearchInventory = researchInventoryResults
        .map(result => retainedCandidate(result.candidateSnapshot))
        .filter((candidate): candidate is CommercialCandidate =>
          candidate !== undefined &&
          candidate.source === "researched-loopnet" &&
          candidate.transactionType !== "lease" &&
          candidate.providerEvidence?.transactionType !== "lease",
        );
      const nowForPolicy = new Date();
      const retainedHealth = (
        items: CommercialCandidate[],
        retainedRun: typeof buyerSearchRuns.$inferSelect | undefined = inventoryRun,
      ) => {
        const observed = items
          .map(item => item.freshnessAt ? new Date(item.freshnessAt).getTime() : NaN)
          .filter(Number.isFinite);
        const retainedFromRunAt = retainedRun?.completedAt;
        return {
          ...(retainedFromRunAt
            ? {
                retainedFromRunAt: retainedFromRunAt.toISOString(),
                cacheAgeMs: Math.max(0, nowForPolicy.getTime() - retainedFromRunAt.getTime()),
              }
            : {}),
          ...(observed.length
            ? {
                retainedOldestListingUpdateAt: new Date(Math.min(...observed)).toISOString(),
                oldestListingUpdateAgeMs: Math.max(0, nowForPolicy.getTime() - Math.min(...observed)),
              }
            : {}),
        };
      };
      const providerHistoryForPolicy = (
        provider: "crexi" | "cbre",
        sourceVersion: string,
        scopeVersion: string,
      ) => providerHistory(provider, sourceVersion, scopeVersion).map(previous => ({
        completedAt: previous.status === "completed" ? previous.completedAt : null,
        health: (() => {
          const health = previous.providerStatus && typeof previous.providerStatus === "object"
            ? ((previous.providerStatus as Record<string, unknown>)[provider] as Record<string, unknown> | undefined)
            : undefined;
          if (!health || previous.status === "completed") return health;
          const { lastSuccessAt: _lastSuccessAt, nextRefreshAt: _nextRefreshAt, ...failureHealth } = health;
          return { ...failureHealth, status: "failed" };
        })(),
      })).filter(entry =>
        entry.health?.sourceVersion === sourceVersion &&
        entry.health?.scopeVersion === scopeVersion,
      );
      const compatibleCrexiHistory = providerHistoryForPolicy("crexi", CREXI_SOURCE_VERSION, CREXI_SEARCH_SCOPE_VERSION);
      const compatibleCbreHistory = providerHistoryForPolicy("cbre", CBRE_SOURCE_VERSION, CBRE_SEARCH_SCOPE_VERSION);
      const crexiDecision = decideProviderRefresh(compatibleCrexiHistory, nowForPolicy);
      const cbreDecision = decideProviderRefresh(compatibleCbreHistory, nowForPolicy);
      let crexi: CommercialCandidate[] = [];
      let crexiSucceeded = false;
      let cbre: CommercialCandidate[] = [];
      let cbreSucceeded = false;
      let research: CommercialCandidate[] = [];
      let researchSucceeded = false;
      let cbreDetailRequested = 0;
      let cbreDetailSucceeded = 0;
      let cbreDetailFailed = 0;
      let cbreDetailWarnings: string[] = [];
      let detailRequested = 0;
      let detailSucceeded = 0;
      let detailFailed = 0;
      let detailWarnings: string[] = [];
      // CBRE runs first on a fresh multi-source search. It has its own cache
      // and circuit state; a failed CBRE request never clears Crexi results.
      if (cbreDecision.action !== "refresh") {
        cbre = retainedCbreInventory;
        cbreSucceeded = cbre.length > 0 || !!cbreInventoryRun;
        cbreHealth = {
          ...(compatibleCbreHistory[0]?.health || {}),
          status: cbreDecision.action === "reuse" ? "cached" : "cooldown",
          provider: "Parse CBRE",
          sourceVersion: CBRE_SOURCE_VERSION,
          scopeVersion: CBRE_SEARCH_SCOPE_VERSION,
          retainedCount: cbre.length,
          ...retainedHealth(cbre, cbreInventoryRun),
          ...cbreDecision,
        };
      } else {
        try {
          const cbreProvider = getCommercialInventoryProvider("cbre");
          if (!cbreProvider) throw new Error("CBRE inventory adapter is not configured");
          const discovered = await cbreProvider.search({
            latitude: anchor.latitude,
            longitude: anchor.longitude,
            radiusMiles: criteria.maxDrivingMiles,
            maxPrice: criteria.maxAllInBudget,
            state: cbreStateFromAddress(criteria.anchorAddress),
          });
          cbre = discovered.candidates;
          const detailResult = await cbreProvider.enrich(cbre, {
            latitude: anchor.latitude,
            longitude: anchor.longitude,
            radiusMiles: criteria.maxDrivingMiles,
            maxPrice: criteria.maxAllInBudget,
            state: cbreStateFromAddress(criteria.anchorAddress),
            maxDetails: CBRE_MAX_DETAIL_REQUESTS,
          });
          cbre = detailResult.candidates;
          cbreDetailRequested = detailResult.detailRequested;
          cbreDetailSucceeded = detailResult.detailSucceeded;
          cbreDetailFailed = detailResult.detailFailed;
          cbreDetailWarnings = detailResult.detailWarnings;
          cbreSucceeded = true;
          cbreHealth = {
            ...discovered.health,
            status: detailResult.halted
              ? "degraded"
              : cbreDetailFailed > 0 || discovered.health.truncated ? "degraded" : "fresh",
            lastSuccessAt: nowForPolicy.toISOString(),
            nextRefreshAt: new Date(nowForPolicy.getTime() + PROVIDER_FRESH_SUCCESS_MS).toISOString(),
            detailRequested: cbreDetailRequested,
            detailSucceeded: cbreDetailSucceeded,
            detailFailed: cbreDetailFailed,
            detailWarnings: cbreDetailWarnings,
            ...(detailResult.halted
              ? {
                  ...classifyProviderFailure({
                    status: detailResult.haltStatus || "network",
                    message: detailResult.haltReason,
                  }, nowForPolicy),
                }
              : {}),
          };
        } catch (error) {
          const status = error instanceof CbreCoverageError ? error.status : "network";
          const classified = classifyProviderFailure({
            status,
            message: error instanceof Error ? error.message : "Parse CBRE unavailable",
            ...(error instanceof CbreCoverageError ? error.metadata : {}),
          }, nowForPolicy);
          cbre = retainedCbreInventory;
          cbreSucceeded = cbre.length > 0 || !!cbreInventoryRun;
          cbreHealth = {
            status: cbre.length || cbreInventoryRun ? "retained_after_error" : "error",
            provider: "Parse CBRE",
            sourceVersion: CBRE_SOURCE_VERSION,
            scopeVersion: CBRE_SEARCH_SCOPE_VERSION,
            code: error instanceof CbreCoverageError
              ? error.metadata.providerStatus || status
              : status,
            ...(error instanceof CbreCoverageError && error.metadata.providerStatus
              ? { providerErrorStatus: error.metadata.providerStatus }
              : {}),
            message: error instanceof Error ? error.message : "Parse CBRE unavailable",
            retainedCount: cbre.length,
            ...retainedHealth(cbre, cbreInventoryRun),
            ...classified,
          };
        }
      }
      if (crexiDecision.action !== "refresh") {
        crexi = retainedInventory;
        crexiSucceeded = crexi.length > 0 || !!inventoryRun;
        crexiHealth = {
          ...(compatibleCrexiHistory[0]?.health || {}),
          status: crexiDecision.action === "reuse" ? "cached" : "cooldown",
          provider: "Parse Crexi",
          sourceVersion: CREXI_SOURCE_VERSION,
          scopeVersion: CREXI_SEARCH_SCOPE_VERSION,
          retainedCount: crexi.length,
          ...retainedHealth(crexi),
          ...crexiDecision,
        };
      } else {
        try {
          const crexiProvider = getCommercialInventoryProvider("crexi");
          if (!crexiProvider) throw new Error("Crexi inventory adapter is not configured");
          const discovered = await crexiProvider.search({
            latitude: anchor.latitude,
            longitude: anchor.longitude,
            radiusMiles: criteria.maxDrivingMiles,
            maxPrice: criteria.maxAllInBudget,
          });
          crexi = discovered.candidates;
          const detailResult = await crexiProvider.enrich(crexi, {
            maxDetails: CREXI_MAX_DETAIL_REQUESTS,
            latitude: anchor.latitude,
            longitude: anchor.longitude,
            radiusMiles: criteria.maxDrivingMiles,
            maxPrice: criteria.maxAllInBudget,
          });
          crexi = detailResult.candidates;
          detailRequested = detailResult.detailRequested;
          detailSucceeded = detailResult.detailSucceeded;
          detailFailed = detailResult.detailFailed;
          detailWarnings = detailResult.detailWarnings;
          crexiSucceeded = true;
          crexiHealth = {
            ...discovered.health,
            status: detailResult.halted ? "degraded" : detailFailed > 0 || discovered.health.truncated ? "degraded" : "fresh",
            lastSuccessAt: nowForPolicy.toISOString(),
            nextRefreshAt: new Date(nowForPolicy.getTime() + PROVIDER_FRESH_SUCCESS_MS).toISOString(),
            detailRequested,
            detailSucceeded,
            detailFailed,
            detailWarnings,
            ...(detailResult.halted
              ? {
                  ...classifyProviderFailure({
                    status: detailResult.haltStatus || "network",
                    message: detailResult.haltReason,
                  }, nowForPolicy),
                }
              : {}),
          };
        } catch (error) {
          const status = error instanceof CrexiCoverageError ? error.status : "network";
          const classified = classifyProviderFailure({
            status,
            message: error instanceof Error ? error.message : "Parse Crexi unavailable",
            ...(error instanceof CrexiCoverageError ? error.metadata : {}),
          }, nowForPolicy);
          crexi = retainedInventory;
          crexiSucceeded = crexi.length > 0 || !!inventoryRun;
          crexiHealth = {
            status: crexi.length || inventoryRun ? "retained_after_error" : "error",
            provider: "Parse Crexi",
            sourceVersion: CREXI_SOURCE_VERSION,
            scopeVersion: CREXI_SEARCH_SCOPE_VERSION,
            code: status,
            message: error instanceof Error ? error.message : "Parse Crexi unavailable",
            retainedCount: crexi.length,
            ...retainedHealth(crexi),
            ...classified,
          };
        }
      }
      const researchAccess = researchEligibility(criteria);
      const researchEnabledForSearch = this.enableResearchLeads ||
        (criteria as typeof criteria & { includeResearchLeads?: boolean }).includeResearchLeads === true;
      if (!researchEnabledForSearch) {
        researchHealth = {
          status: "disabled",
          provider: "Commercial research leads",
          sourceVersion: RESEARCH_SOURCE_VERSION,
          scopeVersion: RESEARCH_SCOPE_VERSION,
          accessStatus: "activation_required",
          message: "Research leads are disabled until this search opts in with includeResearchLeads or service activation is provided",
          retainedCount: 0,
        };
      } else if (!researchAccess.eligible) {
        researchHealth = {
          status: "not_eligible",
          provider: "Commercial research leads",
          sourceVersion: RESEARCH_SOURCE_VERSION,
          scopeVersion: RESEARCH_SCOPE_VERSION,
          accessStatus: "anchor_outside_research_source_area",
          eligibility: researchAccess.reason,
          message: "Curated research leads are scoped to the intended Midland Park buyer anchor or an explicit includeResearchLeads search setting.",
          retainedCount: 0,
        };
      } else {
        const priorResearchHealth = researchInventoryRun?.providerStatus &&
          typeof researchInventoryRun.providerStatus === "object"
          ? (researchInventoryRun.providerStatus as Record<string, unknown>).research as Record<string, unknown> | undefined
          : undefined;
        const configuredLoopnet = Boolean(this.loopnetApiKey || process.env.RAPIDAPI_KEY);
        const researchCacheAge = researchInventoryRun?.completedAt
          ? Math.max(0, nowForPolicy.getTime() - researchInventoryRun.completedAt.getTime())
          : Number.POSITIVE_INFINITY;
        const researchCooldownAt = priorResearchHealth?.nextRefreshAt
          ? new Date(String(priorResearchHealth.nextRefreshAt)).getTime()
          : Number.NaN;
        const researchFailureCooldown = Number.isFinite(researchCooldownAt) &&
          researchCooldownAt > nowForPolicy.getTime() &&
          ["cooldown", "degraded", "error", "retained_after_error"].includes(String(priorResearchHealth?.status || ""));
        const canReuseResearch = Boolean(
          researchInventoryRun &&
          priorResearchHealth &&
          researchCacheAge < PROVIDER_FRESH_SUCCESS_MS &&
          (
            priorResearchHealth.status === "fresh" ||
            (!configuredLoopnet && priorResearchHealth.status === "degraded") ||
            researchFailureCooldown
          ),
        );
        if (canReuseResearch) {
          research = enrichReviewedResearchCandidates(retainedResearchInventory);
          researchSucceeded = research.length > 0 || Boolean(researchInventoryRun);
          researchHealth = {
            ...priorResearchHealth,
            status: researchFailureCooldown ? "cooldown" : "cached",
            provider: "Commercial research leads",
            sourceVersion: RESEARCH_SOURCE_VERSION,
            scopeVersion: RESEARCH_SCOPE_VERSION,
            retainedCount: research.length,
            cacheAgeMs: researchCacheAge,
          };
        } else {
          try {
            const discoveredResearch = await searchCommercialResearch({
              apiKey: this.loopnetApiKey,
              timeoutMs: 12000,
            });
            research = discoveredResearch.candidates;
            const loopnetProbe = discoveredResearch.health.loopnet;
            if (
              loopnetProbe &&
              typeof loopnetProbe === "object" &&
              (loopnetProbe as Record<string, unknown>).status === "error"
            ) {
              const currentKeys = new Set(research.map(candidate => candidateKey(candidate.source, candidate.sourceId)));
              research = [
                ...research,
                ...enrichReviewedResearchCandidates(retainedResearchInventory).filter(
                  candidate => !currentKeys.has(candidateKey(candidate.source, candidate.sourceId)),
                ),
              ];
            }
            researchSucceeded = true;
            researchHealth = {
              ...discoveredResearch.health,
              status: discoveredResearch.health.status || "degraded",
              retainedCount: retainedResearchInventory.length,
              eligibility: researchAccess.reason,
              ...(discoveredResearch.health.status === "fresh"
                ? {
                    lastSuccessAt: nowForPolicy.toISOString(),
                    nextRefreshAt: new Date(nowForPolicy.getTime() + PROVIDER_FRESH_SUCCESS_MS).toISOString(),
                  }
                : {}),
            };
          } catch (error) {
            research = enrichReviewedResearchCandidates(retainedResearchInventory);
            researchSucceeded = research.length > 0 || Boolean(researchInventoryRun);
            researchHealth = {
              status: research.length || researchInventoryRun ? "retained_after_error" : "error",
              provider: "Commercial research leads",
              sourceVersion: RESEARCH_SOURCE_VERSION,
              scopeVersion: RESEARCH_SCOPE_VERSION,
              message: error instanceof Error ? error.message : "Commercial research source unavailable",
              retainedCount: research.length,
            };
          }
        }
      }
      if (!crexiSucceeded && !cbreSucceeded && !researchSucceeded) {
        throw Object.assign(
          new Error("All commercial inventory providers failed; no compatible inventory is available"),
          { statusCode: 503 },
        );
      }
      const allowedClasses = new Set(criteria.allowedClasses);
      const beforeClassFilterCount = crexi.length;
      crexi = crexi.filter((candidate) =>
        candidate.normalizedClass === "unknown" ||
        allowedClasses.has(candidate.normalizedClass as typeof criteria.allowedClasses[number]),
      );
      const crexiClassExcluded = beforeClassFilterCount - crexi.length;
      const beforeCbreClassFilterCount = cbre.length;
      cbre = cbre.filter((candidate) =>
        candidate.normalizedClass === "unknown" ||
        allowedClasses.has(candidate.normalizedClass as typeof criteria.allowedClasses[number]),
      );
      const cbreClassExcluded = beforeCbreClassFilterCount - cbre.length;
      const beforeResearchClassFilterCount = research.length;
      research = research.filter((candidate) =>
        candidate.normalizedClass === "unknown" ||
        allowedClasses.has(candidate.normalizedClass as typeof criteria.allowedClasses[number]),
      );
      const researchClassExcluded = beforeResearchClassFilterCount - research.length;
      // Residential-only marketing/sub-types are excluded by the Crexi
      // normalizer. Mixed-use remains inventory, but never establishes
      // permission for the contractor's intended use.
      const discoveredCandidates = Array.from(new Map(
        [...crexi, ...cbre, ...research].map(x => [candidateKey(x.source, x.sourceId), x]),
      ).values());
      const straightLinePrefilterByCandidate = new Map<string, number>();
      const routableCandidates = discoveredCandidates.filter((candidate) => {
        if (candidate.latitude === undefined || candidate.longitude === undefined) return false;
        const miles = straightLineMiles(anchor, { latitude: candidate.latitude, longitude: candidate.longitude });
        if (miles > criteria.maxDrivingMiles) {
          // This is only a lower-bound classification. Keep the candidate and
          // do not present the straight-line value as a road distance.
          straightLinePrefilterByCandidate.set(candidateKey(candidate.source, candidate.sourceId), miles);
          return false;
        }
        return true;
      });
      const routeResults = await routeWithinDrivingRadius(
        anchor,
        routableCandidates.map(candidate => ({
          latitude: candidate.latitude!,
          longitude: candidate.longitude!,
        })),
        criteria.maxDrivingMiles,
        route,
      );
      const routesByCandidate = new Map<string, RouteResult>(
        routableCandidates.map((candidate, index) => [
          candidateKey(candidate.source, candidate.sourceId),
          routeResults[index],
        ]),
      );
      // Keep every otherwise eligible candidate in the persisted result set.
      // A successful OSRM route beyond the requested road-mile radius is
      // classified as out-of-range, while routing failures remain unknown.
      const routedOut = routeResults.filter(result =>
        result?.status === "ok" && result.miles > criteria.maxDrivingMiles,
      ).length;
      const radiusPrefilterExcluded = straightLinePrefilterByCandidate.size;
      const candidatesToPersist = discoveredCandidates;
      const now = new Date();
      const existingCandidates = candidatesToPersist.length
        ? await db
          .select()
          .from(buyerCandidates)
          .where(inArray(buyerCandidates.source, Array.from(new Set(candidatesToPersist.map(candidate => candidate.source)))))
        : [];
      const existingByKey = new Map(
        existingCandidates.map(candidate => [candidateKey(candidate.source, candidate.sourceId), candidate]),
      );
      const preparedCandidates = candidatesToPersist.map(providerCandidate => {
        const values = commercialCandidateStorageValues(providerCandidate);
        const existing = existingByKey.get(candidateKey(providerCandidate.source, providerCandidate.sourceId));
        const currentEvidence = (values.providerEvidence && typeof values.providerEvidence === "object"
          ? values.providerEvidence
          : {}) as Record<string, unknown>;
        const previousEvidence = existing?.providerEvidence && typeof existing.providerEvidence === "object"
          ? existing.providerEvidence as Record<string, unknown>
          : {};
        const detailWasFetched = currentEvidence.detailStatus === "fetched";
        const mergedValues = { ...values } as typeof values & {
          providerEvidence?: Record<string, unknown> | null;
          raw: Record<string, unknown>;
        };
        if (!detailWasFetched && existing) {
          // A bounded detail pass or a failed detail request must not erase
          // facts learned on an earlier run. Asking price is intentionally
          // excluded here: the fresh search summary is authoritative for its
          // current disclosed/undisclosed price.
          for (const field of ["latitude", "longitude", "buildingSqft", "lotSqft", "unitCount", "parking", "parcelId", "zoning"] as const) {
            if (mergedValues[field] == null && existing[field] != null) {
              mergedValues[field] = existing[field] as never;
            }
          }
          if (previousEvidence.detail && typeof previousEvidence.detail === "object") {
            const retainedDetail = { ...(previousEvidence.detail as Record<string, unknown>) };
            const searchSummary = currentEvidence.searchSummary && typeof currentEvidence.searchSummary === "object"
              ? currentEvidence.searchSummary as Record<string, unknown>
              : undefined;
            const searchPrice = searchSummary?.askingPrice;
            retainedDetail.askingPrice = typeof searchPrice === "number" && searchPrice > 0 ? searchPrice : null;
            retainedDetail.isUnpriced = retainedDetail.askingPrice == null || searchSummary?.isUnpriced === true;
            mergedValues.providerEvidence = {
              ...previousEvidence,
              ...currentEvidence,
              detail: retainedDetail,
            };
          }
          const currentRaw = values.raw && typeof values.raw === "object" ? values.raw as Record<string, unknown> : {};
          const previousRaw = existing.raw && typeof existing.raw === "object" ? existing.raw as Record<string, unknown> : {};
          if (previousRaw.detail && !currentRaw.detail) {
            mergedValues.raw = { ...currentRaw, detail: previousRaw.detail };
          }
        }
        const candidate = {
          ...existing,
          ...mergedValues,
          id: existing?.id ?? randomUUID(),
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        } as typeof buyerCandidates.$inferSelect;
         if (isAdministrativeWardLabel(candidate.zoning)) candidate.zoning = null;
        return {
          providerCandidate,
          candidate,
           distance: straightLinePrefilterByCandidate.has(candidateKey(providerCandidate.source, providerCandidate.sourceId))
             ? {
                 status: "straight_line_prefilter" as const,
                 lowerBoundMiles: straightLinePrefilterByCandidate.get(candidateKey(providerCandidate.source, providerCandidate.sourceId))!,
               }
             : routesByCandidate.get(candidateKey(providerCandidate.source, providerCandidate.sourceId)),
        };
      });
      const zoningCoordinates = preparedCandidates.flatMap((item, index) =>
        item.candidate.latitude == null || item.candidate.longitude == null
          ? []
          : [{ index, latitude: item.candidate.latitude, longitude: item.candidate.longitude }]);
      let officialZoningHealth: Record<string, unknown> = {
        status: "not_checked",
        provider: NJTPA_ZONING_ATLAS_SOURCE_TITLE,
        count: 0,
      };
      const officialZoningByCandidate = new Map<string, OfficialDistrictEvidence>();
      if (zoningCoordinates.length) {
        try {
          const matches = await fetchOfficialZoning(zoningCoordinates);
          matches.forEach((evidence, index) => {
            if (!evidence) return;
            const item = preparedCandidates[zoningCoordinates[index].index];
            officialZoningByCandidate.set(item.candidate.id, evidence);
            if (!item.candidate.zoning || isAdministrativeWardLabel(item.candidate.zoning)) {
              item.candidate.zoning = isAdministrativeWardLabel(evidence.designation)
                ? null
                : evidence.designation;
            }
          });
          officialZoningHealth = {
            status: "ok",
            provider: NJTPA_ZONING_ATLAS_SOURCE_TITLE,
            queriedCount: zoningCoordinates.length,
            count: officialZoningByCandidate.size,
            outsideCoverageCount: zoningCoordinates.length - officialZoningByCandidate.size,
          };
        } catch (error) {
          officialZoningHealth = {
            status: "error",
            provider: NJTPA_ZONING_ATLAS_SOURCE_TITLE,
            count: 0,
            message: error instanceof Error ? error.message : "Official zoning provider unavailable",
          };
        }
      }
      const candidateIds = preparedCandidates.map(item => item.candidate.id);
      const persistedEvidence = candidateIds.length
        ? await db
          .select()
          .from(buyerEvidence)
          .where(and(eq(buyerEvidence.searchId, id), inArray(buyerEvidence.candidateId, candidateIds)))
          .orderBy(desc(buyerEvidence.observedAt))
        : [];
      const latestEvidenceByCandidate = new Map<string, Map<string, typeof buyerEvidence.$inferSelect>>();
      const evidenceByCandidate = new Map<string, typeof persistedEvidence>();
      const zoningEvidenceByCandidate = new Map<string, typeof persistedEvidence>();
      for (const evidence of persistedEvidence) {
        evidenceByCandidate.set(evidence.candidateId, [
          ...(evidenceByCandidate.get(evidence.candidateId) || []),
          evidence,
        ]);
        const fields = latestEvidenceByCandidate.get(evidence.candidateId) ?? new Map();
        if (!fields.has(evidence.field)) fields.set(evidence.field, evidence);
        latestEvidenceByCandidate.set(evidence.candidateId, fields);
        if (evidence.field === "zoning") {
          zoningEvidenceByCandidate.set(evidence.candidateId, [...(zoningEvidenceByCandidate.get(evidence.candidateId) || []), evidence]);
        }
      }
      for (const [candidateId, evidence] of officialZoningByCandidate) {
        zoningEvidenceByCandidate.set(candidateId, [{
          id: `automatic:${evidence.fingerprint}`,
          searchId: id,
          candidateId,
          field: "zoning",
          status: evidence.compatibility === "incompatible" ? "fail" : "unknown",
          value: evidence,
          source: evidence.sourceTitle,
          note: "Automatic official district evidence; intended use is unconfirmed unless separately determined.",
          observedAt: now,
        }, ...(zoningEvidenceByCandidate.get(candidateId) || [])]);
      }
      const previousByCandidate = new Map(previousResults.map(result => [result.candidateId, result]));
      const preparedResults = preparedCandidates.map(({ providerCandidate, candidate, distance }) => {
        const latestEvidence = latestEvidenceByCandidate.get(candidate.id);
        const evidenceBoolean = (field: string): boolean | undefined => {
          const record = latestEvidence?.get(field);
          if (!record || record.status === "unknown") return undefined;
          return record.status === "pass";
        };
        const siteCapacityEvidence = latestEvidence?.get("siteCapacityVehicles");
        const candidateZoningRecords = zoningEvidenceByCandidate.get(candidate.id) || [];
        const candidateEvidenceRecords = evidenceByCandidate.get(candidate.id) || [];
        const officialDistrictRecord = candidateZoningRecords.find(record =>
          record.value && typeof record.value === "object" &&
          (record.value as { kind?: unknown }).kind === "automatic_official_district");
        if (!candidate.zoning && officialDistrictRecord?.value && typeof officialDistrictRecord.value === "object") {
          const designation = (officialDistrictRecord.value as { designation?: unknown }).designation;
          if (typeof designation === "string" && designation.trim() && !isAdministrativeWardLabel(designation)) {
            candidate.zoning = designation.trim();
          }
        }
        const resolvedZoning = resolveZoningEvidence(candidateZoningRecords);
        const zoningEvidence = resolvedZoning?.record;
        const zoningDesignation = candidate.zoning || evidenceText(zoningEvidence, "designation");
        const verifiedSiteCapacity = siteCapacityEvidence?.status !== "unknown" &&
          typeof siteCapacityEvidence?.value === "number"
          ? siteCapacityEvidence.value
          : undefined;
        const providerParking = candidate.parking ?? undefined;
        const capacity = deriveCapacityEstimate(candidate.lotSqft ?? undefined, candidate.buildingSqft ?? undefined);
        const siteCapacityVehicles = verifiedSiteCapacity ?? providerParking ?? capacity?.vehicles;
        const miles = distance?.status === "ok" ? distance.miles : undefined;
        const distanceContext = distance?.status === "straight_line_prefilter"
          ? { status: "straight_line_prefilter" as const, lowerBoundMiles: distance.lowerBoundMiles }
          : undefined;
        const evaluation = evaluateBuyerCandidate(criteria, {
          ...candidate,
          normalizedClass: candidate.normalizedClass || undefined,
          askingPrice: candidate.askingPrice ?? undefined,
           transactionType: candidate.providerEvidence?.transactionType === "lease" ? "lease" : undefined,
          buildingSqft: candidate.buildingSqft ?? undefined,
          lotSqft: candidate.lotSqft ?? undefined,
          unitCount: candidate.unitCount ?? undefined,
          zoningVerified: evidenceBoolean("zoning"),
          buildabilityVerified: evidenceBoolean("buildability"),
          siteCapacityVehicles,
          siteCapacityEstimate: verifiedSiteCapacity === undefined && providerParking === undefined && capacity !== undefined,
          siteCapacityVerified: verifiedSiteCapacity !== undefined,
          siteCapacityPotentialVehicles: capacity?.vehicles,
           siteAreaConsistency: candidate.providerEvidence?.siteAreaConsistency === "inconsistent"
             ? "inconsistent"
             : candidate.providerEvidence?.siteAreaConsistency === "consistent"
               ? "consistent"
               : candidate.providerEvidence?.siteAreaConsistency === "unknown"
                 ? "unknown"
                 : undefined,
           constructionCostVerified: candidate.providerEvidence?.constructionCostVerified === true,
          zoning: zoningDesignation,
          landUse: typeof candidate.providerEvidence?.landUse === "string" ? candidate.providerEvidence.landUse : undefined,
          evidenceSource: candidate.source,
          zoningEvidenceStatus: resolvedZoning?.parsed.compatibility,
          zoningEvidenceSource: zoningEvidence?.source || undefined,
          zoningEvidenceDate: zoningEvidence?.observedAt?.toISOString(),
          ...(zoningEvidence ? {} : { zoningEvidenceDate: candidate.freshnessAt?.toISOString() }),
          zoningEvidenceAuthoritative: resolvedZoning?.parsed.authoritative,
          zoningEvidenceUrl: zoningEvidence?.value && typeof zoningEvidence.value === "object" &&
            typeof (zoningEvidence.value as { sourceUrl?: unknown }).sourceUrl === "string"
            ? (zoningEvidence.value as { sourceUrl: string }).sourceUrl
            : undefined,
          zoningEvidenceConfidence: zoningEvidence?.value && typeof zoningEvidence.value === "object" &&
            ["high", "low"].includes(String((zoningEvidence.value as { confidence?: unknown }).confidence))
            ? (zoningEvidence.value as { confidence: "high" | "low" }).confidence
            : undefined,
          zoningEvidenceAmbiguous: zoningEvidence?.value && typeof zoningEvidence.value === "object"
            ? (zoningEvidence.value as { ambiguous?: unknown }).ambiguous === true
            : undefined,
          zoningEvidenceDefinition: zoningEvidence?.value && typeof zoningEvidence.value === "object" &&
            typeof (zoningEvidence.value as { definition?: unknown }).definition === "string"
            ? (zoningEvidence.value as { definition: string }).definition
            : undefined,
          zoningEvidenceMunicipality: zoningEvidence?.value && typeof zoningEvidence.value === "object" &&
            typeof (zoningEvidence.value as { municipality?: unknown }).municipality === "string"
            ? (zoningEvidence.value as { municipality: string }).municipality
            : undefined,
           residentialDevelopmentEvidence: resolveResidentialDevelopmentEvidence(
             candidateEvidenceRecords.filter(record => record.field === "residentialDevelopment"),
           )?.evidence,
        } as any, miles, distanceContext);
        const result = {
          id: randomUUID(),
          runId: run.id,
          candidateId: candidate.id,
          candidateSnapshot: {
            ...candidate,
            transactionType: providerCandidate.transactionType,
            // `candidate` contains the source-scoped merge retained above
            // (including prior detail facts). Do not replace it with the
            // unmerged provider response in the result snapshot.
            providerEvidence: candidate.providerEvidence,
          } as unknown as Record<string, unknown>,
          drivingMiles: miles ?? null,
          routeGeometry: distance?.status === "ok" ? distance.geometry : null,
          bucket: evaluation.bucket,
          overall: evaluation.overall,
          evaluations: evaluation.evaluations as unknown as Record<string, unknown>,
          evaluatedAt: now,
        } satisfies typeof buyerResults.$inferInsert;
        const prior = previousByCandidate.get(candidate.id);
        const notification = criteria.activeAlerts &&
          ((!prior && evaluation.bucket === "strict") ||
            (prior && (prior.bucket !== evaluation.bucket || prior.overall !== evaluation.overall)))
          ? {
            searchId: id,
            candidateId: candidate.id,
            runId: run.id,
            kind: !prior ? "new_match" : "changed_fit",
            fingerprint: `${candidate.id}:${evaluation.bucket}:${evaluation.overall}:${JSON.stringify(evaluation.evaluations)}`,
            message: !prior ? "New strict buyer requirement match" : "Buyer requirement result changed",
          }
          : undefined;
        return { providerCandidate, candidate, distance, evaluation, result, notification };
      });
      const providerStatus = health(
        {
          ...crexiHealth,
          count: crexi.length,
          classExcluded: crexiClassExcluded,
          radiusPrefilterExcluded: preparedResults.filter(item =>
            item.candidate.source === "crexi" && item.distance?.status === "straight_line_prefilter",
          ).length,
          routedOut: preparedResults.filter(item =>
            item.candidate.source === "crexi" &&
            item.distance?.status === "ok" &&
            item.distance.miles > criteria.maxDrivingMiles,
          ).length,
        },
        geocodingHealth,
      );
      providerStatus.cbre = {
        ...cbreHealth,
        count: cbre.length,
        classExcluded: cbreClassExcluded,
        radiusPrefilterExcluded: preparedResults.filter(item =>
          item.candidate.source === "cbre" && item.distance?.status === "straight_line_prefilter",
        ).length,
        routedOut: preparedResults.filter(item =>
          item.candidate.source === "cbre" &&
          item.distance?.status === "ok" &&
          item.distance.miles > criteria.maxDrivingMiles,
        ).length,
      };
      providerStatus.research = {
        ...researchHealth,
        count: research.length,
        classExcluded: researchClassExcluded,
        radiusPrefilterExcluded: preparedResults.filter(item =>
          item.candidate.source === "researched-loopnet" && item.distance?.status === "straight_line_prefilter",
        ).length,
        routedOut: preparedResults.filter(item =>
          item.candidate.source === "researched-loopnet" &&
          item.distance?.status === "ok" &&
          item.distance.miles > criteria.maxDrivingMiles,
        ).length,
        provenance: researchHealth.provenance || {
          mode: "curated_research_leads",
          sourceVersion: RESEARCH_SOURCE_VERSION,
          scopeVersion: RESEARCH_SCOPE_VERSION,
        },
      };
      providerStatus.officialZoning = officialZoningHealth;
      const routeErrors = routeResults.filter(result => result.status === "error").length;
      providerStatus.routing = {
        status: routeErrors > 0 ? "degraded" : "ok",
        provider: "osrm",
        routedCount: routeResults.length - routeErrors,
        errorCount: routeErrors,
        prefilteredCount: radiusPrefilterExcluded,
        routedOut,
        retainedOutOfRangeCount: radiusPrefilterExcluded + routedOut,
        message: routeErrors > 0 ? `Failed to route ${routeErrors} candidates` : undefined
      };
      assertLeaseOwnership();
      let publishedResults = preparedResults;
      await db.transaction(async tx => {
        const [published] = await tx
          .update(buyerSearchRuns)
          .set({ status: "completed", completedAt: now, providerStatus, heartbeatAt: now, leaseExpiresAt: null })
          .where(and(
            eq(buyerSearchRuns.id, run.id),
            eq(buyerSearchRuns.status, "running"),
            gt(buyerSearchRuns.leaseExpiresAt, now),
          ))
          .returning({ id: buyerSearchRuns.id });
        if (!published) throw new Error("Search run lease was lost before publication");

        if (preparedResults.length) {
          const persistedCandidates = await tx
            .insert(buyerCandidates)
            .values(preparedResults.map(item => item.candidate))
            .onConflictDoUpdate({
              target: [buyerCandidates.source, buyerCandidates.sourceId],
              set: {
                address: sql`excluded.address`,
                latitude: sql`excluded.latitude`,
                longitude: sql`excluded.longitude`,
                rawPropertyType: sql`excluded.raw_property_type`,
                normalizedClass: sql`excluded.normalized_class`,
                askingPrice: sql`excluded.asking_price`,
                buildingSqft: sql`excluded.building_sqft`,
                lotSqft: sql`excluded.lot_sqft`,
                listingUrl: sql`excluded.listing_url`,
                freshnessAt: sql`excluded.freshness_at`,
                unitCount: sql`excluded.unit_count`,
                parking: sql`excluded.parking`,
                parcelId: sql`excluded.parcel_id`,
                zoning: sql`excluded.zoning`,
                providerEvidence: sql`excluded.provider_evidence`,
                raw: sql`excluded.raw`,
                updatedAt: now,
              },
            })
            .returning();
          const persistedByKey = new Map(
            persistedCandidates.map(candidate => [
              candidateKey(candidate.source, candidate.sourceId),
              candidate,
            ]),
          );
          publishedResults = preparedResults.map(item => {
            const candidate = persistedByKey.get(
              candidateKey(item.candidate.source, item.candidate.sourceId),
            );
            if (!candidate) throw new Error("Published candidate could not be resolved");
            const result = {
              ...item.result,
              candidateId: candidate.id,
              candidateSnapshot: {
                ...candidate,
                transactionType: item.providerCandidate.transactionType,
                providerEvidence: candidate.providerEvidence,
              } as unknown as Record<string, unknown>,
            };
            const notification = item.notification
              ? {
                  ...item.notification,
                  candidateId: candidate.id,
                  fingerprint: `${candidate.id}:${item.evaluation.bucket}:${item.evaluation.overall}:${JSON.stringify(item.evaluation.evaluations)}`,
                }
              : undefined;
            return { ...item, candidate, result, notification };
          });
          const existingFingerprints = new Set(persistedEvidence.flatMap(record => {
            if (!record.value || typeof record.value !== "object") return [];
            const fingerprint = (record.value as { fingerprint?: unknown }).fingerprint;
            return typeof fingerprint === "string" ? [`${record.candidateId}:${fingerprint}`] : [];
          }));
          const automaticEvidenceRows = publishedResults.flatMap(item => {
            const evidence = officialZoningByCandidate.get(
              preparedCandidates.find(prepared => candidateKey(prepared.candidate.source, prepared.candidate.sourceId) ===
                candidateKey(item.candidate.source, item.candidate.sourceId))?.candidate.id || item.candidate.id,
            );
            const dedupeKey = evidence ? `${item.candidate.id}:${evidence.fingerprint}` : "";
            if (!evidence || existingFingerprints.has(dedupeKey)) return [];
            existingFingerprints.add(dedupeKey);
            return [{
              searchId: id,
              candidateId: item.candidate.id,
              field: "zoning",
              status: evidence.compatibility === "incompatible" ? "fail" : "unknown",
              value: evidence,
              source: NJTPA_ZONING_ATLAS_SOURCE_TITLE,
              note: "Automatic official district evidence; intended use is unconfirmed unless separately determined.",
              observedAt: now,
            }];
          });
          if (automaticEvidenceRows.length) await tx.insert(buyerEvidence).values(automaticEvidenceRows);
          await tx.insert(buyerResults).values(publishedResults.map(item => item.result));
          const notifications = publishedResults.flatMap(item => item.notification ? [item.notification] : []);
          if (notifications.length) {
            await tx.insert(buyerNotifications).values(notifications).onConflictDoNothing();
          }
          const checklistRows = publishedResults.flatMap(({ candidate }) =>
            CHECKLIST.map(item => ({ searchId: id, candidateId: candidate.id, item, status: "open" })),
          );
          for (let offset = 0; offset < checklistRows.length; offset += 500) {
            await tx.insert(buyerDueDiligence).values(checklistRows.slice(offset, offset + 500)).onConflictDoNothing();
          }
        }
        await tx.update(buyerSearches).set({ lastRunAt: now, updatedAt: now }).where(eq(buyerSearches.id, id));
      });
      const rows = publishedResults.map(({ candidate, result, evaluation, distance }) => ({
        candidate,
        result,
        evaluation,
        routeStatus: distance?.status === "error" ? distance : undefined,
      }));
      return { run: { ...run, status: "completed", completedAt: now, providerStatus }, results: rows, providerStatus };
    } catch (e) {
       const failedProviderStatus = health(crexiHealth, geocodingHealth, cbreHealth, researchHealth);
      failedProviderStatus.officialZoning = retainedZoningHealth;
      await db.update(buyerSearchRuns).set({
        status: "failed",
        completedAt: new Date(),
        providerStatus: failedProviderStatus,
        error: e instanceof Error ? e.message : "Search failed",
      }).where(and(eq(buyerSearchRuns.id, run.id), eq(buyerSearchRuns.status, "running")));
      throw e;
    } finally {
      clearInterval(heartbeatTimer);
    }
  }

  async executeActive() {
    await this.ensureDefault();
    const searches = await db
      .select()
      .from(buyerSearches)
      .where(eq(buyerSearches.status, "active"));
    const outcomes: Array<{ searchId: string; status: "completed" | "failed"; resultCount?: number; error?: string }> = [];
    for (const search of searches) {
      try {
        const result = await this.execute(search.id);
        outcomes.push({ searchId: search.id, status: "completed", resultCount: result.results.length });
      } catch (error) {
        outcomes.push({
          searchId: search.id,
          status: "failed",
          error: error instanceof Error ? error.message : "Search failed",
        });
      }
    }
    return outcomes;
  }

  async executeActiveDueSince(windowStart: Date | number) {
    await this.ensureDefault();
    const active = await db.select().from(buyerSearches).where(eq(buyerSearches.status, "active"));
    if (!active.length) return [];
    const latestRuns = await db
      .select({
        searchId: buyerSearchRuns.searchId,
        status: buyerSearchRuns.status,
        startedAt: buyerSearchRuns.startedAt,
        completedAt: buyerSearchRuns.completedAt,
        leaseExpiresAt: buyerSearchRuns.leaseExpiresAt,
      })
      .from(buyerSearchRuns)
      .where(inArray(buyerSearchRuns.searchId, active.map(search => search.id)))
      .orderBy(desc(buyerSearchRuns.startedAt));
    const runsBySearch = new Map<string, BuyerRunScheduleState[]>();
    for (const run of latestRuns) {
      const runs = runsBySearch.get(run.searchId) || [];
      runs.push(run);
      runsBySearch.set(run.searchId, runs);
    }
    const now = new Date();
    const due = active.filter(search => buyerSearchRunsAreDue(
      runsBySearch.get(search.id) || [],
      windowStart,
      now,
      this.failedRunRetryBackoffMs,
    ));
    const outcomes = [];
    for (const search of due) {
      try {
        const result = await this.execute(search.id);
        outcomes.push({ searchId: search.id, status: "completed" as const, runId: result.run.id });
      } catch (e) {
        outcomes.push({ searchId: search.id, status: "failed" as const, error: e instanceof Error ? e.message : String(e) });
      }
    }
    return outcomes;
  }
}
export const buyerSearchService = new BuyerSearchService();