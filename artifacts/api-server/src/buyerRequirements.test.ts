import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_BUYER_SEARCH, buyerSearchCriteriaSchema } from "@workspace/db";
import { buyerEvidenceInputSchema, capacityEvidenceStatus, criteriaSnapshotsMatch, evaluateBuyerCandidate, normalizeIndustrialSuitability, parseZoningEvidenceRecord, resolveZoningEvidence } from "./buyerRequirements";
import { assertInventoryProviderSucceeded, commercialCandidateStorageValues, normalizeRentCastCommercial, RentCastCoverageError, searchRentCastCommercial } from "./commercialRentcast";
import { normalizeRealtorCommercial, searchRealtorCommercial, searchRealtorCommercialArea } from "./commercialRealtor";
import { createOsrmRouter, findNearbyMunicipalities, straightLineMiles } from "./geospatial";

const CONVERSION_BUYER_CRITERIA = {
  ...DEFAULT_BUYER_SEARCH.criteria,
  projectStrategy: "conversion" as const,
};

test("default buyer criteria is exact and valid", () => {
  const x = buyerSearchCriteriaSchema.parse(DEFAULT_BUYER_SEARCH.criteria);
  assert.equal(DEFAULT_BUYER_SEARCH.name, "Midland Park Electrical Company");
  assert.equal(x.maxDrivingMiles, 7);
  assert.deepEqual(x.allowedClasses, ["commercial", "industrial", "mixed-use", "land"]);
  assert.equal(x.usePreference, "industrial-first");
  assert.equal(x.includeResidentialFallbacks, false);
  assert.equal(x.businessUseRequired, true);
  assert.equal(x.projectStrategy, "new_construction");
  assert.equal(x.newConstructionAllowance, 300000);
  assert.equal(x.plannedBuildingSqft, 2000);
  assert.equal(x.parkingProgramSqft, 7000);
});
test("lease alternatives remain outside purchase-price budget grading", () => {
  const evaluation = evaluateBuyerCandidate(DEFAULT_BUYER_SEARCH.criteria, {
    normalizedClass: "industrial",
    transactionType: "lease",
    askingPrice: 9_999_999,
    buildingSqft: 2_500,
    lotSqft: 20_000,
    siteCapacityVehicles: 20,
  }, 2);
  const budget = evaluation.evaluations.find(x => x.requirement === "allInBudget");
  assert.equal(budget?.status, "unknown");
  assert.match(budget?.detail || "", /rent is not a purchase price/i);
});
test("zero or missing asking price remains an unknown budget requirement", () => {
  for (const askingPrice of [undefined, 0]) {
    const evaluation = evaluateBuyerCandidate(DEFAULT_BUYER_SEARCH.criteria, {
      normalizedClass: "industrial",
      askingPrice,
      buildingSqft: 3_000,
      lotSqft: 40_000,
      siteCapacityVehicles: 25,
    }, 2);
    assert.equal(evaluation.evaluations.find(item => item.requirement === "allInBudget")?.status, "unknown");
    assert.equal(evaluation.bucket, "verification");
  }
});
test("known purchase lower bound fails budget even when optional construction costs are unknown", () => {
  const evaluation = evaluateBuyerCandidate(DEFAULT_BUYER_SEARCH.criteria, {
    normalizedClass: "commercial",
    askingPrice: 4_000_000,
    buildingSqft: 5_000,
    lotSqft: 37_462,
    siteCapacityVehicles: 76,
  }, 1.1);
  const budget = evaluation.evaluations.find(item => item.requirement === "allInBudget");
  assert.equal(budget?.status, "fail");
  assert.match(budget?.detail || "", /known lower-bound cost/i);
});
test("verified sale records with unavailable class remain verification items", () => {
  const evaluation = evaluateBuyerCandidate(DEFAULT_BUYER_SEARCH.criteria, {
    normalizedClass: "unknown",
    transactionType: "sale",
  }, 1.1);
  const classEvaluation = evaluation.evaluations.find(x => x.requirement === "allowedClass");
  assert.equal(classEvaluation?.status, "unknown");
  assert.equal(evaluation.overall, "unknown");
  assert.equal(evaluation.bucket, "verification");
});
test("legacy criteria safely default to broad search with residential fallbacks", () => {
  const {
    usePreference: _usePreference,
    includeResidentialFallbacks: _fallbacks,
    projectStrategy: _projectStrategy,
    ...legacy
  } = DEFAULT_BUYER_SEARCH.criteria;
  const parsed = buyerSearchCriteriaSchema.parse(legacy);
  assert.equal(parsed.usePreference, "broad");
  assert.equal(parsed.includeResidentialFallbacks, true);
  assert.equal(parsed.projectStrategy, "conversion");
});

