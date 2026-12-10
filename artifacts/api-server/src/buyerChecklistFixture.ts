import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";

import {
  buyerCandidates,
  buyerDueDiligence,
  buyerEvidence,
  buyerResults,
  buyerSearchRuns,
  buyerSearches,
  DEFAULT_BUYER_SEARCH,
} from "@workspace/db";

import { db } from "./db";
import {
  CREXI_SEARCH_SCOPE_VERSION,
  CREXI_SOURCE_VERSION,
} from "./commercialCrexi";

/**
 * This is intentionally a direct database fixture rather than a provider mock or
 * an API mutation flow. It creates one isolated, current-Crexi-shaped result set
 * for browser verification, and requires explicit opt-in to write the
 * development database.
 *
 * Usage (from the workspace root):
 *   NODE_ENV=development \
 *   BUYER_CHECKLIST_FIXTURE_ALLOW_WRITE=1 \
 *   BUYER_CHECKLIST_FIXTURE_DATABASE_URL="$DATABASE_URL" \
 *   node --import ./scripts/node_modules/tsx/dist/loader.mjs \
 *   artifacts/api-server/src/buyerChecklistFixture.ts setup
 *
 * The setup output contains the browser path and the exact cleanup command.
 */

const CHECKLIST_ITEMS = [
  "ownership/title",
  "zoning",
  "buildability/site plan",
  "parking/capacity",
  "utilities",
  "environmental",
  "access/traffic",
  "price/terms",
] as const;

function requireFixtureDatabaseUrl() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to write a checklist fixture while NODE_ENV=production");
  }
  if (process.env.BUYER_CHECKLIST_FIXTURE_ALLOW_WRITE !== "1") {
    throw new Error("Set BUYER_CHECKLIST_FIXTURE_ALLOW_WRITE=1 for an explicit fixture write");
  }
  const databaseUrl = process.env.BUYER_CHECKLIST_FIXTURE_DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("Set BUYER_CHECKLIST_FIXTURE_DATABASE_URL to the development DATABASE_URL");
  }
  if (process.env.DATABASE_URL !== databaseUrl) {
    throw new Error("Fixture URL must exactly match DATABASE_URL used by the API server");
  }
  return databaseUrl;
}

function fixtureCriteria() {
  return {
    ...DEFAULT_BUYER_SEARCH.criteria,
    anchorAddress: "135 Greenwood Ave, Midland Park, NJ (checklist fixture)",
    anchorLatitude: 40,
    anchorLongitude: -74,
  };
}

function parseOption(name: string) {
  const prefix = `--${name}=`;
  const argument = process.argv.find(value => value.startsWith(prefix));
  return argument?.slice(prefix.length);
}

