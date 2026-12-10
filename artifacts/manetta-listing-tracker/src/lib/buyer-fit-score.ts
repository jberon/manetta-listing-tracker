import type { BuyerSearchCriteria } from "@shared/schema";
import type { BuyerSearchResultRow } from "@/hooks/use-buyer-searches";

export type BuyerFitGrade = "A" | "B" | "C" | "D" | "F";

export type BuyerFitScore = {
  score: number;
  grade: BuyerFitGrade;
  label: string;
  summary: string;
  excluded: boolean;
  exclusionReasons: string[];
  residentialReview: boolean;
  residentialWarning?: string;
  strengths: string[];
  concerns: string[];
  questions: string[];
};

const gradeForScore = (score: number): BuyerFitGrade => {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 60) return "D";
  return "F";
};

const GRADE_COPY: Record<BuyerFitGrade, { label: string; summary: string }> = {
  A: { label: "Excellent Fit", summary: "The known facts strongly support this property." },
  B: { label: "Strong Potential", summary: "This property looks workable with normal verification." },
  C: { label: "Worth Investigating", summary: "This property could work, but important questions remain." },
  D: { label: "Weak Fit", summary: "This property would require meaningful compromises or a creative plan." },
  F: { label: "Poor Fit", summary: "Known constraints make this property unlikely to work." },
};

const HARD_FAILURE_REQUIREMENTS = new Set([
  "allowedClass",
  "businessZoningCompatibility",
  "completeSiteProgram",
  "multiUnitEligibility",
  "existingBuildingMinimumSqft",
  "allInBudget",
  "siteCapacity",
  "drivingDistance",
  "verifiedZoning",
  "verifiedBuildability",
]);

