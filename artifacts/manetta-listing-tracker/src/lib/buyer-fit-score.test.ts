import test from "node:test";
import assert from "node:assert/strict";

import { compareBuyerFit, evaluateBuyerFit } from "./buyer-fit-score.ts";

const criteria = {
  radiusMode: "driving",
  activeAlerts: true,
  anchorAddress: "135 Greenwood Ave, Midland Park, NJ",
  allowedClasses: ["commercial", "industrial", "mixed-use", "multi-family", "land"],
  maxAllInBudget: 1_200_000,
  maxDrivingMiles: 7,
  multiUnitAllowed: true,
  constructionAllowance: 300_000,
  existingBuildingMinSqft: 2_000,
  siteCapacityMinVehicles: 20,
  vacantLandRequiresVerifiedZoning: true,
  vacantLandRequiresVerifiedBuildability: true,
  usePreference: "broad",
  includeResidentialFallbacks: true,
  businessUseRequired: false,
  intendedBusinessUse: "Electrical contractor storage",
  plannedBuildingSqft: 2000,
  parkingProgramSqft: 7000,
  siteConstraintReservePercent: 35,
} as any;
const industrialCriteria = { ...criteria, usePreference: "industrial-first" } as any;

const row = (overrides: {
  address?: string;
  normalizedClass?: string;
  askingPrice?: number;
  lotSqft?: number;
  buildingSqft?: number;
  drivingMiles?: number;
  straightLineLowerBound?: number;
  capacityEvidence?: unknown;
  industrialEvidence?: unknown;
  zoningEvidence?: unknown;
  id?: string;
}) => ({
  candidate: {
    id: overrides.id ?? "candidate",
    address: overrides.address ?? "Test property",
    normalizedClass: overrides.normalizedClass ?? "multi-family",
    askingPrice: overrides.askingPrice ?? 700_000,
    lotSqft: overrides.lotSqft,
    buildingSqft: overrides.buildingSqft,
  },
  result: {
    drivingMiles: overrides.straightLineLowerBound == null ? overrides.drivingMiles ?? 5 : undefined,
    bucket: "verification",
    evaluations: [{
      requirement: "allowedClass",
      status: !overrides.normalizedClass || overrides.normalizedClass === "unknown"
        ? "unknown"
        : criteria.allowedClasses.includes(overrides.normalizedClass) ? "pass" : "fail",
      detail: overrides.normalizedClass && overrides.normalizedClass !== "unknown"
        ? `Class ${overrides.normalizedClass}`
        : "Property class unavailable; verify commercial use",
    }, {
      requirement: "siteCapacity",
      status: "unknown",
      detail: "Screening estimate",
      evidence: overrides.capacityEvidence,
    }, {
      requirement: "industrialSuitability",
      status: (overrides.industrialEvidence as { status?: string } | undefined)?.status === "positive"
        ? "pass"
        : (overrides.industrialEvidence as { status?: string } | undefined)?.status === "negative"
          ? "fail"
          : "unknown",
      detail: overrides.industrialEvidence
        ? "The provider classifies this listing as industrial; zoning still requires verification."
        : "No provider zoning or land-use evidence establishes industrial suitability.",
      evidence: overrides.industrialEvidence,
    }, {
      requirement: "businessZoningCompatibility",
      status: (overrides.zoningEvidence as { compatibility?: string } | undefined)?.compatibility === "permitted" ? "pass" : "unknown",
      detail: "Use-specific zoning status.",
      evidence: overrides.zoningEvidence,
    }, {
      requirement: "completeSiteProgram",
      status: overrides.lotSqft == null ? "unknown" : overrides.lotSqft >= Math.ceil(9000 / 0.65) ? "pass" : "fail",
      detail: overrides.lotSqft == null ? "Lot area unavailable." : "Complete site-program screen.",
    }, {
      requirement: "drivingDistance",
      status: overrides.straightLineLowerBound == null ? "unknown" : "fail",
      detail: overrides.straightLineLowerBound == null
        ? "Road distance unavailable"
        : `Straight-line distance is ${overrides.straightLineLowerBound} miles, already beyond the 7-mile road-distance target; no road route was requested.`,
      evidence: overrides.straightLineLowerBound == null
        ? undefined
        : { status: "straight_line_prefilter", lowerBoundMiles: overrides.straightLineLowerBound },
    }],
  },
  evidence: [],
  dueDiligence: [],
}) as any;

