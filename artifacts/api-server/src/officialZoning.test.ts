import test from "node:test";
import assert from "node:assert/strict";
import {
  fetchOfficialZoning,
  isClearlyResidentialDistrict,
  matchOfficialDistricts,
  parseArcGisFeatures,
  pointInPolygon,
  selectNewOfficialEvidence,
} from "./officialZoning";
import { isAdministrativeWardLabel } from "./buyerRequirements";

const square = (minX: number, minY: number, maxX: number, maxY: number) => [[
  [minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY], [minX, minY],
]];
const feature = (code: string, definition: string, rings = square(-75, 40, -74, 41)) => ({
  attributes: {
    County: "Bergen",
    Jurisdiction: "Midland Park",
    Jurisdiction_Atlas: "Midland Park Borough",
    Zoning_Code: code,
    Full_District_Name: definition,
    Type_of_Zoning_District: /residential/i.test(definition) ? "Residential" : "Nonresidential",
    Special_Notes: "Consult the municipal ordinance.",
    Tooltip_Notes: "Atlas district boundary.",
  },
  geometry: { rings },
});

test("point-in-polygon handles holes and polygon boundaries", () => {
  const rings = [
    ...square(0, 0, 10, 10),
    ...square(3, 3, 7, 7),
  ];
  assert.equal(pointInPolygon([1, 1], rings), "inside");
  assert.equal(pointInPolygon([5, 5], rings), "outside");
  assert.equal(pointInPolygon([0, 4], rings), "boundary");
  assert.equal(pointInPolygon([3, 4], rings), "boundary");
  assert.equal(pointInPolygon([11, 4], rings), "outside");
});

test("ArcGIS response parsing validates polygon feature shape", () => {
  const parsed = parseArcGisFeatures({ features: [feature("I-2", "Industrial District (Manufacturing)")], exceededTransferLimit: true });
  assert.equal(parsed.features[0].attributes.Zoning_Code, "I-2");
  assert.equal(parsed.exceededTransferLimit, true);
  assert.equal(parsed.recordCount, 1);
  const withGeometryGap = parseArcGisFeatures({
    features: [feature("I-2", "Industrial District (Manufacturing)"), { attributes: { Zoning_Code: "OR" } }],
  });
  assert.equal(withGeometryGap.features.length, 1);
  assert.equal(withGeometryGap.recordCount, 2);
  assert.throws(() => parseArcGisFeatures({ features: [{ attributes: {} }] }), /no usable polygon geometry/);
  assert.throws(() => parseArcGisFeatures({ error: { message: "bad" } }), /malformed|error/);
});

test("residential classification is conservative and nonresidential labels keep use unknown", () => {
  assert.equal(isClearlyResidentialDistrict("R-2", "One Family Residential District"), true);
  assert.equal(isClearlyResidentialDistrict("R-3", "Industrial, Age-Restricted Multifamily"), false);
  assert.equal(isClearlyResidentialDistrict("I-2", "Industrial District (Manufacturing)"), false);
  assert.equal(isClearlyResidentialDistrict("B-1", "Neighborhood Business"), false);
  assert.equal(isClearlyResidentialDistrict("R-O", "Research Office District"), false);
  assert.equal(isClearlyResidentialDistrict("X", "Unclassified", "Residential"), true);
  assert.equal(isClearlyResidentialDistrict("R-9", "Regional mixed-use", "Nonresidential"), false);
  const [industrial] = matchOfficialDistricts(
    [{ longitude: -74.5, latitude: 40.5 }],
    [feature("I-2", "Industrial District (Manufacturing)")],
  );
  assert.equal(industrial?.compatibility, "unknown");
  assert.equal(industrial?.designation, "I-2");
  assert.equal(industrial?.sourceType, "municipal");
  assert.equal(industrial?.county, "Bergen");
  assert.equal(industrial?.districtType, "Nonresidential");
  assert.equal(industrial?.specialNotes, "Consult the municipal ordinance.");
  assert.equal(industrial?.sourceTitle, "NJTPA Zoning Atlas (2026)");
  assert.equal(industrial?.sourceUrl, "https://www.arcgis.com/home/item.html?id=2b937e6659944874b4764739a83c9c1b");
  assert.equal(industrial?.ordinanceUrl, "https://ecode360.com/34953997");
});

