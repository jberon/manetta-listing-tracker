import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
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
  clearCrexiDetailCacheForTests,
  enrichCrexiCandidates,
  normalizeCrexiCommercial,
  searchCrexiCommercial,
} from "./commercialCrexi";
import { CBRE_SCRAPER_ID } from "./commercialCbre";
import { BuyerSearchService, buyerSearchRunsAreDue } from "./buyerSearchService";

process.env.PARSE_API_KEY ||= "buyer-search-test-parse";
const service = new BuyerSearchService();

type FetchState = {
  searchListings?: Record<string, unknown>[];
  searchHasMore?: boolean;
  searchTotalPages?: number;
  searchStatus?: number;
  details?: Record<string, Record<string, unknown>>;
  detailStatuses?: Record<string, number>;
  cbreSearchListings?: Record<string, unknown>[];
  cbreSearchStatus?: number;
  cbreDetails?: Record<string, Record<string, unknown>>;
  cbreDetailStatuses?: Record<string, number>;
  loopnetSearchStatus?: number;
  loopnetSearchListings?: Record<string, unknown>[];
  officialDesignation?: string;
  officialDefinition?: string;
  officialDistrictType?: string;
  routeMiles?: number;
  routeMilesByDestination?: Record<string, number>;
  calls: Record<string, number>;
  urls: string[];
};

function listing(id: string | number, overrides: Record<string, unknown> = {}) {
  return {
    id: typeof id === "number" ? id : Number(id.replace(/\D/g, "")) || 1001,
    address: `${id} Commerce Drive, Midland Park, NJ 07432`,
    state: "NJ",
    city: "Midland Park",
    latitude: 40,
    longitude: -74,
    asking_price: 600_000,
    is_unpriced: false,
    building_sf: 4_000,
    lot_size_sf: 25_000,
    lot_size_acres: null,
    property_types: ["Industrial"],
    sub_types: ["Warehouse"],
    price_per_sf: 150,
    price_per_acre: null,
    cap_rate: null,
    noi: null,
    stories_count: 1,
    year_built: null,
    has_om: false,
    has_flyer: false,
    description: "Industrial warehouse suitable for contractor storage.",
    brokerage_name: "Test Brokerage",
    broker_name: "Test Broker",
    brokers: [{ name: "Test Broker" }],
    updated_on: "2026-01-01T00:00:00.000Z",
    url: `https://www.crexi.com/properties/${typeof id === "number" ? id : 1001}`,
    ...overrides,
  };
}

function cbreListing(id: string, overrides: Record<string, unknown> = {}) {
  return {
    listing_id: id,
    listing_url: `https://www.cbre.com/properties/${id}`,
    address: {
      line1: `${id} Commerce Drive`,
      city: "Midland Park",
      state: "NJ",
      postal_code: "07432",
    },
    latitude: 40,
    longitude: -74,
    property_type: "Industrial",
    property_subtype: "Warehouse",
    transaction_types: ["sale"],
    status: "Active",
    asking_price: 750_000,
    price_on_application: false,
    building_area: { value: 4_000, units: "sqft" },
    lot_area: { value: 25_000, units: "sqft" },
    photos: [{ url: `https://images.cbre.com/${id}.jpg` }],
    brochures: [],
    agents: [{ name: "CBRE Broker", brokerage_name: "CBRE" }],
    brokerage: "CBRE",
    ...overrides,
  };
}

function detail(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    address: `${id} Commerce Drive, Midland Park, NJ 07432`,
    state: "NJ",
    latitude: 40,
    longitude: -74,
    asking_price: 600_000,
    is_unpriced: false,
    building_sf: 4_200,
    net_rentable_sf: 4_000,
    lot_size_sf: 30_000,
    lot_size_acres: null,
    property_types: ["Industrial"],
    sub_types: ["Warehouse"],
    zoning: "Industrial marketing zoning",
    parcel_numbers: ["NJ-TEST-001"],
    parking_spaces: null,
    login_required_fields: ["Parking Spaces", "Year Built"],
    has_om: true,
    has_flyer: false,
    status: "Active",
    is_sold: false,
    is_paused: false,
    cap_rate: null,
    noi: null,
    loading_docks: 2,
    dock_high_doors: 1,
    ceiling_height: "24",
    year_built: null,
    ownership: null,
    tenancy: null,
    lease_type: null,
    investment_type: null,
    ground_lease: "No",
    buildings_count: 1,
    number_of_units: null,
    parking_per_1000_sf: null,
    updated_on: "2026-01-02T00:00:00.000Z",
    url: `https://www.crexi.com/properties/${id}`,
    brokers: [{ first_name: "Test", last_name: "Broker", brokerage_name: "Test Brokerage" }],
    marketing_description: "<p>Full <strong>marketing</strong> description.</p>",
    investment_highlights: "<p>Storage and loading access.</p>",
    ...overrides,
  };
}