test("optional construction allowances preserve zero, omit undefined, and reject null", () => {
  for (const field of ["siteworkAllowance", "demolitionAllowance", "softCostAllowance", "contingencyAllowance"] as const) {
    const withZero = buyerSearchCriteriaSchema.parse({
      ...DEFAULT_BUYER_SEARCH.criteria,
      [field]: 0,
    });
    assert.equal(withZero[field], 0, `${field} should preserve an explicit zero`);
    const roundTripped = buyerSearchCriteriaSchema.parse(JSON.parse(JSON.stringify(withZero)));
    assert.equal(roundTripped[field], 0, `${field} should survive JSON round-trip`);
    assert.throws(() => buyerSearchCriteriaSchema.parse({
      ...DEFAULT_BUYER_SEARCH.criteria,
      [field]: null,
    }), `${field} null should not become a zero allowance`);
    assert.throws(() => buyerSearchCriteriaSchema.parse({
      ...DEFAULT_BUYER_SEARCH.criteria,
      [field]: -1,
    }), `${field} negative values should be rejected`);
  }
  const withoutOptionalAllowances = buyerSearchCriteriaSchema.parse(DEFAULT_BUYER_SEARCH.criteria);
  for (const field of ["siteworkAllowance", "demolitionAllowance", "softCostAllowance", "contingencyAllowance"] as const) {
    assert.equal(withoutOptionalAllowances[field], undefined, `${field} should remain unknown when omitted`);
  }
});
test("business zoning warns on raw residential text, caps unknown, and accepts authoritative permitted evidence", () => {
  const base = { normalizedClass: "commercial", askingPrice: 500_000, buildingSqft: 2_500, lotSqft: 20_000, siteCapacityVehicles: 20 };
  const residential = evaluateBuyerCandidate(DEFAULT_BUYER_SEARCH.criteria, { ...base, zoning: "R-2 Residential" }, 2);
  assert.equal(residential.evaluations.find(x => x.requirement === "businessZoningCompatibility")?.status, "unknown");
  assert.match(residential.evaluations.find(x => x.requirement === "businessZoningCompatibility")?.detail || "", /not authoritative proof/);
  const unknown = evaluateBuyerCandidate(DEFAULT_BUYER_SEARCH.criteria, base, 2);
  assert.equal(unknown.evaluations.find(x => x.requirement === "businessZoningCompatibility")?.status, "unknown");
  const permitted = evaluateBuyerCandidate(DEFAULT_BUYER_SEARCH.criteria, {
    ...base,
    zoning: "I-1",
    zoningEvidenceStatus: "permitted",
    zoningEvidenceSource: "Municipal zoning officer letter",
    zoningEvidenceDate: "2026-09-09T00:00:00.000Z",
    zoningEvidenceAuthoritative: true,
  }, 2);
  assert.equal(permitted.evaluations.find(x => x.requirement === "businessZoningCompatibility")?.status, "pass");
  const residentialCode = evaluateBuyerCandidate(DEFAULT_BUYER_SEARCH.criteria, { ...base, zoning: "R-2" }, 2);
  assert.equal(residentialCode.evaluations.find(x => x.requirement === "businessZoningCompatibility")?.status, "unknown");
  const authoritativeIncompatible = evaluateBuyerCandidate(DEFAULT_BUYER_SEARCH.criteria, {
    ...base,
    zoning: "R-2",
    zoningEvidenceStatus: "incompatible",
    zoningEvidenceSource: "Municipal zoning ordinance",
    zoningEvidenceAuthoritative: true,
  }, 2);
  assert.equal(authoritativeIncompatible.evaluations.find(x => x.requirement === "businessZoningCompatibility")?.status, "fail");
  const providerText = evaluateBuyerCandidate(DEFAULT_BUYER_SEARCH.criteria, {
    ...base,
    landUse: "Residential; contractor storage prohibited",
    evidenceSource: "rentcast",
  }, 2);
  assert.equal(providerText.evaluations.find(x => x.requirement === "businessZoningCompatibility")?.status, "unknown");
  assert.match(providerText.evaluations.find(x => x.requirement === "businessZoningCompatibility")?.detail || "", /Provider or listing text/);
});
test("conditional and conflicting or prohibited use evidence stay out of strict matches", () => {
  const base = { normalizedClass: "industrial", askingPrice: 500_000, buildingSqft: 2_500, lotSqft: 20_000, siteCapacityVehicles: 20 };
  const conditional = evaluateBuyerCandidate(CONVERSION_BUYER_CRITERIA, {
    ...base, zoningEvidenceStatus: "conditional", zoningEvidenceSource: "Municipal code",
  }, 2);
  assert.equal(conditional.overall, "unknown");
  const prohibited = evaluateBuyerCandidate(CONVERSION_BUYER_CRITERIA, {
    ...base, zoning: "I-1 — outdoor storage prohibited",
  }, 2);
    assert.equal(prohibited.evaluations.find(x => x.requirement === "businessZoningCompatibility")?.status, "unknown");
    assert.match(prohibited.evaluations.find(x => x.requirement === "businessZoningCompatibility")?.detail || "", /confirm the authoritative ordinance/);
  const prohibitedVehicles = evaluateBuyerCandidate(CONVERSION_BUYER_CRITERIA, {
    ...base, zoning: "I-1 — commercial vehicles prohibited",
    zoningEvidenceStatus: "permitted",
    zoningEvidenceSource: "Municipal code",
    zoningEvidenceAuthoritative: true,
  }, 2);
  assert.equal(prohibitedVehicles.evaluations.find(x => x.requirement === "businessZoningCompatibility")?.status, "pass");
  const industrialOnly = evaluateBuyerCandidate(CONVERSION_BUYER_CRITERIA, {
    ...base, zoning: "I-1 Industrial; residential use prohibited",
    zoningEvidenceStatus: "permitted",
    zoningEvidenceSource: "Municipal code",
    zoningEvidenceAuthoritative: true,
  }, 2);
  assert.equal(industrialOnly.evaluations.find(x => x.requirement === "businessZoningCompatibility")?.status, "pass");
  for (const zoning of ["Residential", "Residential-only", "No outdoor storage"]) {
    const denied = evaluateBuyerCandidate(CONVERSION_BUYER_CRITERIA, {
      ...base, zoning,
    }, 2);
    assert.equal(denied.evaluations.find(x => x.requirement === "businessZoningCompatibility")?.status, "unknown", zoning);
  }
  const scoped = evaluateBuyerCandidate(CONVERSION_BUYER_CRITERIA, {
    ...base, unitCount: 1, zoning: "Warehouse permitted; residential use prohibited",
    zoningEvidenceStatus: "permitted", zoningEvidenceSource: "Municipal code", zoningEvidenceAuthoritative: true,
  }, 2);
  assert.equal(scoped.evaluations.find(x => x.requirement === "businessZoningCompatibility")?.status, "pass");
  assert.equal(scoped.overall, "pass");
  assert.equal(scoped.bucket, "strict");
  for (const zoning of ["Warehouse use is not prohibited", "No restrictions on fleet parking"]) {
    const allowed = evaluateBuyerCandidate(CONVERSION_BUYER_CRITERIA, {
      ...base, unitCount: 1, zoning,
      zoningEvidenceStatus: "permitted", zoningEvidenceSource: "Municipal code", zoningEvidenceAuthoritative: true,
    }, 2);
    assert.equal(allowed.evaluations.find(x => x.requirement === "businessZoningCompatibility")?.status, "pass", zoning);
    assert.equal(allowed.overall, "pass", zoning);
  }
  const separateFields = evaluateBuyerCandidate(CONVERSION_BUYER_CRITERIA, {
    ...base, unitCount: 1, zoning: "Residential use prohibited", landUse: "Warehouse",
    zoningEvidenceStatus: "permitted", zoningEvidenceSource: "Municipal code", zoningEvidenceAuthoritative: true,
  }, 2);
  assert.equal(separateFields.overall, "pass");
});
test("listing and broker claims cannot establish permitted business zoning", () => {
  const evaluation = evaluateBuyerCandidate(DEFAULT_BUYER_SEARCH.criteria, {
    normalizedClass: "industrial",
    askingPrice: 500_000,
    buildingSqft: 2_500,
    lotSqft: 20_000,
    siteCapacityVehicles: 20,
    zoningEvidenceStatus: "permitted",
    zoningEvidenceSource: "Broker listing",
    zoningEvidenceAuthoritative: false,
  }, 2);
  assert.equal(evaluation.evaluations.find(x => x.requirement === "businessZoningCompatibility")?.status, "unknown");
  assert.equal(evaluation.overall, "unknown");
});