test("administrative ward labels never become zoning districts", () => {
  assert.equal(isAdministrativeWardLabel("4th Ward"), true);
  assert.equal(isAdministrativeWardLabel("Ward 5"), true);
  assert.equal(isAdministrativeWardLabel("R-4"), false);
  const [ward] = matchOfficialDistricts(
    [{ longitude: -74.5, latitude: 40.5 }],
    [feature("4th Ward", "4th Ward administrative area")],
  );
  assert.equal(ward?.compatibility, "unknown");
  assert.equal(ward?.administrativeLabel, true);
});

test("residential evidence is incompatible while conflicting polygons remain visibly ambiguous", () => {
  const point = [{ longitude: -74.5, latitude: 40.5 }];
  const [residential] = matchOfficialDistricts(point, [feature("R-1", "Single Family Residential")]);
  assert.equal(residential?.compatibility, "incompatible");
  const [conflict] = matchOfficialDistricts(point, [
    feature("R-1", "Residential"),
    feature("I-2", "Industrial"),
  ]);
  assert.equal(conflict?.compatibility, "unknown");
  assert.equal(conflict?.ambiguous, true);
  assert.equal(conflict?.confidence, "low");
});

test("fingerprints are stable for identical official facts", () => {
  const points = [{ longitude: -74.5, latitude: 40.5 }];
  const first = matchOfficialDistricts(points, [feature("I-2", "Industrial")])[0];
  const second = matchOfficialDistricts(points, [feature("I-2", "Industrial")])[0];
  assert.equal(first?.fingerprint, second?.fingerprint);
});

test("fingerprint persistence is idempotent and scoped per candidate", () => {
  const evidence = matchOfficialDistricts(
    [{ longitude: -74.5, latitude: 40.5 }],
    [feature("I-2", "Industrial")],
  )[0]!;
  const selected = selectNewOfficialEvidence(
    [{ candidateId: "candidate-a", value: evidence }],
    [
      { candidateId: "candidate-a", evidence },
      { candidateId: "candidate-a", evidence },
      { candidateId: "candidate-b", evidence },
    ],
  );
  assert.deepEqual(selected.map(item => item.candidateId), ["candidate-b"]);
});

test("official lookup uses one bounding envelope and paginates transfer-limited results", async () => {
  const urls: URL[] = [];
  const pages = [
    { features: [feature("I-2", "Industrial")], exceededTransferLimit: true },
    { features: [], exceededTransferLimit: false },
  ];
  const results = await fetchOfficialZoning([
    { longitude: -74.5, latitude: 40.5 },
    { longitude: -73.5, latitude: 41.5 },
  ], {
    pageSize: 1,
    fetch: async input => {
      urls.push(new URL(input));
      return { ok: true, status: 200, json: async () => pages.shift() };
    },
  });
  assert.equal(urls.length, 2);
  assert.equal(urls[0].searchParams.get("geometry"), "-74.5,40.5,-73.5,41.5");
  assert.match(urls[0].toString(), /services1\.arcgis\.com/);
  assert.match(urls[0].searchParams.get("outFields") || "", /Zoning_Code/);
  assert.equal(urls[1].searchParams.get("resultOffset"), "1");
  assert.equal(results[0]?.designation, "I-2");
  assert.equal(results[1], undefined);
});

test("source outages and malformed responses reject explicitly", async () => {
  await assert.rejects(
    fetchOfficialZoning([{ longitude: -74.5, latitude: 40.5 }], {
      fetch: async () => ({ ok: false, status: 503, json: async () => ({}) }),
    }),
    /HTTP 503/,
  );
  await assert.rejects(
    fetchOfficialZoning([{ longitude: -74.5, latitude: 40.5 }], {
      fetch: async () => ({ ok: true, status: 200, json: async () => ({ nope: true }) }),
    }),
    /malformed/,
  );
  await assert.rejects(
    fetchOfficialZoning([{ longitude: -74.5, latitude: 40.5 }], {
      timeoutMs: 5,
      fetch: async (_input, init) => new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("request aborted")));
      }),
    }),
    /aborted/,
  );
});