function officialResponse(state: FetchState) {
  return {
    features: state.officialDesignation
      ? [{
          attributes: {
            County: "Bergen",
            Jurisdiction: "Midland Park",
            Jurisdiction_Atlas: "Midland Park",
            Zoning_Code: state.officialDesignation,
            Full_District_Name: state.officialDefinition || "Official district",
            Type_of_Zoning_District: state.officialDistrictType || "Nonresidential",
          },
          geometry: {
            rings: [[[-75, 39], [-73, 39], [-73, 41], [-75, 41], [-75, 39]]],
          },
        }]
      : [],
  };
}

function mockFetch(state: FetchState) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url: string | URL) => {
    const value = String(url);
    state.urls.push(value);
    const count = (key: string) => {
      state.calls[key] = (state.calls[key] || 0) + 1;
    };
    if (value.includes("/search_properties") && value.includes(CBRE_SCRAPER_ID)) {
      count("cbreSearch");
      if (state.cbreSearchStatus) return new Response("cbre provider error", { status: state.cbreSearchStatus });
      const page = Number(new URL(value).searchParams.get("page") || "1");
      return new Response(JSON.stringify({
        status: "success",
        data: {
          page,
          page_size: 100,
          total_matches: state.cbreSearchListings?.length || 0,
          total_pages: 1,
          has_more: false,
          listings: state.cbreSearchListings || [],
        },
      }), { status: 200 });
    }
    if (value.includes("/search_properties")) {
      count("parseSearch");
      if (state.searchStatus) return new Response("quota exhausted", { status: state.searchStatus });
      const page = Number(new URL(value).searchParams.get("page") || "1");
      return new Response(JSON.stringify({
        status: "success",
        data: {
          page,
          page_size: 60,
          total_count: state.searchListings?.length || 0,
          total_pages: state.searchTotalPages || 1,
          has_more: state.searchHasMore === true && page < (state.searchTotalPages || 1),
          listings: state.searchListings || [],
        },
      }), { status: 200 });
    }
    if (value.includes("/get_property_detail") && value.includes(CBRE_SCRAPER_ID)) {
      count("cbreDetail");
      const id = new URL(value).searchParams.get("property_id") || "";
      if (state.cbreDetailStatuses?.[id]) return new Response("cbre detail error", { status: state.cbreDetailStatuses[id] });
      return new Response(JSON.stringify({
        status: "success",
        data: state.cbreDetails?.[id] || {},
      }), { status: 200 });
    }
    if (value.includes("/get_property_detail")) {
      count("parseDetail");
      const id = new URL(value).searchParams.get("property_id") || "";
      if (state.detailStatuses?.[id]) return new Response("quota exhausted", { status: state.detailStatuses[id] });
      return new Response(JSON.stringify({
        status: "success",
        data: state.details?.[id] || detail(Number(id)),
      }), { status: 200 });
    }
    if (value.includes("router.project-osrm.org")) {
      count("osrm");
      const routeUrl = new URL(value);
      const coordinates = routeUrl.pathname.split("/").pop()?.split(";").pop()?.split(",") || [];
      const destinationKey = `${coordinates[1]},${coordinates[0]}`;
      const routeMiles = state.routeMilesByDestination?.[destinationKey] ?? state.routeMiles ?? 1;
      return new Response(JSON.stringify({
        code: "Ok",
        routes: [{
          distance: routeMiles * 1609.344,
          geometry: { coordinates: [[-74, 40], [-74, 40]] },
        }],
      }), { status: 200 });
    }
    if (value.includes("NJTPA_ZoningAtlas_Final_WFL1")) {
      count("officialZoning");
      return new Response(JSON.stringify(officialResponse(state)), { status: 200 });
    }
    if (value.includes("loopnet-api.p.rapidapi.com")) {
      count("loopnetSearch");
      if (state.loopnetSearchStatus) return new Response("loopnet provider error", { status: state.loopnetSearchStatus });
      return new Response(JSON.stringify({
        status: "success",
        data: state.loopnetSearchListings || [],
      }), { status: 200 });
    }
    if (
      value.includes("api.rentcast.io") ||
      value.includes("realty-in-us.p.rapidapi.com") ||
      value.includes("loopnet-api.p.rapidapi.com")
    ) {
      count("oldProvider");
      throw new Error(`Retired provider was called: ${value}`);
    }
    throw new Error(`Unexpected external URL in test: ${value}`);
  };
  return () => { globalThis.fetch = original; };
}

function criteria(address = `135 Greenwood Ave, Midland Park, NJ`) {
  return {
    ...DEFAULT_BUYER_SEARCH.criteria,
    anchorAddress: address,
    anchorLatitude: 40,
    anchorLongitude: -74,
    includeResearchLeads: false,
  };
}

async function createSearch(suffix = randomUUID()) {
  return service.create({
    name: `commercial-parse-test-${suffix}`,
    criteria: criteria(`135 Greenwood Ave, Midland Park, NJ ${suffix}`),
  });
}