test("large affordable parcels outrank small constrained parcels", () => {
  const largeParcel = evaluateBuyerFit(row({ lotSqft: 20_000, askingPrice: 650_000 }), criteria);
  const smallParcel = evaluateBuyerFit(row({ lotSqft: 3_000, askingPrice: 650_000 }), criteria);

  assert.ok(largeParcel.score > smallParcel.score);
  assert.ok(["A", "B"].includes(largeParcel.grade));
});
test("business-required grades need authoritative permitted zoning and adequate complete site area", () => {
  const businessCriteria = { ...criteria, businessUseRequired: true } as any;
  const unknown = evaluateBuyerFit(row({ normalizedClass: "industrial", lotSqft: 25_000 }), businessCriteria);
  assert.ok(!["A", "B"].includes(unknown.grade));
  const permitted = evaluateBuyerFit(row({
    normalizedClass: "industrial",
    lotSqft: 25_000,
    zoningEvidence: { compatibility: "permitted", authoritative: true, designation: "I-1" },
  }), businessCriteria);
  assert.ok(["A", "B"].includes(permitted.grade));
  const undersized = evaluateBuyerFit(row({
    normalizedClass: "industrial",
    lotSqft: 10_000,
    zoningEvidence: { compatibility: "permitted", authoritative: true },
  }), businessCriteria);
  assert.ok(!["A", "B"].includes(undersized.grade));
});

test("new construction does not award A or B without verified buildability and complete budget", () => {
  const fit = evaluateBuyerFit(row({
    normalizedClass: "industrial",
    buildingSqft: 500,
    lotSqft: 20_000,
    zoningEvidence: { compatibility: "permitted", authoritative: true, designation: "I-1" },
  }), {
    ...criteria,
    projectStrategy: "new_construction",
    businessUseRequired: true,
    newConstructionAllowance: 300_000,
  } as any);
  assert.ok(!["A", "B"].includes(fit.grade));
  assert.ok(fit.questions.some(question => /buildability|budget|cost/i.test(question)));
});
test("unavailable property class remains a verification grade instead of exclusion", () => {
  const fit = evaluateBuyerFit(row({ normalizedClass: "unknown" }), { ...criteria, businessUseRequired: true } as any);
  assert.notEqual(fit.grade, "F");
  assert.equal(fit.excluded, false);
  assert.ok(fit.questions.some(question => /property type/i.test(question)));
});
test("legacy parking evidence cannot override an undersized or unknown parcel", () => {
  const businessCriteria = { ...criteria, businessUseRequired: true } as any;
  for (const lotSqft of [10_000, undefined]) {
    const fit = evaluateBuyerFit(row({
      normalizedClass: "industrial",
      lotSqft,
      capacityEvidence: { potentialVehicles: 25 },
      zoningEvidence: { compatibility: "permitted", authoritative: true },
    }), businessCriteria);
    assert.ok(!["A", "B"].includes(fit.grade));
  }
});

test("an old low parking estimate does not overrule adequate redevelopment land", () => {
  const fit = evaluateBuyerFit(row({
    lotSqft: 14_000,
    capacityEvidence: 3,
  }), criteria);

  assert.ok(fit.score >= 80);
  assert.ok(fit.strengths.some(item => item.includes("complete-program screening target")));
});

test("properties outside the routed-distance target cannot receive a top grade", () => {
  const fit = evaluateBuyerFit(row({
    lotSqft: 25_000,
    askingPrice: 400_000,
    drivingMiles: 7.5,
  }), criteria);

  assert.ok(fit.score <= 74);
  assert.ok(["C", "D", "F"].includes(fit.grade));
});

test("properties outside the routed-distance target are excluded, not ordinary C choices", () => {
  const fit = evaluateBuyerFit(row({
    lotSqft: 25_000,
    askingPrice: 400_000,
    drivingMiles: 7.5,
  }), { ...criteria, businessUseRequired: true } as any);
  assert.equal(fit.excluded, true);
  assert.equal(fit.grade, "F");
  assert.ok(fit.exclusionReasons.some(reason => reason.includes("exceeds")));
});

test("straight-line prefilter candidates stay persisted but receive Grade F without road miles", () => {
  const fit = evaluateBuyerFit(row({ straightLineLowerBound: 7.4 }), criteria);
  assert.equal(fit.grade, "F");
  assert.equal(fit.excluded, true);
  assert.ok(fit.exclusionReasons.some(reason => /straight-line|road-distance target/i.test(reason)));
  assert.ok(fit.concerns.some(reason => /straight-line/i.test(reason)));
});

