import assert from "node:assert/strict";
import test from "node:test";

import {
  CURATED_RESEARCH_LEADS,
  RESEARCH_SCOPE_VERSION,
  RESEARCH_SOURCE_VERSION,
  enrichReviewedResearchCandidate,
  researchCandidateForLead,
  searchCommercialResearch,
} from "./commercialResearch";

test("curated research import contains both scoped industrial leads with explicit unknowns", () => {
  assert.equal(CURATED_RESEARCH_LEADS.length, 2);
  const leads = CURATED_RESEARCH_LEADS.map(lead => researchCandidateForLead(lead.sourceId));
  assert.ok(leads.every(Boolean));
  assert.deepEqual(leads.map(lead => lead!.sourceId), [
    "loopnet-41112422",
    "loopnet-40408734",
  ]);
  for (const candidate of leads) {
    assert.equal(candidate!.source, "researched-loopnet");
    assert.equal(candidate!.askingPrice, undefined);
    assert.equal(candidate!.transactionType, "sale");
    assert.equal(candidate!.providerEvidence?.sourceVersion, RESEARCH_SOURCE_VERSION);
    assert.equal(candidate!.providerEvidence?.scopeVersion, RESEARCH_SCOPE_VERSION);
    assert.equal(candidate!.providerEvidence?.researchStatus, "lead_only");
    assert.equal((candidate!.providerEvidence?.coordinateProvenance as any)?.provider, "OpenStreetMap Nominatim");
    assert.match(String((candidate!.providerEvidence?.coordinateProvenance as any)?.sourceUrl), /openstreetmap\.org\/way\//);
    assert.ok(Array.isArray(candidate!.providerEvidence?.sources));
    assert.ok(Array.isArray(candidate!.providerEvidence?.unansweredDiligence));
  }
});

test("research lead source IDs are stable for idempotent candidate upserts", () => {
  const first = researchCandidateForLead("loopnet-41112422");
  const second = researchCandidateForLead("loopnet-41112422");
  assert.ok(first && second);
  assert.equal(first.source, second.source);
  assert.equal(first.sourceId, second.sourceId);
  assert.equal(first.listingUrl, second.listingUrl);
});

test("configured LoopNet probe is one bounded address-sale call and preserves curated provenance", async () => {
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = async (url: string | URL) => {
    calls.push(String(url));
    return new Response(JSON.stringify({
      status: "success",
      data: [{
        listingId: "41112422",
        address: "9 Industrial Park, Waldwick, NJ 07463",
        latitude: 41.0205733,
        longitude: -74.1265939,
        propertyType: "Industrial",
        listingUrl: "https://www.loopnet.com/Listing/41112422/",
      }],
    }), { status: 200 });
  };
  try {
    const result = await searchCommercialResearch({ apiKey: "test-key" });
    assert.equal(calls.length, 1);
    assert.match(calls[0], /searchByAddress$/);
    assert.equal(result.health.loopnet && (result.health.loopnet as any).status, "fresh");
    assert.equal(result.health.curatedCount, 2);
    assert.equal(result.health.connectorCount, 1);
    assert.equal(result.candidates.length, 2, "same LoopNet listing is deduplicated against its curated lead");
    assert.ok(result.candidates.every(candidate =>
      candidate.providerEvidence?.sourceVersion === RESEARCH_SOURCE_VERSION,
    ));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("LoopNet connector failures expose an independent retry cooldown", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("rate limited", { status: 429 });
  try {
    const result = await searchCommercialResearch({ apiKey: "test-key" });
    const loopnet = result.health.loopnet as Record<string, unknown>;
    assert.equal(loopnet.status, "cooldown");
    assert.equal(loopnet.providerErrorStatus, 429);
    assert.equal(loopnet.failureKind, "rate_limited");
    assert.equal(typeof loopnet.nextRefreshAt, "string");
    assert.equal(result.candidates.length, 2, "curated leads remain available during connector cooldown");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("reviewed 41046615 enrichment changes exact facts and restores only evidenced coordinates", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    status: "success",
    data: [{
      listingId: "41046615",
      address: "LoopNet listing 41046615 (location only)",
      propertyType: "Retail",
      listingUrl: "https://www.loopnet.com/Listing/41046615/",
      latitude: 40.98605,
      longitude: -74.13875,
    }],
  }), { status: 200 });
  try {
    const result = await searchCommercialResearch({ apiKey: "test-key" });
    const fresh = result.candidates.find(candidate => candidate.sourceId === "loopnet-probe-41046615");
    assert.ok(fresh);
    assert.equal(fresh.askingPrice, 4_000_000);
    assert.equal(fresh.rawPropertyType, "Retail / convenience store");
    assert.equal(fresh.address, "118 Godwin Ave, Midland Park, NJ 07432");
    assert.equal(fresh.listingUrl, "https://www.loopnet.com/Listing/41046615/");
    assert.equal(fresh.latitude, 40.98605, "connector coordinates are preserved");
    assert.equal(fresh.longitude, -74.13875, "connector coordinates are preserved");
    assert.equal(fresh.providerEvidence?.sourceAuthority, "research");
    assert.equal((fresh.providerEvidence?.reviewedFacts as any)?.broker, "Newmark");
    assert.equal((fresh.providerEvidence?.reviewedFacts as any)?.leasedStatus, "100% leased");

    const retained = enrichReviewedResearchCandidate({
      ...fresh,
      askingPrice: undefined,
      address: "LoopNet listing 41046615 (location only)",
      providerEvidence: {
        ...fresh.providerEvidence,
        researchStatus: "connector_observed",
      },
    });
    assert.equal(retained.askingPrice, 4_000_000);
    assert.equal(retained.address, "118 Godwin Ave, Midland Park, NJ 07432");
    assert.equal(retained.latitude, 40.98605);
    assert.equal(retained.longitude, -74.13875);
    assert.equal(retained.providerEvidence?.sourceAuthority, "research");
    const restoredFromPrior = enrichReviewedResearchCandidate({
      ...retained,
      latitude: undefined,
      longitude: undefined,
    });
    assert.equal(restoredFromPrior.latitude, 40.98605);
    assert.equal(restoredFromPrior.longitude, -74.13875);
    assert.equal(
      (restoredFromPrior.providerEvidence?.coordinateProvenance as any)?.method,
      "historical-candidate-record-restoration",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