async function cleanup(searchIds: string[]) {
  if (!searchIds.length) return;
  const candidateRows = await db.select({ id: buyerCandidates.id })
    .from(buyerCandidates)
    .where(inArray(
      buyerCandidates.id,
      (await db.select({ candidateId: buyerResults.candidateId })
        .from(buyerResults)
        .innerJoin(buyerSearchRuns, eq(buyerSearchRuns.id, buyerResults.runId))
        .where(inArray(buyerSearchRuns.searchId, searchIds))).map(row => row.candidateId),
    ));
  await db.delete(buyerSearches).where(inArray(buyerSearches.id, searchIds));
  if (candidateRows.length) {
    const stillReferenced = new Set(
      (await db.select({ candidateId: buyerResults.candidateId })
        .from(buyerResults)
        .where(inArray(buyerResults.candidateId, candidateRows.map(row => row.id))))
        .map(row => row.candidateId),
    );
    const deletable = candidateRows.filter(row => !stillReferenced.has(row.id));
    if (deletable.length) {
      await db.delete(buyerCandidates).where(inArray(buyerCandidates.id, deletable.map(row => row.id)));
    }
  }
}

test("research inventory retention keeps merged prior detail and user evidence in result snapshots", async (t) => {
  clearCrexiDetailCacheForTests();
  const researchService = new BuyerSearchService({
    enableResearchLeads: true,
  });
  const state: FetchState = {
    searchListings: [listing(1801)],
    details: { "1801": detail(1801, { details: { Stories: "2" } }) },
    calls: {},
    urls: [],
  };
  const restore = mockFetch(state);
  const search = await researchService.create({
    name: `research-retention-${randomUUID()}`,
    criteria: criteria(),
  });
  t.after(async () => {
    restore();
    await cleanup([search.id]);
  });

  const first = await researchService.execute(search.id);
  assert.equal(first.run.status, "completed");
  const [crexiCandidate] = await db.select().from(buyerCandidates)
    .where(and(eq(buyerCandidates.source, "crexi"), eq(buyerCandidates.sourceId, "1801")));
  assert.ok(crexiCandidate);
  await researchService.updateEvidence(crexiCandidate.id, {
    searchId: search.id,
    field: "zoning",
    status: "unknown",
    zoningCompatibility: "unknown",
    source: "buyer",
    note: "Preserve this user evidence across refresh",
  });

  await researchService.update(search.id, {
    criteria: { ...search.criteria, maxAllInBudget: search.criteria.maxAllInBudget + 1 },
  });
  state.detailStatuses = { "1801": 429 };
  const second = await researchService.execute(search.id);
  assert.equal(second.run.status, "completed");
  const [secondResult] = await db.select({ result: buyerResults, run: buyerSearchRuns })
    .from(buyerResults)
    .innerJoin(buyerSearchRuns, eq(buyerSearchRuns.id, buyerResults.runId))
    .where(and(eq(buyerResults.candidateId, crexiCandidate.id), eq(buyerSearchRuns.id, second.run.id)));
  const secondEvidence = (secondResult.result.candidateSnapshot as any).providerEvidence;
  assert.equal(secondEvidence.detail.stories, 2, "previous detail facts survive a later quota failure");
  const savedEvidence = await db.select().from(buyerEvidence)
    .where(and(eq(buyerEvidence.searchId, search.id), eq(buyerEvidence.candidateId, crexiCandidate.id)));
  assert.ok(savedEvidence.some(evidence => evidence.note === "Preserve this user evidence across refresh"));
});

test("consecutive LoopNet 429 runs honor provider-specific cooldown and retain curated leads", async (t) => {
  const researchService = new BuyerSearchService({
    enableResearchLeads: false,
    loopnetApiKey: "test-loopnet-key",
  });
  const state: FetchState = {
    searchListings: [],
    cbreSearchListings: [],
    loopnetSearchStatus: 429,
    calls: {},
    urls: [],
  };
  const restore = mockFetch(state);
  const search = await researchService.create({
    name: `research-cooldown-${randomUUID()}`,
    criteria: { ...criteria(), includeResearchLeads: true },
  });
  t.after(async () => {
    restore();
    await cleanup([search.id]);
  });

  const first = await researchService.execute(search.id);
  assert.equal(first.run.status, "completed");
  assert.equal(state.calls.loopnetSearch, 1);
  assert.equal(first.providerStatus.research.status, "degraded");
  assert.equal((first.providerStatus.research.loopnet as any).status, "cooldown");
  assert.equal(first.results.filter(row => row.candidate.source === "researched-loopnet").length, 2);

  const second = await researchService.execute(search.id);
  assert.equal(second.run.status, "completed");
  assert.equal(state.calls.loopnetSearch, 1, "429 cooldown prevents an immediate second probe");
  assert.equal(second.providerStatus.research.status, "cooldown");
  assert.equal(second.results.filter(row => row.candidate.source === "researched-loopnet").length, 2);
});