test("confirmed incompatible business zoning is excluded with a property-specific reason", () => {
  const fit = evaluateBuyerFit(row({
    normalizedClass: "industrial",
    lotSqft: 25_000,
    zoningEvidence: { compatibility: "incompatible", authoritative: true, designation: "R-2" },
  }), { ...criteria, businessUseRequired: true } as any);
  assert.equal(fit.excluded, true);
  assert.equal(fit.grade, "F");
  assert.ok(fit.exclusionReasons.some(reason => reason.includes("Use-specific zoning status")));
});

test("non-authoritative incompatible zoning signals remain a warning rather than an exclusion", () => {
  const fit = evaluateBuyerFit(row({
    normalizedClass: "commercial",
    lotSqft: 25_000,
    zoningEvidence: { compatibility: "incompatible", authoritative: false, designation: "R-2 Residential" },
  }), { ...criteria, businessUseRequired: true } as any);
  assert.equal(fit.excluded, false);
  assert.notEqual(fit.grade, "F");
});

test("residential-development warnings change a C label without claiming prohibition", () => {
  const fit = evaluateBuyerFit(row({
    normalizedClass: "commercial",
    lotSqft: 25_000,
    zoningEvidence: {
      compatibility: "unknown",
      authoritative: true,
      designation: "4th Ward",
      residentialDevelopmentWarning: "An official record indicates an approved residential development; this is a conflict to investigate, not proof of a legal prohibition or permission.",
    },
  }), { ...criteria, businessUseRequired: true } as any);
  assert.equal(fit.grade, "C");
  assert.equal(fit.label, "Requires residential-use review");
  assert.match(fit.summary, /Residential-development evidence/);
  assert.doesNotMatch(fit.label, /prohibited/i);
});

test("industrial evidence ranks comparable industrial property above multifamily", () => {
  const industrial = evaluateBuyerFit(row({
    normalizedClass: "industrial",
    lotSqft: 20_000,
    industrialEvidence: { status: "positive", confidence: "medium", detail: "Industrial provider class." },
  }), industrialCriteria);
  const multifamily = evaluateBuyerFit(row({
    normalizedClass: "multi-family",
    lotSqft: 20_000,
  }), industrialCriteria);
  assert.ok(industrial.score > multifamily.score);
  assert.ok(["A", "B"].includes(industrial.grade));
  assert.ok(!["A", "B"].includes(multifamily.grade));
});

test("industrial-first multifamily without evidence cannot receive a top grade", () => {
  const fit = evaluateBuyerFit(row({
    normalizedClass: "multi-family",
    lotSqft: 40_000,
    askingPrice: 300_000,
    drivingMiles: 1,
  }), industrialCriteria);
  assert.equal(fit.score, 79);
  assert.equal(fit.grade, "C");
  assert.ok(fit.concerns.some(item => item.includes("cannot receive a top grade")));
});

test("ranking ties are stable by candidate id", () => {
  const left = row({ id: "candidate-a", normalizedClass: "industrial", lotSqft: 20_000 });
  const right = row({ id: "candidate-b", normalizedClass: "industrial", lotSqft: 20_000 });
  assert.ok(compareBuyerFit(left, right, criteria) < 0);
  assert.ok(compareBuyerFit(right, left, criteria) > 0);
});

test("negative industrial evidence cannot yield a top grade", () => {
  const fit = evaluateBuyerFit(row({
    normalizedClass: "commercial",
    lotSqft: 40_000,
    askingPrice: 300_000,
    drivingMiles: 1,
    industrialEvidence: {
      status: "negative",
      confidence: "high",
      detail: "Provider-reported use “Non-industrial” does not support industrial suitability.",
    },
  }), industrialCriteria);
  assert.equal(fit.score, 79);
  assert.equal(fit.grade, "C");
  assert.ok(fit.concerns.some(item => item.includes("does not support industrial suitability")));
});

test("unknown asking price is verification-only and cannot receive an A or B", () => {
  const base = row({
    normalizedClass: "industrial",
    lotSqft: 40_000,
    drivingMiles: 1,
  });
  for (const askingPrice of [undefined, 0]) {
    const fit = evaluateBuyerFit({
      ...base,
      candidate: { ...base.candidate, askingPrice },
    }, industrialCriteria);
    assert.ok(fit.score < 80);
    assert.ok(!["A", "B"].includes(fit.grade));
    assert.ok(fit.questions.some(item => item.includes("asking price")));
  }
});