test("residential development evidence stays a specific conservative conflict signal", () => {
  const base = {
    normalizedClass: "commercial",
    askingPrice: 500_000,
    buildingSqft: 2_500,
    lotSqft: 20_000,
    siteCapacityVehicles: 20,
    residentialDevelopmentEvidence: {
      kind: "residential_development",
      claim: "approved",
      authority: "official_approval",
      authoritative: true,
    },
  };
  const official = evaluateBuyerCandidate(DEFAULT_BUYER_SEARCH.criteria, base, 2);
  const officialZoning = official.evaluations.find(item => item.requirement === "businessZoningCompatibility");
  assert.equal(officialZoning?.status, "unknown");
  assert.match(officialZoning?.detail || "", /approved residential development/);
  assert.match(officialZoning?.detail || "", /not proof of a legal prohibition/);

  const listing = evaluateBuyerCandidate(DEFAULT_BUYER_SEARCH.criteria, {
    ...base,
    residentialDevelopmentEvidence: {
      kind: "residential_development",
      claim: "marketed",
      authority: "listing",
      authoritative: false,
    },
  }, 2);
  assert.equal(listing.evaluations.find(item => item.requirement === "businessZoningCompatibility")?.status, "unknown");
  assert.match(listing.evaluations.find(item => item.requirement === "businessZoningCompatibility")?.detail || "", /listing or research source/);
});