test("reviewed LoopNet enrichment survives a fresh run and its cached research rerun", async (t) => {
  const researchService = new BuyerSearchService({
    enableResearchLeads: false,
    loopnetApiKey: "test-loopnet-key",
  });
  const state: FetchState = {
    searchListings: [],
    cbreSearchListings: [],
    loopnetSearchListings: [{
      listingId: "41046615",
      address: "LoopNet listing 41046615 (location only)",
      propertyType: "Retail",
      listingUrl: "https://www.loopnet.com/Listing/41046615/",
      latitude: 40.9971,
      longitude: -74.1511,
    }],
    calls: {},
    urls: [],
  };
  const restore = mockFetch(state);
  const search = await researchService.create({
    name: `research-reviewed-cache-${randomUUID()}`,
    criteria: {
      ...criteria(),
      includeResearchLeads: true,
      anchorLatitude: 40.9954885,
      anchorLongitude: -74.1507129,
    },
  });
  t.after(async () => {
    restore();
    await cleanup([search.id]);
  });

  const first = await researchService.execute(search.id);
  const firstReviewed = first.results.find(row =>
    row.candidate.source === "researched-loopnet" &&
    row.candidate.sourceId === "loopnet-probe-41046615",
  );
  assert.ok(firstReviewed);
  assert.equal(firstReviewed.candidate.askingPrice, 4_000_000);
  assert.equal(firstReviewed.candidate.rawPropertyType, "Retail / convenience store");
  assert.equal(firstReviewed.candidate.address, "118 Godwin Ave, Midland Park, NJ 07432");
  assert.equal(firstReviewed.candidate.latitude, 40.9971);
  assert.equal(firstReviewed.candidate.longitude, -74.1511);
  assert.notEqual(firstReviewed.result.drivingMiles, null);
  assert.equal(state.calls.loopnetSearch, 1);
  assert.equal(first.providerStatus.research.status, "fresh");

  const second = await researchService.execute(search.id);
  const secondReviewed = second.results.find(row =>
    row.candidate.source === "researched-loopnet" &&
    row.candidate.sourceId === "loopnet-probe-41046615",
  );
  assert.ok(secondReviewed);
  assert.equal(secondReviewed.candidate.askingPrice, 4_000_000);
  assert.equal(secondReviewed.candidate.address, "118 Godwin Ave, Midland Park, NJ 07432");
  assert.equal(secondReviewed.candidate.latitude, 40.9971);
  assert.equal(secondReviewed.candidate.longitude, -74.1511);
  assert.notEqual(secondReviewed.result.drivingMiles, null);
  assert.equal(state.calls.loopnetSearch, 1, "fresh research is reused without a paid-provider refresh");
  assert.equal(second.providerStatus.research.status, "cached");
});

test("Parse search is bounded, uses the fixed scope, and never calls retired providers", async () => {
  clearCrexiDetailCacheForTests();
  const state: FetchState = {
    searchListings: [listing(1101)],
    searchHasMore: true,
    searchTotalPages: 20,
    calls: {},
    urls: [],
  };
  const restore = mockFetch(state);
  try {
    const result = await searchCrexiCommercial({
      latitude: 40,
      longitude: -74,
      radiusMiles: 7,
      maxPrice: 1_200_000,
      apiKey: process.env.PARSE_API_KEY,
    });
    assert.equal(result.candidates.length, 1);
    assert.equal(state.calls.parseSearch, 3);
    assert.equal(state.calls.oldProvider, undefined);
    const query = new URL(state.urls[0]).searchParams;
    assert.equal(query.get("state"), "NJ");
    assert.equal(query.get("property_type"), "industrial,mixed_use,land,special_purpose");
    assert.equal(query.get("max_price"), "1200000");
    assert.equal(query.get("include_unpriced"), "true");
    for (const name of ["min_lat", "max_lat", "min_lng", "max_lng"]) assert.ok(query.get(name));
    assert.equal(result.health.sourceVersion, CREXI_SOURCE_VERSION);
    assert.equal(result.health.scopeVersion, CREXI_SEARCH_SCOPE_VERSION);
    assert.equal((result.health.coverage as any).exhaustive, false);
    assert.equal((result.health.coverage as any).status, "partial");
  } finally {
    restore();
  }
});

test("unpriced listings stay unknown and residential-only types are excluded", async () => {
  const state: FetchState = {
    searchListings: [
      listing(1201),
      listing(1202, { asking_price: 0, is_unpriced: true }),
      listing(1203, { property_types: ["Land"], sub_types: ["Residential"] }),
      listing(1204, { property_types: ["Multifamily"], sub_types: ["Apartment"] }),
      listing(1205, { state: "NY" }),
      listing(1206, { latitude: null, longitude: null }),
    ],
    calls: {},
    urls: [],
  };
  const restore = mockFetch(state);
  try {
    const result = await searchCrexiCommercial({
      latitude: 40,
      longitude: -74,
      radiusMiles: 7,
      maxPrice: 1_200_000,
      apiKey: process.env.PARSE_API_KEY,
    });
    assert.deepEqual(result.candidates.map(candidate => candidate.sourceId), ["1201", "1202"]);
    const unpriced = result.candidates.find(candidate => candidate.sourceId === "1202");
    assert.equal(unpriced?.askingPrice, undefined);
    assert.equal((unpriced?.providerEvidence?.searchSummary as any)?.isUnpriced, true);
    assert.equal(result.health.excludedResidentialOnly, 2);
    assert.equal(result.health.excludedMissingCoordinates, 1);
    assert.equal(result.health.providerTotal, 6);
    assert.equal(result.health.fetched, 6);
    assert.equal(result.health.normalized, 3);
  } finally {
    restore();
  }
});