async function setup() {
  requireFixtureDatabaseUrl();

  const fixtureId = randomUUID();
  const now = new Date();
  const nowIso = now.toISOString();
  const numericSuffix = fixtureId.replace(/\D/g, "").padEnd(10, "7").slice(0, 10);
  const sourceId = `${Date.now()}${numericSuffix}`;
  const name = `Buyer checklist browser fixture ${fixtureId}`;
  const criteria = fixtureCriteria();
  const listingUrl = `https://www.crexi.com/properties/${sourceId}`;
  const providerEvidence = {
    provider: "parse-crexi",
    operation: "search_properties + get_property_detail",
    sourceVersion: CREXI_SOURCE_VERSION,
    scopeVersion: CREXI_SEARCH_SCOPE_VERSION,
    transactionType: "sale",
    detailStatus: "fetched",
    sourceUrl: listingUrl,
    searchSummary: {
      id: sourceId,
      address: "12 Industrial Way, Midland Park, NJ 07432",
      askingPrice: 780000,
      isUnpriced: false,
      buildingSqft: 4800,
      lotSqft: 40000,
      propertyTypes: ["Industrial"],
      subTypes: ["Warehouse"],
      status: "Active",
      description: "Browser checklist fixture; current Crexi-shaped commercial inventory.",
      hasOm: false,
      hasFlyer: false,
    },
    detail: {
      id: sourceId,
      address: "12 Industrial Way, Midland Park, NJ 07432",
      status: "Active",
      isSold: false,
      isPaused: false,
      askingPrice: 780000,
      isUnpriced: false,
      buildingSqft: 4800,
      netRentableSqft: 4600,
      buildingsCount: 1,
      stories: 1,
      lotSqft: 40000,
      lotAcres: 0.92,
      zoning: "I-1",
      parcelNumbers: [`FIXTURE-${sourceId}`],
      loadingDocks: 2,
      dockHighDoors: 1,
      ceilingHeight: "24",
      parkingSpaces: 26,
      parkingPer1000Sqft: 5.4,
      yearBuilt: 2004,
      tenancy: "Single tenant",
      subTypes: ["Warehouse"],
      brokers: ["Fixture Brokerage"],
      marketingDescription: "Browser checklist fixture detail.",
    },
  };

  const [search, candidate, run] = await db.transaction(async tx => {
    const [createdSearch] = await tx.insert(buyerSearches).values({
      name,
      criteria,
      status: "active",
      lastRunAt: now,
      updatedAt: now,
    }).returning();

    const [createdCandidate] = await tx.insert(buyerCandidates).values({
      source: "crexi",
      sourceId,
      address: "12 Industrial Way, Midland Park, NJ 07432",
      latitude: 40,
      longitude: -74,
      rawPropertyType: "Industrial",
      normalizedClass: "industrial",
      askingPrice: 780000,
      buildingSqft: 4800,
      lotSqft: 40000,
      listingUrl,
      freshnessAt: now,
      parking: 26,
      parcelId: `FIXTURE-${sourceId}`,
      zoning: "I-1",
      providerEvidence,
      raw: {
        fixture: "buyer-checklist-browser",
        source: "crexi",
        sourceId,
        sourceVersion: CREXI_SOURCE_VERSION,
        scopeVersion: CREXI_SEARCH_SCOPE_VERSION,
      },
    }).returning();

    const [createdRun] = await tx.insert(buyerSearchRuns).values({
      searchId: createdSearch.id,
      status: "completed",
      startedAt: now,
      heartbeatAt: now,
      completedAt: now,
      criteriaSnapshot: criteria,
      providerStatus: {
        crexi: {
          status: "fresh",
          provider: "Parse Crexi",
          sourceVersion: CREXI_SOURCE_VERSION,
          scopeVersion: CREXI_SEARCH_SCOPE_VERSION,
          count: 1,
          detailRequested: 1,
          detailSucceeded: 1,
          detailFailed: 0,
          lastSuccessAt: nowIso,
        },
        geocoding: { status: "cached", provider: "nominatim" },
        routing: { status: "ok", provider: "osrm" },
        officialZoning: { status: "not_checked", provider: "NJTPA Zoning Atlas" },
      },
    }).returning();

    await tx.insert(buyerResults).values({
      runId: createdRun.id,
      candidateId: createdCandidate.id,
      candidateSnapshot: {
        ...createdCandidate,
        transactionType: "sale",
        providerEvidence,
      },
      drivingMiles: 1.2,
      routeGeometry: [[-74, 40], [-74, 40]],
      bucket: "strict",
      overall: "pass",
      evaluations: [
        { requirement: "allowedClass", status: "pass", detail: "Industrial is in the current Crexi commercial scope." },
        { requirement: "businessZoningCompatibility", status: "unknown", detail: "Fixture zoning is shown for checklist review; confirm the intended use.", evidence: { compatibility: "unknown", designation: "I-1", source: "Crexi listing detail", authoritative: false } },
        { requirement: "completeSiteProgram", status: "pass", detail: "The fixture lot clears the screening site program." },
        { requirement: "siteCapacity", status: "pass", detail: "The fixture has 26 listed spaces.", evidence: 26 },
        { requirement: "drivingDistance", status: "pass", detail: "1.2 routed miles from the client." },
        { requirement: "allInBudget", status: "pass", detail: "The fixture asking price is within the search budget." },
        { requirement: "existingBuildingMinimumSqft", status: "pass", detail: "The 4,800 sqft building clears the minimum." },
      ] as unknown as Record<string, unknown>,
      evaluatedAt: now,
    });

    await tx.insert(buyerEvidence).values([
      {
        searchId: createdSearch.id,
        candidateId: createdCandidate.id,
        field: "zoning",
        status: "unknown",
        value: {
          compatibility: "unknown",
          sourceType: "listing",
          designation: "I-1",
          authoritative: false,
          sourceUrl: listingUrl,
        },
        source: "Crexi listing detail (browser fixture)",
        note: "Fixture evidence is intentionally unconfirmed for the checklist workflow.",
        observedAt: now,
      },
      {
        searchId: createdSearch.id,
        candidateId: createdCandidate.id,
        field: "buildability",
        status: "unknown",
        value: undefined,
        source: "Crexi listing detail (browser fixture)",
        note: "Confirm a site plan before relying on the building and parking screen.",
        observedAt: now,
      },
      {
        searchId: createdSearch.id,
        candidateId: createdCandidate.id,
        field: "siteCapacityVehicles",
        status: "pass",
        value: 26,
        source: "Crexi listing detail (browser fixture)",
        note: "Listed parking count is a research lead, not an approval.",
        observedAt: now,
      },
    ]);

    await tx.insert(buyerDueDiligence).values(
      CHECKLIST_ITEMS.map(item => ({
        searchId: createdSearch.id,
        candidateId: createdCandidate.id,
        item,
        status: "open" as const,
        note: null,
        version: 1,
        updatedAt: now,
      })),
    );

    return [createdSearch, createdCandidate, createdRun] as const;
  });

  console.log(JSON.stringify({
    fixture: "buyer-checklist-browser",
    searchId: search.id,
    candidateId: candidate.id,
    runId: run.id,
    sourceId,
    name: search.name,
    browserPath: `/buyer-searches/${search.id}`,
    browserUrl: `/buyer-searches/${search.id}`,
    cleanupCommand: [
      "NODE_ENV=development",
      "BUYER_CHECKLIST_FIXTURE_ALLOW_WRITE=1",
      "BUYER_CHECKLIST_FIXTURE_DATABASE_URL=\"$DATABASE_URL\"",
      "node --import ./scripts/node_modules/tsx/dist/loader.mjs",
      "artifacts/api-server/src/buyerChecklistFixture.ts cleanup",
      `--search-id=${search.id}`,
      `--candidate-id=${candidate.id}`,
    ].join(" "),
  }, null, 2));
}