test("residential development evidence requires its structured claim", () => {
  assert.throws(() => buyerEvidenceInputSchema.parse({
    searchId: "adf9b213-ea79-47ed-bdd6-e67792306fa2",
    field: "residentialDevelopment",
    status: "unknown",
    value: { claim: "approved" },
  }));
  const listing = evaluateBuyerCandidate(DEFAULT_BUYER_SEARCH.criteria, {
    normalizedClass: "commercial",
    askingPrice: 500_000,
    buildingSqft: 2_500,
    lotSqft: 20_000,
    siteCapacityVehicles: 20,
    residentialDevelopmentEvidence: {
      kind: "residential_development",
      claim: "approved",
      authority: "listing",
      authoritative: true,
    },
  }, 2);
  assert.match(
    listing.evaluations.find(item => item.requirement === "businessZoningCompatibility")?.detail || "",
    /listing or research source/,
  );
});
test("zoning evidence payload consistency and authority hierarchy are enforced", () => {
  assert.throws(() => buyerEvidenceInputSchema.parse({
    searchId: "adf9b213-ea79-47ed-bdd6-e67792306fa2",
    field: "zoning",
    status: "unknown",
    value: { compatibility: "permitted", sourceType: "municipal" },
  }));
  const resolved = resolveZoningEvidence([
    { status: "pass", value: { compatibility: "permitted", sourceType: "broker" } },
    { status: "fail", value: { compatibility: "incompatible", sourceType: "municipal" } },
  ]);
  assert.equal(resolved?.parsed.compatibility, "incompatible");
  assert.equal(resolved?.parsed.authoritative, true);
  const permittedResolution = resolveZoningEvidence([
    { status: "fail", value: { compatibility: "incompatible", sourceType: "broker" } },
    { status: "pass", value: { compatibility: "permitted", sourceType: "municipal" } },
  ]);
  const land = evaluateBuyerCandidate(CONVERSION_BUYER_CRITERIA, {
    normalizedClass: "land",
    unitCount: 0,
    askingPrice: 500_000,
    lotSqft: 20_000,
    buildabilityVerified: true,
    siteCapacityVehicles: 20,
    zoningVerified: false,
    zoningEvidenceStatus: permittedResolution?.parsed.compatibility,
    zoningEvidenceSource: "Municipal zoning determination",
    zoningEvidenceAuthoritative: permittedResolution?.parsed.authoritative,
  }, 2);
  assert.equal(land.overall, "pass");
  assert.equal(land.bucket, "strict");
});

test("conflicting authoritative intended-use findings remain unresolved", () => {
  const resolved = resolveZoningEvidence([
    { status: "pass", value: { compatibility: "permitted", sourceType: "municipal" } },
    { status: "fail", value: { compatibility: "incompatible", sourceType: "attorney" } },
  ]);
  assert.equal(resolved?.parsed.compatibility, "unknown");
  assert.equal(resolved?.parsed.authoritative, true);
});

test("legacy ward zoning evidence is always normalized to unknown", () => {
  for (const status of ["pass", "fail", "unknown"] as const) {
    const compatibility = status === "pass" ? "permitted" : status === "fail" ? "incompatible" : "unknown";
    const parsed = parseZoningEvidenceRecord({
      status,
      value: {
        compatibility,
        sourceType: "municipal",
        designation: "4th Ward",
      },
    });
    assert.equal(parsed?.compatibility, "unknown");
    assert.equal(parsed?.administrativeLabel, true);
  }
  const evaluation = evaluateBuyerCandidate(DEFAULT_BUYER_SEARCH.criteria, {
    normalizedClass: "commercial",
    askingPrice: 500_000,
    buildingSqft: 2_500,
    lotSqft: 20_000,
    zoning: "4th Ward",
    zoningEvidenceStatus: "incompatible",
    zoningEvidenceSource: "Municipal zoning map",
    zoningEvidenceAuthoritative: true,
  }, 2);
  assert.equal(evaluation.evaluations.find(item => item.requirement === "businessZoningCompatibility")?.status, "unknown");
});

test("explicit authoritative intended-use evidence outranks automatic official district evidence", () => {
  const resolved = resolveZoningEvidence([
    {
      status: "unknown",
      value: {
        kind: "automatic_official_district",
        compatibility: "unknown",
        sourceType: "municipal",
      },
    },
    {
      status: "pass",
      value: { compatibility: "permitted", sourceType: "attorney" },
    },
  ]);
  assert.equal(resolved?.parsed.compatibility, "permitted");
  assert.equal(resolved?.parsed.automaticOfficialDistrict, false);
});
test("complete site program rejects undersized parcels", () => {
  const evaluation = evaluateBuyerCandidate(DEFAULT_BUYER_SEARCH.criteria, {
    normalizedClass: "industrial",
    askingPrice: 500_000,
    buildingSqft: 2_500,
    lotSqft: 10_000,
    siteCapacityVehicles: 20,
    zoningEvidenceStatus: "permitted",
    zoningEvidenceSource: "Municipal code",
    zoningEvidenceAuthoritative: true,
  }, 2);
  const site = evaluation.evaluations.find(x => x.requirement === "completeSiteProgram");
  assert.equal(site?.status, "fail");
  assert.match(site?.detail || "", /screening target/);
});