test("retains straight-line and routed out-of-range candidates as Grade F results", async (t) => {
  clearCrexiDetailCacheForTests();
  const search = await createSearch();
  t.after(async () => cleanup([search.id]));
  const listings = [
    ...Array.from({ length: 6 }, (_, index) => listing(2000 + index, {
      latitude: 40.2 + index * 0.001,
      longitude: -74,
    })),
    ...Array.from({ length: 5 }, (_, index) => listing(2010 + index, {
      latitude: 40,
      longitude: -74.001 - index * 0.001,
    })),
    ...Array.from({ length: 5 }, (_, index) => listing(2020 + index, {
      latitude: 40,
      longitude: -74.011 - index * 0.001,
    })),
  ];
  const details = Object.fromEntries(listings.map(item => [
    String(item.id),
    detail(Number(item.id), { latitude: item.latitude, longitude: item.longitude }),
  ]));
  const routeMilesByDestination = Object.fromEntries([
    ...listings.slice(6, 11).map(item => [`${item.latitude},${item.longitude}`, 8]),
    ...listings.slice(11).map(item => [`${item.latitude},${item.longitude}`, 2]),
  ]);
  const state: FetchState = {
    searchListings: listings,
    details,
    routeMilesByDestination,
    calls: {},
    urls: [],
  };
  const restore = mockFetch(state);
  t.after(restore);
  const execution = await service.execute(search.id);
  assert.equal(execution.results.length, 16);
  assert.equal(state.calls.osrm, 10, "six straight-line lower-bound candidates skip OSRM");
  const straightLineResults = execution.results.filter(row =>
    row.result.drivingMiles == null &&
    row.evaluation.evaluations.some(evaluation =>
      evaluation.requirement === "drivingDistance" &&
      evaluation.status === "fail" &&
      (evaluation.evidence as any)?.status === "straight_line_prefilter",
    ),
  );
  assert.equal(straightLineResults.length, 6);
  const routedOutResults = execution.results.filter(row => row.result.drivingMiles === 8);
  assert.equal(routedOutResults.length, 5);
  assert.ok(routedOutResults.every(row =>
    row.result.routeGeometry &&
    row.evaluation.evaluations.some(evaluation =>
      evaluation.requirement === "drivingDistance" && evaluation.status === "fail",
    ),
  ));
  assert.equal(execution.results.filter(row => row.result.drivingMiles === 2).length, 5);
  assert.equal(execution.providerStatus.crexi.radiusPrefilterExcluded, 6);
  assert.equal(execution.providerStatus.crexi.routedOut, 5);
  assert.equal(execution.providerStatus.crexi.count, 16);
});

test("detail merge preserves Parse facts, login warnings, marketing text, and cache reuse", async () => {
  clearCrexiDetailCacheForTests();
  const summary = listing(1301, { building_sf: 2_000, lot_size_sf: 10_000 });
  const state: FetchState = {
    searchListings: [summary],
    details: {
      "1301": detail(1301, {
        address: "172 Lyon Street",
        lot_size_sf: 4_791.6,
        details: { Stories: "2" },
      }),
    },
    calls: {},
    urls: [],
  };
  const restore = mockFetch(state);
  try {
    const search = await searchCrexiCommercial({
      latitude: 40,
      longitude: -74,
      radiusMiles: 7,
      maxPrice: 1_200_000,
      apiKey: process.env.PARSE_API_KEY,
    });
    const first = await enrichCrexiCandidates(search.candidates, {
      apiKey: process.env.PARSE_API_KEY,
      maxDetails: 24,
    });
    assert.equal(first.detailRequested, 1);
    assert.equal(first.detailSucceeded, 1);
    assert.equal(state.calls.parseDetail, 1);
    const candidate = first.candidates[0];
    assert.equal(candidate.buildingSqft, 4_200);
    assert.equal(candidate.lotSqft, 4_792);
    assert.equal(candidate.address, summary.address);
    assert.equal((candidate.providerEvidence?.detail as any)?.stories, 2);
    assert.equal(candidate.parcelId, "NJ-TEST-001");
    assert.equal(candidate.parking, undefined);
    assert.equal((candidate.providerEvidence?.detail as any)?.loginRequiredFields[0], "Parking Spaces");
    assert.match(String((candidate.providerEvidence?.detail as any)?.marketingDescription), /marketing/);
    assert.ok((candidate.raw.detail as any).parcel_numbers);
    const second = await enrichCrexiCandidates(search.candidates, {
      apiKey: process.env.PARSE_API_KEY,
      maxDetails: 24,
    });
    assert.equal(second.detailSucceeded, 1);
    assert.equal(state.calls.parseDetail, 1);
    state.details!["1301"] = detail(1301, { building_sf: 5_100 });
    const refreshed = await enrichCrexiCandidates(search.candidates, {
      apiKey: process.env.PARSE_API_KEY,
      maxDetails: 24,
      bypassCache: true,
    });
    assert.equal(refreshed.candidates[0].buildingSqft, 5_100);
    assert.equal(state.calls.parseDetail, 2);
  } finally {
    restore();
  }
});