export function evaluateBuyerFit(
  row: BuyerSearchResultRow,
  criteria: BuyerSearchCriteria,
): BuyerFitScore {
  const { candidate, result, evidence } = row;
  const strengths: string[] = [];
  const concerns: string[] = [];
  const questions: string[] = [];
  let score = 0;
  let scoreCap = 100;
  const zoningEvaluation = result.evaluations.find(evaluation => evaluation.requirement === "businessZoningCompatibility");
  const zoningEvidence = zoningEvaluation?.evidence as {
    compatibility?: "permitted" | "conditional" | "unknown" | "incompatible";
    designation?: string;
    source?: string;
    observedAt?: string;
    authoritative?: boolean;
    residentialDevelopmentWarning?: string;
  } | undefined;
  const hasStoredResidentialEvidence = evidence.some(item =>
    item.field === "residentialDevelopment" &&
    item.value &&
    typeof item.value === "object" &&
    (item.value as { kind?: unknown }).kind === "residential_development",
  );
  const residentialWarning = typeof zoningEvidence?.residentialDevelopmentWarning === "string"
    ? zoningEvidence.residentialDevelopmentWarning
    : hasStoredResidentialEvidence
      ? "Residential-development evidence requires residential-use review; it does not by itself establish a legal prohibition."
      : undefined;
  const residentialReview = Boolean(residentialWarning);
  if (criteria.businessUseRequired) {
    if (zoningEvidence?.compatibility === "permitted" && zoningEvidence.authoritative) {
      score += 20;
      strengths.push(`Verified zoning permits the intended contractor storage and parking use${zoningEvidence.designation ? ` (${zoningEvidence.designation})` : ""}.`);
    } else if (zoningEvidence?.compatibility === "incompatible" && zoningEvidence.authoritative === true) {
      concerns.push(zoningEvaluation?.detail || "Zoning is incompatible with the intended business use.");
      scoreCap = Math.min(scoreCap, 59);
    } else {
      questions.push(zoningEvaluation?.detail || "Confirm zoning for the specific contractor storage and parking use.");
      scoreCap = Math.min(scoreCap, 79);
    }
    const completeSiteEvaluation = result.evaluations.find(evaluation => evaluation.requirement === "completeSiteProgram");
    if (completeSiteEvaluation?.status === "fail") {
      scoreCap = Math.min(scoreCap, 69);
      concerns.push(completeSiteEvaluation.detail);
    } else if (!completeSiteEvaluation || completeSiteEvaluation.status === "unknown") {
      scoreCap = Math.min(scoreCap, 79);
      questions.push(completeSiteEvaluation?.detail || "Confirm parcel area and dimensions for the complete building-and-parking program.");
    }
  }
  const industrialEvaluation = result.evaluations.find(evaluation => evaluation.requirement === "industrialSuitability");
  const industrialEvidence = industrialEvaluation?.evidence as {
    status?: string;
    confidence?: string;
    detail?: string;
  } | undefined;
  if (criteria.usePreference === "industrial-first" && !criteria.businessUseRequired) {
    if (industrialEvidence?.status === "positive") {
      const industrialPoints = industrialEvidence.confidence === "high" ? 20 : industrialEvidence.confidence === "medium" ? 17 : 12;
      score += industrialPoints;
      strengths.push(industrialEvidence.detail || "Provider evidence supports industrial suitability.");
    } else {
      score += 2;
      if (industrialEvidence?.status === "negative") {
        concerns.push(industrialEvidence.detail || "Provider evidence does not support industrial suitability.");
      } else {
        questions.push(industrialEvidence?.detail || "No provider zoning or land-use evidence establishes industrial suitability.");
      }
      scoreCap = Math.min(scoreCap, 79);
      if (candidate.normalizedClass === "multi-family") {
        concerns.push("Multifamily use lacks positive industrial evidence, so it cannot receive a top grade.");
      }
    }
  }

  const miles = result.drivingMiles;
  const drivingDistanceEvaluation = result.evaluations.find(evaluation => evaluation.requirement === "drivingDistance");
  const straightLinePrefilter = drivingDistanceEvaluation?.evidence &&
    typeof drivingDistanceEvaluation.evidence === "object" &&
    (drivingDistanceEvaluation.evidence as { status?: unknown }).status === "straight_line_prefilter"
    ? drivingDistanceEvaluation.evidence as { lowerBoundMiles?: number }
    : undefined;
  if (straightLinePrefilter) {
    concerns.push(drivingDistanceEvaluation?.detail ||
      "A straight-line lower bound already exceeds the road-distance target; no road route was requested.");
    questions.push("This candidate is retained for history, but it is outside the current distance target.");
  } else if (miles == null) {
    score += 12;
    questions.push("Confirm the routed driving distance.");
  } else if (miles <= criteria.maxDrivingMiles) {
    score += 25 - (miles / Math.max(criteria.maxDrivingMiles, 0.1)) * 5;
    strengths.push(`${miles.toFixed(1)} routed miles from the client.`);
  } else {
    const excess = miles - criteria.maxDrivingMiles;
    score += Math.max(0, 18 - excess * 8);
    scoreCap = Math.min(scoreCap, 74);
    concerns.push(`${miles.toFixed(1)} routed miles exceeds the ${criteria.maxDrivingMiles}-mile target.`);
  }

  const isLand = candidate.normalizedClass === "land";
  const isNewConstruction = criteria.projectStrategy === "new_construction";
  const constructionAllowance = criteria.newConstructionAllowance ?? criteria.constructionAllowance;
  const purchaseLimit = isLand || isNewConstruction
    ? Math.max(0, criteria.maxAllInBudget - constructionAllowance)
    : criteria.maxAllInBudget;
  // Parse uses null/zero for undisclosed prices in some envelope versions.
  // Treat both as unknown even if a legacy row predates normalization.
  const price = typeof candidate.askingPrice === "number" && candidate.askingPrice > 0
    ? candidate.askingPrice
    : undefined;
  const budgetEvaluation = result.evaluations.find(evaluation => evaluation.requirement === "allInBudget");
  const budgetUnknownForNewConstruction = isNewConstruction && budgetEvaluation?.status !== "pass";
  if (budgetUnknownForNewConstruction) {
    score += 12;
    scoreCap = Math.min(scoreCap, 79);
    questions.push(budgetEvaluation?.detail ||
      "Confirm the complete new-construction budget, including sitework, demolition, soft costs, and contingency.");
  } else if (price == null) {
    score += 12;
    // A missing or undisclosed asking price is a verification item, never
    // evidence of affordability or a top recommendation.
    scoreCap = Math.min(scoreCap, 79);
    questions.push("Confirm the asking price and total project cost.");
  } else if (price <= purchaseLimit) {
    score += 25 - (price / Math.max(purchaseLimit, 1)) * 5;
    const headroom = purchaseLimit - price;
    strengths.push(
      headroom > 0
        ? `$${Math.round(headroom / 1_000).toLocaleString()}k below the purchase limit.`
        : "At the purchase limit.",
    );
  } else {
    const overage = price - purchaseLimit;
    score += Math.max(0, 18 - (overage / Math.max(purchaseLimit, 1)) * 40);
    scoreCap = Math.min(scoreCap, 69);
    concerns.push(`Asking price is $${Math.round(overage / 1_000).toLocaleString()}k above the purchase limit.`);
  }

  const knownClass = candidate.normalizedClass && candidate.normalizedClass !== "unknown"
    ? candidate.normalizedClass
    : undefined;
  const classAllowed = knownClass
    ? criteria.allowedClasses.includes(knownClass as BuyerSearchCriteria["allowedClasses"][number])
    : undefined;
  if (classAllowed === true) {
    score += criteria.usePreference === "industrial-first"
      ? candidate.normalizedClass === "industrial" ? 10
        : candidate.normalizedClass === "land" ? 8
          : candidate.normalizedClass === "commercial" || candidate.normalizedClass === "mixed-use" ? 6 : 1
      : 5;
    strengths.push(`${candidate.normalizedClass} properties are within the search.`);
  } else if (classAllowed === false) {
    score += 1;
    concerns.push(`${candidate.normalizedClass} is outside the selected property types.`);
  } else {
    score += 3;
    questions.push("Confirm the property type.");
  }

  const buildingSqft = candidate.buildingSqft;
  const buildabilityEvaluation = result.evaluations.find(evaluation => evaluation.requirement === "verifiedBuildability");
  if (isNewConstruction) {
    if (buildabilityEvaluation?.status === "pass") {
      score += 10;
      strengths.push("Buildability is verified for the planned redevelopment.");
    } else if (buildabilityEvaluation?.status === "fail") {
      concerns.push(buildabilityEvaluation.detail);
      scoreCap = Math.min(scoreCap, 59);
    } else {
      scoreCap = Math.min(scoreCap, 79);
      questions.push(buildabilityEvaluation?.detail || "Verify buildability for the planned redevelopment.");
    }
    score += 7;
    questions.push("Confirm the site plan, setbacks, coverage, access, utilities, flood/wetland constraints, and permits.");
  } else if (isLand) {
    score += 7;
    questions.push("Confirm zoning and buildability for the planned improvements.");
  } else if (buildingSqft != null && buildingSqft >= criteria.existingBuildingMinSqft) {
    score += 10;
    strengths.push(`${buildingSqft.toLocaleString()} sqft meets the existing-building target.`);
  } else if (candidate.lotSqft != null) {
    score += 7;
    questions.push(
      buildingSqft == null
        ? "Confirm whether the existing building can be used or replaced."
        : `The ${buildingSqft.toLocaleString()} sqft building is undersized; assess expansion or replacement.`,
    );
  } else {
    score += 5;
    questions.push("Confirm building size and whether expansion or replacement is practical.");
  }

  const capacityEvaluation = result.evaluations.find(evaluation => evaluation.requirement === "siteCapacity");
  const capacityEvidence = capacityEvaluation?.evidence;
  const evidenceCapacity = typeof capacityEvidence === "number"
    ? capacityEvidence
    : capacityEvidence && typeof capacityEvidence === "object"
      ? (() => {
          const evidence = capacityEvidence as {
            existingVehicles?: unknown;
            potentialVehicles?: unknown;
            verified?: unknown;
          };
          if (typeof evidence.existingVehicles === "number" &&
              evidence.existingVehicles >= criteria.siteCapacityMinVehicles) {
            return evidence.existingVehicles;
          }
          return typeof evidence.potentialVehicles === "number"
            ? evidence.potentialVehicles
            : typeof evidence.existingVehicles === "number"
              ? evidence.existingVehicles
              : undefined;
        })()
      : undefined;
  const capacityVerifiedInadequate = capacityEvidence && typeof capacityEvidence === "object" &&
    (capacityEvidence as { verified?: unknown }).verified === true &&
    typeof (capacityEvidence as { existingVehicles?: unknown }).existingVehicles === "number" &&
    ((capacityEvidence as { existingVehicles: number }).existingVehicles < criteria.siteCapacityMinVehicles);

  if (capacityVerifiedInadequate) {
    score += 2;
    scoreCap = Math.min(scoreCap, 59);
    concerns.push("Verified site capacity is below the client's vehicle target.");
  } else if (candidate.lotSqft != null) {
    const buildingProgram = criteria.plannedBuildingSqft || criteria.existingBuildingMinSqft;
    const parkingProgram = criteria.parkingProgramSqft || criteria.siteCapacityMinVehicles * 350;
    const reservePercent = criteria.siteConstraintReservePercent ?? 35;
    const requiredLotSqft = Math.ceil((buildingProgram + parkingProgram) / (1 - reservePercent / 100));
    const redevelopmentCapacity = Math.max(0, Math.floor((candidate.lotSqft * (1 - reservePercent / 100) - buildingProgram) / 350));
    const potentialCapacity = Math.max(redevelopmentCapacity, evidenceCapacity ?? 0);
    const capacityRatio = potentialCapacity / Math.max(criteria.siteCapacityMinVehicles, 1);
    score += capacityRatio >= 1
      ? Math.min(35, 30 + (capacityRatio - 1) * 3)
      : Math.max(3, capacityRatio * 30);

    const completeSiteEvaluation = result.evaluations.find(evaluation => evaluation.requirement === "completeSiteProgram");
    const completeProgramFits = !(criteria.businessUseRequired || isNewConstruction) ||
      completeSiteEvaluation?.status === "pass";
    if (capacityRatio >= 1 && completeProgramFits) {
      strengths.push(
        `${candidate.lotSqft.toLocaleString()} sqft lot meets the roughly ${requiredLotSqft.toLocaleString()} sqft complete-program screening target.`,
      );
      questions.push("Confirm with a site plan; this area screen is not engineering or municipal approval.");
    } else if (completeSiteEvaluation?.status === "unknown" && (criteria.businessUseRequired || isNewConstruction)) {
      scoreCap = Math.min(scoreCap, 79);
      questions.push(completeSiteEvaluation.detail);
    } else {
      scoreCap = Math.min(scoreCap, 69);
      concerns.push(
        `${candidate.lotSqft.toLocaleString()} sqft lot is below the roughly ${requiredLotSqft.toLocaleString()} sqft complete-program screening target.`,
      );
      questions.push("Test a site plan or alternative parking design before ruling it out.");
    }
  } else if (evidenceCapacity != null && evidenceCapacity >= criteria.siteCapacityMinVehicles) {
    score += 28;
    strengths.push(`Available information suggests capacity for about ${evidenceCapacity} vehicles.`);
    questions.push("Confirm the parking count and approvals.");
  } else {
    score += 20;
    questions.push("Lot size is unavailable; confirm whether the site can support the building and vehicle target.");
  }

  const hardFailures = result.evaluations
    .filter(evaluation => evaluation.status === "fail" && HARD_FAILURE_REQUIREMENTS.has(evaluation.requirement))
    .map(evaluation => evaluation.detail);
  if (criteria.businessUseRequired &&
    zoningEvidence?.compatibility === "incompatible" &&
    zoningEvidence.authoritative === true) {
    hardFailures.push(zoningEvaluation?.detail || "Zoning is incompatible with the intended business use.");
  }
  if (miles != null && miles > criteria.maxDrivingMiles) {
    hardFailures.push(`${miles.toFixed(1)} routed miles exceeds the ${criteria.maxDrivingMiles}-mile target.`);
  }
  const exclusionReasons = Array.from(new Set(hardFailures.filter(Boolean)));
  const excluded = exclusionReasons.length > 0;
  score = excluded ? 0 : Math.max(0, Math.min(scoreCap, Math.round(score)));
  const grade = excluded ? "F" : gradeForScore(score);
  const copy = excluded
    ? { label: "Excluded", summary: "A known hard constraint puts this property outside the current search criteria." }
    : residentialReview && grade === "C"
      ? { label: "Requires residential-use review", summary: "Residential-development evidence requires review before treating this as an ordinary fit." }
    : GRADE_COPY[grade];
  return {
    score,
    grade,
    label: copy.label,
    summary: copy.summary,
    excluded,
    exclusionReasons,
    residentialReview,
    residentialWarning,
    strengths,
    concerns,
    questions,
  };
}

export function compareBuyerFit(
  left: BuyerSearchResultRow,
  right: BuyerSearchResultRow,
  criteria: BuyerSearchCriteria,
): number {
  const scoreDifference = evaluateBuyerFit(right, criteria).score - evaluateBuyerFit(left, criteria).score;
  return scoreDifference ||
    (left.result.drivingMiles ?? Number.POSITIVE_INFINITY) -
      (right.result.drivingMiles ?? Number.POSITIVE_INFINITY) ||
    left.candidate.id.localeCompare(right.candidate.id);
}