test("new construction ignores existing building size and screens the complete site program", () => {
  const newConstruction = {
    ...DEFAULT_BUYER_SEARCH.criteria,
    projectStrategy: "new_construction" as const,
  };
  const evaluation = evaluateBuyerCandidate(newConstruction, {
    normalizedClass: "industrial",
    askingPrice: 500_000,
    buildingSqft: 500,
    lotSqft: 14_000,
    buildabilityVerified: true,
    zoningEvidenceStatus: "permitted",
    zoningEvidenceSource: "Municipal code",
    zoningEvidenceAuthoritative: true,
  }, 2);
  assert.equal(evaluation.evaluations.some(item => item.requirement === "existingBuildingMinimumSqft"), false);
  assert.equal(evaluation.evaluations.find(item => item.requirement === "completeSiteProgram")?.status, "pass");
  assert.equal(evaluation.evaluations.find(item => item.requirement === "verifiedBuildability")?.status, "pass");
  assert.equal(evaluation.evaluations.find(item => item.requirement === "allInBudget")?.status, "unknown");
});

test("conversion still requires the existing building minimum", () => {
  const evaluation = evaluateBuyerCandidate({
    ...DEFAULT_BUYER_SEARCH.criteria,
    projectStrategy: "conversion",
  }, {
    normalizedClass: "industrial",
    askingPrice: 500_000,
    buildingSqft: 500,
    lotSqft: 20_000,
    siteCapacityVehicles: 20,
    zoningEvidenceStatus: "permitted",
    zoningEvidenceSource: "Municipal code",
    zoningEvidenceAuthoritative: true,
  }, 2);
  assert.equal(evaluation.evaluations.find(item => item.requirement === "existingBuildingMinimumSqft")?.status, "fail");
});