test("detail quota failure stops further detail requests and records an explicit warning", async () => {
  clearCrexiDetailCacheForTests();
  const state: FetchState = {
    searchListings: [listing(1401), listing(1402), listing(1403)],
    detailStatuses: { "1401": 429 },
    calls: {},
    urls: [],
  };
  const restore = mockFetch(state);
  try {
    const search = await searchCrexiCommercial({
      latitude: 40,
      longitude: -74,
      radiusMiles: 7,
      maxPrice: 1_200_000,
      apiKey: process.env.PARSE_API_KEY,
    });
    const result = await enrichCrexiCandidates(search.candidates, {
      apiKey: process.env.PARSE_API_KEY,
      maxDetails: 24,
    });
    assert.equal(state.calls.parseDetail, 1);
    assert.equal(result.detailRequested, 1);
    assert.equal(result.halted, true);
    assert.match(result.detailWarnings.join(" "), /stopped/i);
    assert.equal(result.candidates.length, 3);
  } finally {
    restore();
  }
});

test("search quota failure stops pagination at the first page", async () => {
  const state: FetchState = {
    searchListings: [listing(1451)],
    searchHasMore: true,
    searchTotalPages: 20,
    searchStatus: 429,
    calls: {},
    urls: [],
  };
  const restore = mockFetch(state);
  try {
    await assert.rejects(searchCrexiCommercial({
      latitude: 40,
      longitude: -74,
      radiusMiles: 7,
      maxPrice: 1_200_000,
      apiKey: process.env.PARSE_API_KEY,
    }), /Parse Crexi search_properties failed|invalid JSON/);
    assert.equal(state.calls.parseSearch, 1);
  } finally {
    restore();
  }
});

test("service publishes Parse inventory, reuses compatible per-provider caches, and refreshes on broader budget", async (t) => {
  clearCrexiDetailCacheForTests();
  const search = await createSearch();
  t.after(async () => cleanup([search.id]));
  const state: FetchState = {
    searchListings: [listing(`service-${search.id}`)],
    details: { "1001": detail(1001) },
    calls: {},
    urls: [],
  };
  const restore = mockFetch(state);
  t.after(restore);
  const first = await service.execute(search.id);
  assert.equal(first.run.status, "completed");
  assert.equal((first.providerStatus.crexi as any).sourceVersion, CREXI_SOURCE_VERSION);
  assert.equal(first.results.length, 1);
  assert.equal(state.calls.oldProvider, undefined);
  assert.equal(state.calls.parseSearch, 1);
  assert.equal(state.calls.cbreSearch, 1);
  const firstParseCalls = state.calls.parseSearch;
  const firstCbreCalls = state.calls.cbreSearch;
  const second = await service.execute(search.id);
  assert.equal(second.run.status, "completed");
  assert.equal((second.providerStatus.crexi as any).status, "cached");
  assert.equal(state.calls.parseSearch, firstParseCalls);
  assert.equal(state.calls.cbreSearch, firstCbreCalls);
  assert.equal(state.calls.oldProvider, undefined);
  await service.update(search.id, {
    // Keep the geocoded anchor stable while changing the discovery budget.
    criteria: { ...(search.criteria as any), maxAllInBudget: 2_000_000 },
  });
  const third = await service.execute(search.id);
  assert.equal(third.run.status, "completed");
  assert.equal(state.calls.parseSearch, firstParseCalls + 1);
  assert.equal(state.calls.cbreSearch, firstCbreCalls + 1);
  assert.equal((third.providerStatus.crexi as any).scopeVersion, CREXI_SEARCH_SCOPE_VERSION);
});

test("CBRE refresh failures do not discard a cached Crexi inventory", async (t) => {
  clearCrexiDetailCacheForTests();
  const search = await createSearch();
  t.after(async () => cleanup([search.id]));
  const state: FetchState = {
    searchListings: [listing(`cached-crexi-${search.id}`)],
    cbreSearchStatus: 502,
    calls: {},
    urls: [],
  };
  const restore = mockFetch(state);
  t.after(restore);

  const first = await service.execute(search.id);
  assert.equal(first.results.length, 1);
  assert.equal((first.providerStatus.crexi as any).status, "fresh");
  assert.equal((first.providerStatus.cbre as any).code, "upstream_error");
  assert.equal(state.calls.parseSearch, 1);
  assert.equal(state.calls.cbreSearch, 1);

  const second = await service.execute(search.id);
  assert.equal(second.results.length, 1);
  assert.equal((second.providerStatus.crexi as any).status, "cached");
  assert.equal((second.providerStatus.cbre as any).code, "upstream_error");
  assert.equal(state.calls.parseSearch, 1);
  assert.equal(state.calls.cbreSearch, 2);
});