async function cleanup() {
  requireFixtureDatabaseUrl();
  const searchId = parseOption("search-id");
  const candidateId = parseOption("candidate-id");
  if (!searchId && !candidateId) {
    throw new Error("cleanup requires --search-id=... or --candidate-id=...");
  }

  const cleanedCandidateIds = await db.transaction(async tx => {
    let candidateIds: string[] = [];
    if (searchId) {
      const [search] = await tx
        .select({ id: buyerSearches.id, name: buyerSearches.name })
        .from(buyerSearches)
        .where(eq(buyerSearches.id, searchId));
      if (!search || !search.name.startsWith("Buyer checklist browser fixture ")) {
        throw new Error("Refusing to clean a search that is not a buyer checklist fixture");
      }
      const linked = await tx
        .select({ candidateId: buyerResults.candidateId })
        .from(buyerResults)
        .innerJoin(buyerSearchRuns, eq(buyerResults.runId, buyerSearchRuns.id))
        .where(eq(buyerSearchRuns.searchId, searchId));
      candidateIds = linked.map(row => row.candidateId);
    }
    if (candidateId) {
      const [candidate] = await tx
        .select({ id: buyerCandidates.id, raw: buyerCandidates.raw })
        .from(buyerCandidates)
        .where(eq(buyerCandidates.id, candidateId));
      const raw = candidate?.raw;
      if (
        !candidate ||
        !raw ||
        typeof raw !== "object" ||
        (raw as { fixture?: unknown }).fixture !== "buyer-checklist-browser"
      ) {
        throw new Error("Refusing to clean a candidate that is not a buyer checklist fixture");
      }
      if (searchId && !candidateIds.includes(candidate.id)) {
        throw new Error("Refusing to clean a candidate outside the specified fixture search");
      }
      candidateIds.push(candidate.id);
    }
    candidateIds = Array.from(new Set(candidateIds));
    if (candidateIds.length) {
      const candidates = await tx
        .select({ id: buyerCandidates.id, raw: buyerCandidates.raw })
        .from(buyerCandidates)
        .where(inArray(buyerCandidates.id, candidateIds));
      if (
        candidates.length !== candidateIds.length ||
        candidates.some(candidate => {
          const raw = candidate.raw;
          return !raw || typeof raw !== "object" ||
            (raw as { fixture?: unknown }).fixture !== "buyer-checklist-browser";
        })
      ) {
        throw new Error("Refusing to clean non-fixture candidates linked to this search");
      }
    }
    if (searchId) {
      await tx.delete(buyerSearches).where(eq(buyerSearches.id, searchId));
    }
    if (candidateIds.length) {
      await tx.delete(buyerCandidates).where(inArray(buyerCandidates.id, candidateIds));
    }
    return candidateIds;
  });
  console.log(JSON.stringify({
    fixture: "buyer-checklist-browser",
    cleaned: { searchId, candidateIds: cleanedCandidateIds },
  }, null, 2));
}

const command = process.argv[2];
if (command === "setup") {
  await setup();
} else if (command === "cleanup") {
  await cleanup();
} else {
  throw new Error("Usage: ... buyerChecklistFixture.ts <setup|cleanup> [--search-id=...] [--candidate-id=...]");
}