test("inconsistent multi-parcel area stays unverified for new construction", () => {
  const evaluation = evaluateBuyerCandidate({
    ...DEFAULT_BUYER_SEARCH.criteria,
    projectStrategy: "new_construction",
  }, {
    normalizedClass: "land",
    askingPrice: 400_000,
    lotSqft: 20_000,
    buildabilityVerified: true,
    siteAreaConsistency: "inconsistent",
    zoningEvidenceStatus: "permitted",
    zoningEvidenceSource: "Municipal code",
    zoningEvidenceAuthoritative: true,
  }, 2);
  assert.equal(evaluation.evaluations.find(item => item.requirement === "completeSiteProgram")?.status, "unknown");
  assert.match(
    evaluation.evaluations.find(item => item.requirement === "completeSiteProgram")?.detail || "",
    /inconsistent across multiple parcels/,
  );
});
test("industrial suitability retains source, confidence, and provider signal", () => {
  const zoning = normalizeIndustrialSuitability({
    normalizedClass: "commercial",
    zoning: "Light Industrial",
    source: "rentcast",
  });
  assert.deepEqual(
    { status: zoning.status, confidence: zoning.confidence, source: zoning.source, signal: zoning.signal },
    { status: "positive", confidence: "high", source: "rentcast", signal: "Light Industrial" },
  );
  const unknown = normalizeIndustrialSuitability({ normalizedClass: "multi-family", source: "realtor" });
  assert.equal(unknown.status, "unknown");
  assert.match(unknown.detail, /No provider zoning or land-use evidence/);
  const land = normalizeIndustrialSuitability({ normalizedClass: "land", source: "rentcast" });
  assert.equal(land.status, "unknown");
  assert.match(land.detail, /Vacant land may support redevelopment/);
  const compatibleCommercial = normalizeIndustrialSuitability({ normalizedClass: "commercial", source: "realtor" });
  assert.equal(compatibleCommercial.status, "positive");
  assert.equal(compatibleCommercial.confidence, "low");
  const negated = normalizeIndustrialSuitability({
    normalizedClass: "multi-family",
    zoning: "Non-industrial residential",
    source: "rentcast",
  });
  assert.equal(negated.status, "negative");
  assert.equal(negated.signal, "Non-industrial residential");
  for (const signal of ["No industrial use", "Industrial use not permitted", "Manufacturing prohibited"]) {
    const denied = normalizeIndustrialSuitability({
      normalizedClass: "multi-family",
      zoning: signal,
      source: "rentcast",
    });
    assert.equal(denied.status, "negative", signal);
    const deniedEvaluation = evaluateBuyerCandidate(
      { ...DEFAULT_BUYER_SEARCH.criteria, usePreference: "industrial-first", businessUseRequired: false },
      {
        normalizedClass: "multi-family",
        askingPrice: 500_000,
        buildingSqft: 4_000,
        siteCapacityVehicles: 30,
        zoning: signal,
        evidenceSource: "rentcast",
      },
      1,
    );
    assert.equal(
      deniedEvaluation.evaluations.find(item => item.requirement === "industrialSuitability")?.status,
      "fail",
      signal,
    );
  }
  const manufacturing = normalizeIndustrialSuitability({
    normalizedClass: "commercial",
    landUse: "Manufacturing",
    source: "realtor",
  });
  assert.equal(manufacturing.status, "positive");
  assert.equal(manufacturing.confidence, "high");
  const matchedLandUse = normalizeIndustrialSuitability({
    normalizedClass: "commercial",
    zoning: "Residential",
    landUse: "Commercial",
    source: "realtor",
  });
  assert.equal(matchedLandUse.signal, "Commercial");
  assert.match(matchedLandUse.detail, /Commercial/);
});
test("industrial-first evaluation demotes multifamily without industrial evidence", () => {
  const evaluation = evaluateBuyerCandidate(
    { ...DEFAULT_BUYER_SEARCH.criteria, usePreference: "industrial-first", businessUseRequired: false },
    {
      normalizedClass: "multi-family",
      askingPrice: 700_000,
      buildingSqft: 3_000,
      siteCapacityVehicles: 25,
    },
    2,
  );
  const industrial = evaluation.evaluations.find(item => item.requirement === "industrialSuitability");
  assert.equal(industrial?.status, "fail");
  assert.equal(evaluation.bucket, "near");
});
test("route is hard requirement and unknown is verification", () => {
  const c = { normalizedClass: "commercial", askingPrice: 1000000, buildingSqft: 3000, siteCapacityVehicles: 25 };
  const legacyCriteria = { ...DEFAULT_BUYER_SEARCH.criteria, businessUseRequired: false, multiUnitAllowed: true };
  assert.equal(evaluateBuyerCandidate(legacyCriteria, c, 8).bucket, "near");
  assert.equal(evaluateBuyerCandidate(legacyCriteria, c).bucket, "near");
});
test("straight-line prefilter is a hard Grade-F distance classification without road miles", () => {
  const evaluation = evaluateBuyerCandidate(
    { ...DEFAULT_BUYER_SEARCH.criteria, businessUseRequired: false },
    { normalizedClass: "commercial", askingPrice: 1_000_000, buildingSqft: 3_000, siteCapacityVehicles: 25 },
    undefined,
    { status: "straight_line_prefilter", lowerBoundMiles: 7.4 },
  );
  const distance = evaluation.evaluations.find(item => item.requirement === "drivingDistance");
  assert.equal(distance?.status, "fail");
  assert.equal((distance?.evidence as any)?.status, "straight_line_prefilter");
  assert.equal(evaluation.overall, "fail");
  assert.equal(evaluation.bucket, "near");
});
test("commercial multi-unit inventory is accepted despite legacy unit criteria", () => {
  const criteria = { ...CONVERSION_BUYER_CRITERIA, multiUnitAllowed: false, businessUseRequired: false };
  const base = { askingPrice: 700000, buildingSqft: 3000, siteCapacityVehicles: 25 };
  assert.equal(evaluateBuyerCandidate(criteria, { ...base, normalizedClass: "multi-family", unitCount: 4 }, 2).bucket, "near");
  assert.equal(evaluateBuyerCandidate(criteria, { ...base, normalizedClass: "commercial" }, 2).bucket, "strict");
  assert.equal(evaluateBuyerCandidate(criteria, { ...base, normalizedClass: "commercial", unitCount: 1 }, 2).bucket, "strict");
  const commercial = evaluateBuyerCandidate(criteria, { ...base, normalizedClass: "commercial", unitCount: 12 }, 2);
  assert.equal(commercial.evaluations.some(evaluation => evaluation.requirement === "multiUnitEligibility"), false);
  assert.equal(commercial.bucket, "strict");
});
test("RentCast normalizes commercial classes without investment gates", () => {
  for (const [rawPropertyType, normalizedClass] of [["Office", "commercial"], ["Warehouse", "industrial"], ["Mixed Use", "mixed-use"], ["Duplex", "multi-family"], ["Vacant Lot", "land"], ["Unknown", "unknown"]]) {
    const result = normalizeRentCastCommercial({ id: rawPropertyType, formattedAddress: "1 Main St", propertyType: rawPropertyType, price: 1 });
    assert.equal(result?.normalizedClass, normalizedClass);
  }
});
test("Realtor preserves absent values rather than fabricating defaults", () => {
  const result = normalizeRealtorCommercial({ property_id: "r1", location: { address: { line: "1 Main St", coordinate: { lat: 1, lon: 2 } } }, description: { type: "land" } });
  assert.equal(result?.normalizedClass, "land");
  assert.equal(result?.askingPrice, undefined);
  assert.equal(result?.buildingSqft, undefined);
});
test("verified vehicle counts derive fit consistently", () => {
  assert.equal(capacityEvidenceStatus(20, 20), "pass");
  assert.equal(capacityEvidenceStatus(19, 20), "fail");
  assert.throws(() => buyerEvidenceInputSchema.parse({
    searchId: "adf9b213-ea79-47ed-bdd6-e67792306fa2",
    field: "zoning",
    status: "fail",
    value: true,
  }));
});
test("screening-only capacity estimates never create a strict match", () => {
  const facts = {
    normalizedClass: "commercial",
    askingPrice: 1_000_000,
    buildingSqft: 3_000,
    siteCapacityVehicles: 25,
  };
  const legacyCriteria = { ...CONVERSION_BUYER_CRITERIA, businessUseRequired: false, multiUnitAllowed: true };
  assert.equal(evaluateBuyerCandidate(legacyCriteria, facts, 2).bucket, "strict");
  const estimated = evaluateBuyerCandidate(
    legacyCriteria,
    { ...facts, siteCapacityEstimate: true },
    2,
  );
  assert.equal(estimated.bucket, "verification");
  assert.equal(
    estimated.evaluations.find((evaluation) => evaluation.requirement === "siteCapacity")?.status,
    "unknown",
  );
});
test("one existing parking space can remain viable when a parking lot may be built", () => {
  const evaluation = evaluateBuyerCandidate(
    DEFAULT_BUYER_SEARCH.criteria,
    {
      normalizedClass: "commercial",
      askingPrice: 1_000_000,
      buildingSqft: 3_000,
      siteCapacityVehicles: 1,
      siteCapacityPotentialVehicles: 25,
    },
    2,
  );
  const capacity = evaluation.evaluations.find((item) => item.requirement === "siteCapacity");
  assert.equal(evaluation.bucket, "near");
  assert.equal(capacity?.status, "unknown");
  assert.match(capacity?.detail || "", /1 existing vehicle/);
  assert.match(capacity?.detail || "", /parking-lot development/);
});
test("verified ultimate site capacity below the requirement remains a known failure", () => {
  const evaluation = evaluateBuyerCandidate(
    DEFAULT_BUYER_SEARCH.criteria,
    {
      normalizedClass: "commercial",
      askingPrice: 1_000_000,
      buildingSqft: 3_000,
      siteCapacityVehicles: 1,
      siteCapacityVerified: true,
      siteCapacityPotentialVehicles: 25,
    },
    2,
  );
  assert.equal(
    evaluation.evaluations.find((item) => item.requirement === "siteCapacity")?.status,
    "fail",
  );
});
test("Realtor requests all allowed commercial classes", async (t) => {
  const originalFetch = globalThis.fetch;
  let requestBody: Record<string, unknown> | undefined;
  globalThis.fetch = async (_url, init) => {
    requestBody = JSON.parse(String(init?.body));
    return new Response(JSON.stringify({ data: { home_search: { results: [] } } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  await searchRealtorCommercial({ city: "Midland Park", state: "NJ", apiKey: "test" });
  assert.deepEqual(requestBody?.type, ["commercial", "industrial", "mixed_use", "land", "multi_family"]);
});
test("RentCast searches every property class across the radius", async (t) => {
  const originalFetch = globalThis.fetch;
  const requestUrls: string[] = [];
  globalThis.fetch = async (url) => {
    requestUrls.push(String(url));
    return new Response(JSON.stringify([]), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  await searchRentCastCommercial({ latitude: 40, longitude: -74, radiusMiles: 7, apiKey: "test" });
  assert.deepEqual(
    requestUrls.map((url) => new URL(url).searchParams.get("propertyType")),
    ["Commercial", "Land", "Multi-Family"],
  );
  for (const url of requestUrls) {
    const params = new URL(url).searchParams;
    assert.equal(params.get("radius"), "7");
    assert.equal(params.get("limit"), "500");
    assert.equal(params.get("offset"), "0");
  }
});
test("provider queries suppress residential inventory when fallbacks are disabled", async (t) => {
  const originalFetch = globalThis.fetch;
  const rentcastTypes: string[] = [];
  let realtorTypes: unknown;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("rentcast")) {
      rentcastTypes.push(new URL(String(url)).searchParams.get("propertyType") || "");
      return new Response(JSON.stringify([]), { status: 200 });
    }
    realtorTypes = JSON.parse(String(init?.body)).type;
    return new Response(JSON.stringify({ data: { home_search: { results: [] } } }), { status: 200 });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  await searchRentCastCommercial({
    latitude: 40,
    longitude: -74,
    radiusMiles: 7,
    apiKey: "test",
    includeResidentialFallbacks: false,
  });
  await searchRealtorCommercial({
    city: "Midland Park",
    state: "NJ",
    apiKey: "test",
    includeResidentialFallbacks: false,
  });
  assert.deepEqual(rentcastTypes, ["Commercial", "Land"]);
  assert.deepEqual(realtorTypes, ["commercial", "industrial", "mixed_use", "land"]);
});
test("municipality discovery retries transient provider failures", async (t) => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    if (calls === 1) return new Response("temporary", { status: 504 });
    return new Response(JSON.stringify({
      elements: [{ tags: { name: "Neighboring Borough", "is_in:state_code": "NJ" } }],
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const places = await findNearbyMunicipalities({ latitude: 41.1234, longitude: -73.9876 }, 3);
  assert.deepEqual(places, [{ city: "Neighboring Borough", state: "NJ" }]);
  assert.equal(calls, 2);
});
test("municipality discovery rejects partially state-tagged fallback coverage", async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes("tigerweb.geo.census.gov")) {
      return new Response(JSON.stringify({ features: [] }), { status: 200 });
    }
    return new Response(JSON.stringify({
      elements: [
        { tags: { name: "Tagged Borough", "is_in:state_code": "NJ" } },
        { tags: { name: "Unknown State Borough" } },
      ],
    }), { status: 200 });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  await assert.rejects(
    findNearbyMunicipalities({ latitude: 41.4321, longitude: -73.6789 }, 3),
    /complete, verifiable state coverage/,
  );
});
test("Realtor area search retries transient municipality failures", async (t) => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    if (calls === 1) return new Response("temporary", { status: 500 });
    return new Response(JSON.stringify({ data: { home_search: { results: [] } } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const area = await searchRealtorCommercialArea({
    cities: ["Retry Borough"],
    state: "NJ",
    apiKey: "test",
    concurrency: 1,
  });
  assert.equal(area.citiesSearched, 1);
  assert.equal(area.failedCities.length, 0);
  assert.equal(calls, 2);
});
test("Realtor area fan-out stops taking cities after terminal quota or auth failure", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  for (const [label, status, body] of [
    ["quota", 429, "quota exhausted"],
    ["auth", 403, "invalid API key authentication"],
  ] as const) {
    let calls = 0;
    globalThis.fetch = async () => {
      calls++;
      return new Response(body, {
        status,
        headers: { "Retry-After": "120" },
      });
    };
    const cities = Array.from({ length: 40 }, (_, index) => `${label}-${index}`);
    await assert.rejects(
      searchRealtorCommercialArea({
        cities,
        state: "NJ",
        apiKey: "test",
        concurrency: 3,
      }),
      (error: unknown) =>
        error instanceof Error &&
        error.message === body &&
        (error as RentCastCoverageError).metadata.retryAfter === "120",
    );
    assert.ok(calls <= 3, `${label} made ${calls} calls with concurrency 3`);
  }
});
test("straight-line prefilter excludes candidates that cannot meet road radius", () => {
  const miles = straightLineMiles(
    { latitude: 40.9954885, longitude: -74.1507129 },
    { latitude: 40.2, longitude: -74.8 },
  );
  assert.ok(miles > 7);
});
test("missing provider facts explicitly clear values from the prior refresh", () => {
  const current = {
    askingPrice: 900000,
    buildingSqft: 4000,
    parking: 25,
  };
  const normalized = normalizeRentCastCommercial({
    id: "refresh-clear",
    formattedAddress: "1 Main St",
    propertyType: "Commercial",
  });
  assert.ok(normalized);
  const refreshed = { ...current, ...commercialCandidateStorageValues(normalized) };
  assert.equal(refreshed.askingPrice, null);
  assert.equal(refreshed.buildingSqft, null);
  assert.equal(refreshed.parking, null);
});
test("transient OSRM errors are retried instead of cached", async (t) => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    if (calls === 1) return new Response("temporary", { status: 503 });
    return new Response(JSON.stringify({
      code: "Ok",
      routes: [{ distance: 1609.344, geometry: { coordinates: [[-74, 40], [-73.99, 40.01]] } }],
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const router = createOsrmRouter();
  const from = { latitude: 40.12345, longitude: -74.54321 };
  const to = { latitude: 40.13345, longitude: -74.53321 };
  assert.equal((await router(from, to)).status, "error");
  const recovered = await router(from, to);
  assert.equal(recovered.status, "ok");
  assert.equal(calls, 2);
});
test("a total inventory-provider outage fails the run boundary", () => {
  assert.doesNotThrow(() => assertInventoryProviderSucceeded(true, false));
  assert.throws(
    () => assertInventoryProviderSucceeded(false, false),
    (error: unknown) => (error as { statusCode?: number }).statusCode === 503,
  );
});
test("Realtor application errors are not treated as empty success", async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    errors: [{ message: "provider rejected query" }],
    data: { home_search: null },
  }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
  t.after(() => { globalThis.fetch = originalFetch; });
  await assert.rejects(
    searchRealtorCommercial({ city: "Envelope Error", state: "NJ", apiKey: "test" }),
    /application error/,
  );
});
test("Realtor pagination stops when a full page contains no new source IDs", async (t) => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  const page = Array.from({ length: 200 }, (_, index) => ({
    property_id: `repeat-${index}`,
    location: { address: { line: `${index} Main Street` } },
    description: { type: "commercial" },
  }));
  globalThis.fetch = async () => {
    calls++;
    return new Response(JSON.stringify({ data: { home_search: { results: page } } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const results = await searchRealtorCommercial({ city: "Repeat", state: "NJ", apiKey: "test" });
  assert.equal(results.length, 200);
  assert.equal(calls, 2);
});
test("criteria snapshots identify historical result classifications", () => {
  const evaluated = { ...DEFAULT_BUYER_SEARCH.criteria };
  assert.equal(criteriaSnapshotsMatch(DEFAULT_BUYER_SEARCH.criteria, evaluated), true);
  assert.equal(criteriaSnapshotsMatch(
    { ...DEFAULT_BUYER_SEARCH.criteria, maxAllInBudget: 800000 },
    evaluated,
  ), false);
  assert.equal(criteriaSnapshotsMatch(DEFAULT_BUYER_SEARCH.criteria, null), false);
});