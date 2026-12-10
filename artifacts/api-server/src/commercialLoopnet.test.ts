import test from "node:test";
import assert from "node:assert/strict";
import {
  MIDLAND_PARK_SALE_QUERY,
  loopnetSaleEndpointForTests,
  normalizeLoopnetSale,
  searchLoopnetCommercialSale,
  LOOPNET_SALE_SOURCE_VERSION,
} from "./commercialLoopnet";

test("normalizes compact sale records without inventing purchase facts", () => {
  const candidate = normalizeLoopnetSale({
    listingId: "41959160",
    coordinations: [[-74.2, 41.0]],
    listingUrl: "https://example.invalid/not-a-loopnet-listing",
  });
  assert.equal(candidate?.source, "loopnet");
  assert.equal(candidate?.sourceId, "41959160");
  assert.equal(candidate?.transactionType, "sale");
  assert.equal(candidate?.normalizedClass, "unknown");
  assert.equal(candidate?.askingPrice, undefined);
  assert.equal(candidate?.buildingSqft, undefined);
  assert.match(candidate?.address || "", /location only/i);
  assert.equal(candidate?.latitude, 41);
  assert.equal(candidate?.longitude, -74.2);
  assert.equal(candidate?.listingUrl, "https://www.loopnet.com/Listing/41959160/");
  assert.equal(candidate?.providerEvidence?.sourceVersion, LOOPNET_SALE_SOURCE_VERSION);
  assert.equal(candidate?.providerEvidence?.compactRecord, true);
});

test("normalizes the documented grouped address-sale response", async () => {
  const originalFetch = globalThis.fetch;
  let request: { url: string; init?: RequestInit } | undefined;
  globalThis.fetch = async (url: string | URL, init?: RequestInit) => {
    request = { url: String(url), init };
    return new Response(JSON.stringify({
      status: "success",
      message: "Request has been successful.",
      data: [{
        allListingIds: [41046615, 40408734],
        listings: [
          { listingID: 41046615, latitude: 40.98605, longitude: -74.138748 },
          { listingID: 40408734, latitude: 40.998717, longitude: -74.15484 },
        ],
      }],
    }), { status: 200 });
  };
  try {
    const results = await searchLoopnetCommercialSale({
      query: MIDLAND_PARK_SALE_QUERY,
      page: 1,
      apiKey: "test-key",
    });
    assert.equal(results.length, 2);
    assert.equal(results[0].sourceId, "41046615");
    assert.equal(results[0].askingPrice, undefined);
    const captured = request as unknown as { url: string; init?: RequestInit };
    assert.equal(captured.url, loopnetSaleEndpointForTests);
    assert.equal(captured.init?.method, "POST");
    assert.deepEqual(JSON.parse(String(captured.init?.body)), {
      country: "US",
      state: "NJ",
      city: "Midland Park",
      county: null,
      zipCode: "07432",
      page: 1,
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("rejects non-US or malformed address queries before spending a request", async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return new Response("{}");
  };
  try {
    await assert.rejects(
      searchLoopnetCommercialSale({
        query: { ...MIDLAND_PARK_SALE_QUERY, country: "CA" as "US" },
        apiKey: "test-key",
      }),
      /verified US address query/i,
    );
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("page count is bounded", async () => {
  await assert.rejects(
    searchLoopnetCommercialSale({
      query: MIDLAND_PARK_SALE_QUERY,
      page: 6,
      apiKey: "test-key",
    }),
    /page must be an integer from 1 through 5/i,
  );
});