test("Crexi refresh failures do not discard a cached CBRE inventory", async (t) => {
  clearCrexiDetailCacheForTests();
  const search = await createSearch();
  t.after(async () => cleanup([search.id]));
  const state: FetchState = {
    searchStatus: 502,
    cbreSearchListings: [cbreListing(`cached-cbre-${search.id}`)],
    calls: {},
    urls: [],
  };
  const restore = mockFetch(state);
  t.after(restore);

  const first = await service.execute(search.id);
  assert.equal(first.results.length, 1);
  assert.equal((first.providerStatus.crexi as any).code, "network");
  assert.equal((first.providerStatus.cbre as any).status, "fresh");
  assert.equal(state.calls.parseSearch, 1);
  assert.equal(state.calls.cbreSearch, 1);
  assert.equal(state.calls.cbreDetail, 1);

  const second = await service.execute(search.id);
  assert.equal(second.results.length, 1);
  assert.equal((second.providerStatus.crexi as any).code, "network");
  assert.equal((second.providerStatus.cbre as any).status, "cached");
  assert.equal(state.calls.parseSearch, 2);
  assert.equal(state.calls.cbreSearch, 1);
  assert.equal(state.calls.cbreDetail, 1);
});

test("official zoning map evidence stays separate from intended-use compatibility when Crexi marketing zoning is refreshed", async (t) => {
  clearCrexiDetailCacheForTests();
  const search = await createSearch();
  t.after(async () => cleanup([search.id]));
  const state: FetchState = {
    searchListings: [listing(1501)],
    details: { "1501": detail(1501, { zoning: "Industrial marketing zoning" }) },
    officialDesignation: "R-1",
    officialDefinition: "Single Family Residential District",
    officialDistrictType: "Residential",
    calls: {},
    urls: [],
  };
  const restore = mockFetch(state);
  t.after(restore);
  const first = await service.execute(search.id);
  const [firstResult] = await db.select().from(buyerResults).where(eq(buyerResults.runId, first.run.id));
  const [storedCandidate] = await db.select().from(buyerCandidates).where(eq(buyerCandidates.id, firstResult.candidateId));
  assert.equal(storedCandidate.zoning, "Industrial marketing zoning");
  const [officialEvidence] = await db.select().from(buyerEvidence).where(and(
    eq(buyerEvidence.searchId, search.id),
    eq(buyerEvidence.candidateId, firstResult.candidateId),
    eq(buyerEvidence.field, "zoning"),
  ));
  assert.equal((officialEvidence.value as any).authoritative, true);
  assert.equal((officialEvidence.value as any).designation, "R-1");
  const zoningEvaluation = (firstResult.evaluations as any).find(
    (evaluation: any) => evaluation.requirement === "businessZoningCompatibility",
  );
  assert.equal(zoningEvaluation.status, "unknown");
  const second = await service.execute(search.id);
  const [secondResult] = await db.select().from(buyerResults).where(eq(buyerResults.runId, second.run.id));
  const [secondCandidate] = await db.select().from(buyerCandidates).where(eq(buyerCandidates.id, secondResult.candidateId));
  assert.equal(secondCandidate.zoning, "Industrial marketing zoning");
});

test("historical Parse evidence remains attached across a cached current run", async (t) => {
  clearCrexiDetailCacheForTests();
  const search = await createSearch();
  t.after(async () => cleanup([search.id]));
  const state: FetchState = {
    searchListings: [listing(1601)],
    details: { "1601": detail(1601) },
    calls: {},
    urls: [],
  };
  const restore = mockFetch(state);
  t.after(restore);
  const first = await service.execute(search.id);
  const [result] = await db.select().from(buyerResults).where(eq(buyerResults.runId, first.run.id));
  await service.updateEvidence(result.candidateId, {
    searchId: search.id,
    field: "zoning",
    status: "unknown",
    value: undefined,
    source: "Manual municipal review",
    note: "MANUAL-1 reviewed; compatibility remains unconfirmed",
  });
  await service.execute(search.id);
  const evidenceRows = await db.select().from(buyerEvidence).where(and(
    eq(buyerEvidence.searchId, search.id),
    eq(buyerEvidence.candidateId, result.candidateId),
  ));
  assert.ok(evidenceRows.some(row => row.source === "Manual municipal review"));
  const runs = await db.select().from(buyerSearchRuns).where(eq(buyerSearchRuns.searchId, search.id));
  assert.ok(runs.some(run => run.status === "completed" && (run.providerStatus as any)?.crexi?.sourceVersion === CREXI_SOURCE_VERSION));
});

test("duplicate allocates a new name after a prior copy is soft-deleted", async (t) => {
  const source = await createSearch();
  const copyName = `${source.name} (Copy)`;
  let firstCopy: Awaited<ReturnType<typeof service.duplicate>> | undefined;
  let secondCopy: Awaited<ReturnType<typeof service.duplicate>> | undefined;
  t.after(async () => cleanup([source.id, firstCopy?.id, secondCopy?.id].filter((id): id is string => Boolean(id))));
  firstCopy = await service.duplicate(source.id, copyName);
  assert.ok(firstCopy);
  await service.setStatus(firstCopy.id, "deleted");
  secondCopy = await service.duplicate(source.id, copyName);
  assert.ok(secondCopy);
  assert.notEqual(secondCopy.id, firstCopy.id);
  assert.equal(secondCopy.name, `${copyName} (2)`);
});

