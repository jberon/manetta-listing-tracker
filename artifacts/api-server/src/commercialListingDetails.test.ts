import test from "node:test";
import assert from "node:assert/strict";

import { projectCommercialAcquisitionDetails } from "./commercialListingDetails";

test("projects saved detail facts without exposing raw contacts or galleries", () => {
  const projected = projectCommercialAcquisitionDetails({
    source: "crexi",
    freshnessAt: "2026-01-02T00:00:00.000Z",
    raw: {
      search: {
        brokerage_name: "Search Brokerage",
        brokers: [{ name: "Search Broker" }],
        has_om: true,
      },
      detail: {
        updated_on: "2026-01-03T00:00:00.000Z",
        tenancy: "Single tenant",
        occupancy: 85,
        buildings_count: "2",
        loading_docks: 3,
        dock_high_doors: 2,
        offers_due_on: "2026-02-01T15:00:00Z",
        auction_ends_on: "2026-02-15T15:00:00Z",
        ownership: "Fee simple",
        ground_lease: "No",
        building_class: "B",
        year_built: "1984",
        year_renovated: 2018,
        thumbnail_url: "https://images.example.test/listing.jpg",
        images: [
          { url: "https://images.example.test/gallery-1.jpg" },
          { url: "https://images.example.test/gallery-2.jpg" },
        ],
        brokers: [{
          first_name: "Detail",
          last_name: "Broker",
          email: "broker@example.test",
          phone: "555-0100",
          licenses: ["NJ-123"],
          brokerage_name: "Nested Detail Brokerage",
          brokerage_website: "https://nested-brokerage.example.test",
        }],
        login_required_fields: ["Parking Spaces"],
        has_flyer: true,
        has_video: false,
      },
    },
  });

  assert.equal(projected.sourceAuthority, "property_detail");
  assert.equal(projected.observedAt, "2026-01-03T00:00:00.000Z");
  assert.equal(projected.thumbnailUrl, "https://images.example.test/listing.jpg");
  assert.deepEqual(projected.brokerNames, ["Detail Broker"]);
  assert.deepEqual(projected.brokerLicenses, ["NJ-123"]);
  assert.equal(projected.brokerageName, "Nested Detail Brokerage");
  assert.equal(projected.brokerageWebsite, "https://nested-brokerage.example.test/");
  assert.equal(projected.occupancy, 85);
  assert.equal(projected.saleDeadline, "2026-02-01T15:00:00Z");
  assert.equal(projected.auctionDeadline, "2026-02-15T15:00:00Z");
  assert.equal(projected.buildingsCount, 2);
  assert.equal(projected.loadingDocks, 3);
  assert.equal(projected.dockHighDoors, 2);
  assert.equal(projected.yearBuilt, 1984);
  assert.equal(projected.yearRenovated, 2018);
  assert.deepEqual(projected.documentFlags, {
    hasOm: true,
    hasFlyer: true,
    hasVideo: false,
    hasVirtualTour: undefined,
  });
  assert.deepEqual(projected.loginRequiredFields, ["Parking Spaces"]);
  assert.equal("email" in projected, false);
  assert.equal("phone" in projected, false);
  assert.equal((projected as Record<string, unknown>).images, undefined);
});

test("hydrates a saved candidate's nested raw search/detail shape", () => {
  const projected = projectCommercialAcquisitionDetails({
    source: "crexi",
    providerEvidence: {
      provider: "parse-crexi",
      detailStatus: "fetched",
    },
    raw: {
      source: "crexi",
      raw: {
        search: { brokerage_name: "Saved Search Brokerage" },
        detail: {
          tenancy: "Multi-tenant",
          year_renovated: 2020,
          brokers: [{ full_name: "Saved Broker", license: "NJ-456" }],
        },
      },
    },
  });

  assert.equal(projected.sourceAuthority, "property_detail");
  assert.equal(projected.detailStatus, "fetched");
  assert.equal(projected.tenancy, "Multi-tenant");
  assert.equal(projected.yearRenovated, 2020);
  assert.equal(projected.brokerageName, "Saved Search Brokerage");
  assert.deepEqual(projected.brokerNames, ["Saved Broker"]);
  assert.deepEqual(projected.brokerLicenses, ["NJ-456"]);
});

test("keeps missing facts absent and distinguishes login-restricted fields", () => {
  const projected = projectCommercialAcquisitionDetails({
    source: "crexi",
    providerEvidence: {
      provider: "parse-crexi",
      detailStatus: "fetched",
      detail: {
        loginRequiredFields: ["Occupancy", "Brokerage Website"],
      },
    },
    raw: {
      search: {
        has_om: false,
      },
    },
  });

  assert.equal(projected.sourceAuthority, "property_detail");
  assert.deepEqual(projected.loginRequiredFields, ["Occupancy", "Brokerage Website"]);
  assert.equal(projected.occupancy, undefined);
  assert.equal(projected.brokerageWebsite, undefined);
  assert.equal(projected.yearBuilt, undefined);
  assert.equal(projected.thumbnailUrl, undefined);
  assert.equal(projected.documentFlags.hasOm, false);
});

test("rejects unsafe image and brokerage URLs without inventing protocols", () => {
  const projected = projectCommercialAcquisitionDetails({
    source: "crexi",
    raw: {
      detail: {
        image_url: "javascript:alert(1)",
        brokerage_website: "brokerage.example.test",
        brokers: [{ name: "Broker" }],
      },
    },
  });

  assert.equal(projected.thumbnailUrl, undefined);
  assert.equal(projected.brokerageWebsite, undefined);
});