test("daily catch-up respects stale leases and bounded failed-run backoff", () => {
  const now = new Date("2026-09-09T12:00:00.000Z");
  assert.equal(buyerSearchRunsAreDue([{
    status: "running",
    startedAt: new Date("2026-09-09T10:00:00.000Z"),
    completedAt: null,
    leaseExpiresAt: new Date("2026-09-09T11:59:59.000Z"),
  }], new Date("2026-09-09T09:30:00.000Z"), now), true);
  assert.equal(buyerSearchRunsAreDue([{
    status: "failed",
    startedAt: new Date("2026-09-09T10:00:00.000Z"),
    completedAt: new Date("2026-09-09T11:55:00.000Z"),
    leaseExpiresAt: null,
  }], new Date("2026-09-09T09:30:00.000Z"), now), false);
});

test("normalization rejects residential-only details without treating unknown facts as zero", () => {
  const candidate = normalizeCrexiCommercial(listing(1701, {
    asking_price: null,
    is_unpriced: true,
    property_types: ["Land"],
    sub_types: ["Residential"],
  }));
  assert.equal(candidate, null);
  const unpriced = normalizeCrexiCommercial(listing(1702, {
    asking_price: 0,
    is_unpriced: true,
  }));
  assert.equal(unpriced?.askingPrice, undefined);
});

test("checklist updates use compare-and-swap and preserve the winning tab", async (t) => {
  const search = await createSearch(`checklist-${randomUUID()}`);
  const runId = randomUUID();
  const candidateId = randomUUID();
  const resultId = randomUUID();
  const now = new Date();
  t.after(async () => cleanup([search.id]));

  await db.insert(buyerSearchRuns).values({
    id: runId,
    searchId: search.id,
    status: "completed",
    startedAt: now,
    heartbeatAt: now,
    completedAt: now,
    criteriaSnapshot: search.criteria,
    providerStatus: {
      crexi: {
        status: "fresh",
        provider: "Parse Crexi",
        sourceVersion: CREXI_SOURCE_VERSION,
        scopeVersion: CREXI_SEARCH_SCOPE_VERSION,
      },
    },
  });
  await db.insert(buyerCandidates).values({
    id: candidateId,
    source: "crexi",
    sourceId: `checklist-${search.id}`,
    address: "Checklist fixture, Midland Park, NJ 07432",
    latitude: 40,
    longitude: -74,
    normalizedClass: "industrial",
    askingPrice: 800_000,
    buildingSqft: 4_000,
    lotSqft: 30_000,
    listingUrl: "https://www.crexi.com/properties/checklist-fixture",
    freshnessAt: now,
    providerEvidence: {
      provider: "parse-crexi",
      sourceVersion: CREXI_SOURCE_VERSION,
      scopeVersion: CREXI_SEARCH_SCOPE_VERSION,
      transactionType: "sale",
    },
    raw: { fixture: "buyer-checklist-service-test" },
  });
  await db.insert(buyerResults).values({
    id: resultId,
    runId,
    candidateId,
    candidateSnapshot: {
      id: candidateId,
      source: "crexi",
      sourceId: `checklist-${search.id}`,
      address: "Checklist fixture, Midland Park, NJ 07432",
      normalizedClass: "industrial",
    },
    drivingMiles: 1,
    bucket: "verification",
    overall: "unknown",
    evaluations: {},
    evaluatedAt: now,
  });
  await db.insert(buyerDueDiligence).values({
    id: randomUUID(),
    searchId: search.id,
    candidateId,
    item: "ownership/title",
    status: "open",
    note: null,
    version: 1,
    updatedAt: now,
  });

  const winner = await service.updateChecklist(candidateId, {
    searchId: search.id,
    item: "ownership/title",
    status: "verified",
    note: "Winning tab note",
    expectedVersion: 1,
  });
  assert.equal(winner.version, 2);
  await assert.rejects(
    service.updateChecklist(candidateId, {
      searchId: search.id,
      item: "ownership/title",
      status: "blocked",
      note: "Stale tab note",
      expectedVersion: 1,
    }),
    (error: unknown) => {
      assert.equal((error as { statusCode?: number }).statusCode, 409);
      assert.match(String((error as Error).message), /another tab/i);
      return true;
    },
  );

  const [stored] = await db.select().from(buyerDueDiligence).where(
    and(
      eq(buyerDueDiligence.searchId, search.id),
      eq(buyerDueDiligence.candidateId, candidateId),
      eq(buyerDueDiligence.item, "ownership/title"),
    ),
  );
  assert.equal(stored.status, "verified");
  assert.equal(stored.note, "Winning tab note");
  assert.equal(stored.version, 2);
});