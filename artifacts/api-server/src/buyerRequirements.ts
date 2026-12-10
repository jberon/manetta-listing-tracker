import {
  buyerSearchCriteriaSchema,
  type BuyerSearchCriteria,
  type BuyerCandidate,
  EVIDENCE_STATUSES,
} from "@workspace/db";
import { z } from "zod/v4";

export type RequirementStatus = typeof EVIDENCE_STATUSES[number];
export type RequirementEvaluation = {
  requirement: string;
  status: RequirementStatus;
  detail: string;
  evidence?: unknown;
};
export type BuyerEvaluation = {
  overall: RequirementStatus;
  bucket: "strict" | "near" | "verification";
  evaluations: RequirementEvaluation[];
};
export type BuyerDistanceContext = {
  status: "straight_line_prefilter";
  lowerBoundMiles: number;
};

export const candidateFactsSchema = z.object({
  normalizedClass: z.string().optional(),
  askingPrice: z.number().nonnegative().optional(),
  transactionType: z.enum(["sale", "lease"]).optional(),
  buildingSqft: z.number().nonnegative().optional(),
  zoningVerified: z.boolean().optional(),
  buildabilityVerified: z.boolean().optional(),
  siteCapacityVehicles: z.number().nonnegative().optional(),
  siteCapacityEstimate: z.boolean().optional(),
  siteCapacityVerified: z.boolean().optional(),
  siteCapacityPotentialVehicles: z.number().nonnegative().optional(),
  siteAreaConsistency: z.enum(["consistent", "inconsistent", "unknown"]).optional(),
  constructionCostVerified: z.boolean().optional(),
  unitCount: z.number().int().nonnegative().optional(),
  zoning: z.string().optional(),
  landUse: z.string().optional(),
  evidenceSource: z.string().optional(),
  zoningEvidenceStatus: z.enum(["permitted", "conditional", "unknown", "incompatible"]).optional(),
  zoningEvidenceSource: z.string().optional(),
  zoningEvidenceDate: z.string().optional(),
  zoningEvidenceAuthoritative: z.boolean().optional(),
  zoningEvidenceUrl: z.string().url().optional(),
  zoningEvidenceConfidence: z.enum(["high", "low"]).optional(),
  zoningEvidenceAmbiguous: z.boolean().optional(),
  zoningEvidenceDefinition: z.string().optional(),
  zoningEvidenceMunicipality: z.string().optional(),
  residentialDevelopmentEvidence: z.unknown().optional(),
});
export type CandidateFacts = z.infer<typeof candidateFactsSchema>;
export type ZoningCompatibility = "permitted" | "conditional" | "unknown" | "incompatible";
export type ZoningSourceType = "municipal" | "parcel" | "attorney" | "listing" | "broker" | "other";
export const residentialDevelopmentEvidenceSchema = z.object({
  kind: z.literal("residential_development"),
  claim: z.enum(["approved", "proposed", "marketed", "existing", "unknown"]),
  authority: z.enum(["official_approval", "official_record", "listing", "broker", "user_observation", "other"]),
  authoritative: z.boolean(),
  sourceTitle: z.string().max(200).optional(),
  sourceUrl: z.string().url().optional(),
  observedAt: z.string().optional(),
  approvedUnits: z.number().int().nonnegative().optional(),
  detail: z.string().max(1000).optional(),
});
export type ResidentialDevelopmentEvidence = z.infer<typeof residentialDevelopmentEvidenceSchema>;

export function isAdministrativeWardLabel(value?: string | null): boolean {
  return Boolean(value && /^\s*(?:\d+(?:st|nd|rd|th)\s+ward|ward\s+\d+)\s*$/i.test(value));
}

export function parseResidentialDevelopmentEvidenceRecord(record?: { status?: string; value?: unknown }): ResidentialDevelopmentEvidence | undefined {
  if (!record?.value || typeof record.value !== "object") return undefined;
  const parsed = residentialDevelopmentEvidenceSchema.safeParse(record.value);
  if (!parsed.success) return undefined;
  const authoritySupportsAuthority = parsed.data.authority === "official_approval" || parsed.data.authority === "official_record";
  return {
    ...parsed.data,
    authoritative: parsed.data.authoritative && authoritySupportsAuthority,
  };
}

export function resolveResidentialDevelopmentEvidence<T extends { status?: string; value?: unknown }>(
  records: T[],
): { record: T; evidence: ResidentialDevelopmentEvidence } | undefined {
  const parsed = records.flatMap(record => {
    const evidence = parseResidentialDevelopmentEvidenceRecord(record);
    return evidence ? [{ record, evidence }] : [];
  });
  return parsed.find(item => item.evidence.authoritative) || parsed[0];
}

function residentialDevelopmentWarning(
  evidence: ResidentialDevelopmentEvidence | undefined,
  normalizedClass?: string,
): string | undefined {
  if (evidence) {
    const label = evidence.claim === "approved"
      ? "an approved residential development"
      : evidence.claim === "proposed"
        ? "a proposed residential development"
        : evidence.claim === "marketed"
          ? "residential development marketing"
          : evidence.claim === "existing"
            ? "an existing residential use"
            : "a residential-development claim";
    const source = evidence.authoritative ? "An official record" : "A listing or research source";
    return `${source} indicates ${label}; this is a conflict to investigate for the contractor program, not proof of a legal prohibition or permission.`;
  }
  if (normalizedClass === "multi-family") {
    return "The listing is classified as multifamily, which is a residential-development conflict to investigate; marketing classification does not establish a legal prohibition or contractor permission.";
  }
  return undefined;
}

function providerUseConflictWarning(
  knownResidential: boolean,
  prohibitedBusinessUse: boolean,
  useText: string,
): string | undefined {
  if (knownResidential) {
    return `Provider or listing text indicates residential use${useText ? ` (“${useText}”)` : ""}; this is a conflict to investigate, not authoritative proof of a legal prohibition.`;
  }
  if (prohibitedBusinessUse) {
    return `Provider or listing text mentions a contractor-use restriction${useText ? ` (“${useText}”)` : ""}; confirm the authoritative ordinance or municipal determination before treating it as prohibited.`;
  }
  return undefined;
}

export type ParsedZoningEvidence = {
  compatibility: ZoningCompatibility;
  sourceType: ZoningSourceType;
  authoritative: boolean;
  automaticOfficialDistrict: boolean;
  administrativeLabel: boolean;
};
const AUTHORITATIVE_ZONING_SOURCES = new Set<ZoningSourceType>(["municipal", "parcel", "attorney"]);

export function parseZoningEvidenceRecord(record?: { status?: string; value?: unknown }): ParsedZoningEvidence | undefined {
  if (!record) return undefined;
  if (record.value && typeof record.value === "object" && "compatibility" in record.value) {
    const compatibility = (record.value as { compatibility?: unknown }).compatibility;
    const sourceType = (record.value as { sourceType?: unknown }).sourceType;
    const designation = (record.value as { designation?: unknown }).designation;
    const administrativeLabel = isAdministrativeWardLabel(typeof designation === "string" ? designation : undefined);
    if (!["permitted", "conditional", "unknown", "incompatible"].includes(String(compatibility))) return undefined;
    const normalizedCompatibility: ZoningCompatibility = administrativeLabel ? "unknown" : compatibility as ZoningCompatibility;
    const expectedStatus = normalizedCompatibility === "permitted" ? "pass" : normalizedCompatibility === "incompatible" ? "fail" : "unknown";
    // Older automatic records may have persisted pass/fail against an administrative
    // ward label. Retain the evidence, but normalize its legal compatibility to unknown.
    if (record.status !== expectedStatus && !administrativeLabel) return undefined;
    const normalizedSourceType = ["municipal", "parcel", "attorney", "listing", "broker", "other"].includes(String(sourceType))
      ? sourceType as ZoningSourceType
      : "other";
    return {
      compatibility: normalizedCompatibility,
      sourceType: normalizedSourceType,
      automaticOfficialDistrict: (record.value as { kind?: unknown }).kind === "automatic_official_district",
      // A map district is an official location signal, not an intended-use
      // determination. Keep it visible, but require a separate ordinance,
      // municipal, parcel, or legal finding before treating compatibility as
      // authoritative.
      authoritative: AUTHORITATIVE_ZONING_SOURCES.has(normalizedSourceType) &&
        (record.value as { kind?: unknown }).kind !== "automatic_official_district",
      administrativeLabel,
    };
  }
  if (record.status === "pass") return { compatibility: "permitted", sourceType: "other", authoritative: false, automaticOfficialDistrict: false, administrativeLabel: false };
  if (record.status === "fail") return { compatibility: "incompatible", sourceType: "other", authoritative: false, automaticOfficialDistrict: false, administrativeLabel: false };
  if (record.status === "unknown") return { compatibility: "unknown", sourceType: "other", authoritative: false, automaticOfficialDistrict: false, administrativeLabel: false };
  return undefined;
}

/** Records must be newest first. Explicit authoritative use findings outrank automatic district classification. */
export function resolveZoningEvidence<T extends { status?: string; value?: unknown }>(records: T[]): { record: T; parsed: ParsedZoningEvidence } | undefined {
  const parsed = records.flatMap(record => {
    const value = parseZoningEvidenceRecord(record);
    return value ? [{ record, parsed: value }] : [];
  });
  const authoritativeUseFindings = parsed.filter(item => item.parsed.authoritative && !item.parsed.automaticOfficialDistrict);
  const authoritativeCompatibility = new Set(
    authoritativeUseFindings
      .map(item => item.parsed.compatibility)
      .filter(compatibility => compatibility !== "unknown"),
  );
  if (authoritativeCompatibility.size > 1) {
    const latest = authoritativeUseFindings[0];
    return latest
      ? {
          record: latest.record,
          parsed: { ...latest.parsed, compatibility: "unknown" },
        }
      : undefined;
  }
  return parsed.find(item => item.parsed.authoritative && !item.parsed.automaticOfficialDistrict) ||
    parsed.find(item => item.parsed.authoritative && item.parsed.compatibility === "incompatible") ||
    parsed.find(item => item.parsed.authoritative) ||
    parsed[0];
}
export const BUYER_EVIDENCE_FIELDS = [
  "zoning",
  "buildability",
  "siteCapacityVehicles",
  "residentialDevelopment",
] as const;
export const buyerEvidenceInputSchema = z.object({
  searchId: z.string().uuid(),
  field: z.enum(BUYER_EVIDENCE_FIELDS),
  status: z.enum(["pass", "fail", "unknown"]),
  value: z.unknown().optional(),
  source: z.string().max(200).optional(),
  note: z.string().max(1000).optional(),
  zoningCompatibility: z.enum(["permitted", "conditional", "unknown", "incompatible"]).optional(),
  zoningSourceType: z.enum(["municipal", "parcel", "attorney", "listing", "broker", "other"]).optional(),
}).superRefine((input, context) => {
  if (input.field === "zoning" && input.zoningCompatibility) {
    const expectedStatus = input.zoningCompatibility === "permitted"
      ? "pass"
      : input.zoningCompatibility === "incompatible"
        ? "fail"
        : "unknown";
    if (input.status !== expectedStatus) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["status"], message: "Zoning status must agree with intended-use compatibility" });
    }
  }
  if (
    input.field === "zoning" &&
    !input.zoningCompatibility &&
    input.status === "unknown" &&
    input.value !== undefined
  ) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["value"], message: "Unknown zoning evidence cannot include a compatibility value" });
  }
  if (
    input.field === "siteCapacityVehicles" &&
    input.status !== "unknown" &&
    (typeof input.value !== "number" || !Number.isFinite(input.value) || input.value < 0)
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["value"],
      message: "Vehicle capacity evidence requires a non-negative numeric value",
    });
  }
  if (
    (input.field === "zoning" || input.field === "buildability") &&
    !input.zoningCompatibility &&
    input.status !== "unknown" &&
    (typeof input.value !== "boolean" || input.value !== (input.status === "pass"))
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["value"],
      message: "Zoning and buildability evidence must agree with its pass/fail status",
    });
  }
  if (input.field === "residentialDevelopment" && input.value !== undefined &&
    !residentialDevelopmentEvidenceSchema.safeParse(input.value).success) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["value"],
      message: "Residential-development evidence must identify the claim and its source authority",
    });
  }
});
export const buyerChecklistInputSchema = z.object({
  item: z.string().min(1).max(100),
  status: z.enum(["open", "in_progress", "verified", "blocked", "not_applicable"]),
  note: z.string().max(1000).optional(),
  expectedVersion: z.number().int().positive(),
});
export function capacityEvidenceStatus(value: number, minimum: number): "pass" | "fail" {
  return value >= minimum ? "pass" : "fail";
}
export function criteriaSnapshotsMatch(current: unknown, evaluated: unknown): boolean {
  if (!evaluated) return false;
  try {
    return JSON.stringify(buyerSearchCriteriaSchema.parse(current)) ===
      JSON.stringify(buyerSearchCriteriaSchema.parse(evaluated));
  } catch {
    return false;
  }
}
/** Screening-only estimate; usable site area is not the same as marked parking or approval. */
export function deriveCapacityEstimate(
  lotSqft?: number,
  buildingSqft?: number,
): { vehicles: number; estimate: true; assumption: string } | undefined {
  if (lotSqft === undefined || lotSqft <= 0) return undefined;
  const conservativeBuildingFootprint = Math.max(0, buildingSqft || 0);
  const usableSiteSqft = Math.max(0, lotSqft - conservativeBuildingFootprint);
  return {
    vehicles: Math.floor(usableSiteSqft / 350),
    estimate: true,
    assumption: "Lot area less reported building area, divided by 350 sqft per vehicle for circulation; screening estimate only",
  };
}

export function deriveSiteProgramScreen(input: {
  lotSqft?: number;
  plannedBuildingSqft: number;
  parkingProgramSqft: number;
  reservePercent: number;
}) {
  const baseProgramSqft = input.plannedBuildingSqft + input.parkingProgramSqft;
  const requiredLotSqft = Math.ceil(baseProgramSqft / (1 - input.reservePercent / 100));
  if (!input.lotSqft) return { status: "unknown" as const, requiredLotSqft, detail: `Lot area is unavailable; screening needs about ${requiredLotSqft.toLocaleString()} sqft for the complete site program.` };
  const status = input.lotSqft >= requiredLotSqft ? "pass" as const : "fail" as const;
  return {
    status,
    requiredLotSqft,
    detail: `${input.lotSqft.toLocaleString()} sqft parcel ${status === "pass" ? "plausibly supports" : "is smaller than"} the screening target of about ${requiredLotSqft.toLocaleString()} sqft for a one-story ${input.plannedBuildingSqft.toLocaleString()} sqft building, ${input.parkingProgramSqft.toLocaleString()} sqft of parking/circulation, and ${input.reservePercent}% for access, setbacks, landscaping, drainage, and shape uncertainty; screening only, not engineering approval.`,
  };
}

export type IndustrialSuitabilityEvidence = {
  status: "positive" | "negative" | "unknown";
  confidence: "high" | "medium" | "low";
  source: string;
  signal: string;
  detail: string;
};

export function normalizeIndustrialSuitability(input: {
  normalizedClass?: string;
  zoning?: string;
  landUse?: string;
  source?: string;
}): IndustrialSuitabilityEvidence {
  const source = input.source || "listing provider";
  const zoning = input.zoning?.trim();
  const landUse = input.landUse?.trim();
  const industrialPattern = /\b(?:industrial|warehouse|manufactur\w*|distribution|flex|business park|light[- ]industrial|heavy[- ]industrial)\b/i;
  const denialPattern = /\b(?:no|not|non|without|prohibit\w*|forbid\w*|disallow\w*|exclude\w*|restrict\w*)\b/i;
  const incompatiblePattern = /\b(?:residential[- ]only|industrial\s+use\s+unavailable)\b/i;
  const compatiblePattern = /\b(?:commercial|mixed[- ]use|employment|business)\b/i;
  const incompatibleSignal = [zoning, landUse].find(value =>
    value && (
      incompatiblePattern.test(value) ||
      (industrialPattern.test(value) && denialPattern.test(value))
    )
  );
  if (incompatibleSignal) {
    return {
      status: "negative",
      confidence: "high",
      source,
      signal: incompatibleSignal,
      detail: `Provider-reported use “${incompatibleSignal}” does not support industrial suitability.`,
    };
  }
  const industrialZoning = zoning && industrialPattern.test(zoning);
  const industrialLandUse = landUse && industrialPattern.test(landUse);
  if (industrialZoning) {
    return { status: "positive", confidence: "high", source, signal: zoning, detail: `Provider-reported zoning “${zoning}” supports industrial use.` };
  }
  if (industrialLandUse) {
    return { status: "positive", confidence: "high", source, signal: landUse, detail: `Provider-reported land use “${landUse}” supports industrial use.` };
  }
  if (input.normalizedClass === "industrial") {
    return { status: "positive", confidence: "medium", source, signal: "industrial property class", detail: "The provider classifies this listing as industrial; zoning still requires verification." };
  }
  const compatibleZoning = zoning && compatiblePattern.test(zoning);
  const compatibleLandUse = landUse && compatiblePattern.test(landUse);
  if (compatibleZoning || compatibleLandUse) {
    const signal = compatibleZoning ? zoning! : landUse!;
    return { status: "positive", confidence: "low", source, signal, detail: `Provider-reported use “${signal}” may be compatible; industrial permission requires verification.` };
  }
  if (input.normalizedClass === "commercial" || input.normalizedClass === "mixed-use") {
    return {
      status: "positive",
      confidence: "low",
      source,
      signal: `${input.normalizedClass} property class`,
      detail: `The provider classifies this as ${input.normalizedClass}, which may be compatible with industrial redevelopment; zoning still requires verification.`,
    };
  }
  return {
    status: "unknown",
    confidence: "low",
    source,
    signal: zoning || landUse || input.normalizedClass || "no provider use evidence",
    detail: input.normalizedClass === "land"
      ? "Vacant land may support redevelopment, but no provider zoning or land-use evidence establishes industrial suitability."
      : zoning || landUse
      ? "Provider use text does not establish industrial suitability."
      : "No provider zoning or land-use evidence establishes industrial suitability.",
  };
}

/** Pure evaluator. Missing facts are unknown; listing prose never proves zoning/buildability. */
export function evaluateBuyerCandidate(
  criteriaInput: BuyerSearchCriteria,
  candidate: Partial<Pick<BuyerCandidate, "normalizedClass" | "askingPrice" | "buildingSqft" | "lotSqft">> & Partial<CandidateFacts>,
  drivingMiles?: number,
  distanceContext?: BuyerDistanceContext,
): BuyerEvaluation {
  const criteria = buyerSearchCriteriaSchema.parse(criteriaInput);
  const facts = candidateFactsSchema.parse(candidate);
  const evaluations: RequirementEvaluation[] = [];
  const check = (requirement: string, value: boolean | undefined, detail: string, evidence?: unknown) => {
    evaluations.push({ requirement, status: value === true ? "pass" : value === false ? "fail" : "unknown", detail, evidence });
  };

  const knownClass = facts.normalizedClass && facts.normalizedClass !== "unknown"
    ? facts.normalizedClass
    : undefined;
  check("allowedClass", knownClass
    ? criteria.allowedClasses.includes(knownClass as typeof criteria.allowedClasses[number])
    : undefined, knownClass
      ? `Class ${knownClass}`
      : "Property class unavailable; verify commercial use", facts.normalizedClass);
  const industrialEvidence = normalizeIndustrialSuitability({
    normalizedClass: facts.normalizedClass,
    zoning: facts.zoning,
    landUse: facts.landUse,
    source: facts.evidenceSource,
  });
  if (criteria.businessUseRequired) {
    const useText = [facts.zoning, facts.landUse].filter(Boolean).join(" · ");
    const knownResidential = /^(?:residential|residential-only|residential district|residential zoning)$/i.test((facts.zoning || "").trim()) ||
      /^(?:residential|residential-only|residential district|residential zoning)$/i.test((facts.landUse || "").trim()) ||
      /\bresidential (?:district|zone|zoning)\b/i.test(useText) ||
      /^\s*R(?:-\d|\d|A\b|-[A-Z])/i.test(facts.zoning || "") ||
      (Boolean(facts.zoning) && !isAdministrativeWardLabel(facts.zoning) &&
        /^\s*(?:residential|single[- ]family|one[- ]family|two[- ]family)\b/i.test(facts.zoning || ""));
    const businessUse = String.raw`(?:contractor|warehouse(?:\s+use)?|equipment storage|outdoor storage|fleet parking|commercial vehicles?)`;
    const prohibitedBusinessUse = [facts.zoning, facts.landUse].filter(Boolean).some(field =>
      field!.split(/[;.\n•·]+/).map(value => value.trim()).filter(Boolean).some(clause => {
        if (/\b(?:not prohibited|no restrictions?\s+(?:on|for))\b/i.test(clause)) return false;
        return new RegExp(String.raw`\b${businessUse}\b.{0,35}\b(?:prohibit\w*|not permitted|forbid\w*|disallow\w*|exclude\w*)\b`, "i").test(clause) ||
          new RegExp(String.raw`\b(?:no|prohibit\w*|not permitted|forbid\w*|disallow\w*|exclude\w*)\b.{0,35}\b${businessUse}\b`, "i").test(clause);
      })
    );
    const hasIdentifiedEvidenceSource = Boolean(facts.zoningEvidenceSource?.trim());
    const hasAuthoritativeEvidence = hasIdentifiedEvidenceSource && facts.zoningEvidenceAuthoritative === true;
    const administrativeLabel = isAdministrativeWardLabel(facts.zoning);
    const authoritativeCompatibility = hasAuthoritativeEvidence && !administrativeLabel
      ? facts.zoningEvidenceStatus
      : undefined;
    const compatibility = authoritativeCompatibility || "unknown";
    const providerConflictWarning = providerUseConflictWarning(knownResidential, prohibitedBusinessUse, useText);
    const compatibilityStatus = compatibility === "permitted"
      ? hasAuthoritativeEvidence ? true : undefined
      : compatibility === "incompatible"
        ? false
        : undefined;
    const residentialEvidence = parseResidentialDevelopmentEvidenceRecord({
      value: facts.residentialDevelopmentEvidence,
    });
    const residentialWarning = residentialDevelopmentWarning(residentialEvidence, facts.normalizedClass);
    const qualifiedWarning = residentialWarning || providerConflictWarning;
    check("businessZoningCompatibility", compatibilityStatus,
      compatibility === "permitted"
        ? hasAuthoritativeEvidence
          ? `Intended electrical-contractor storage and parking use is verified as permitted.${qualifiedWarning ? ` ${qualifiedWarning}` : ""}`
          : `Permitted-use status lacks an authoritative municipal, parcel, or legal source and remains unconfirmed.${qualifiedWarning ? ` ${qualifiedWarning}` : ""}`
        : compatibility === "conditional"
          ? `Intended use requires conditional or special approval; confirm the approval path before proceeding.${qualifiedWarning ? ` ${qualifiedWarning}` : ""}`
          : compatibility === "incompatible"
            ? `Known zoning/use evidence is incompatible with the intended contractor storage, warehouse, and fleet-parking use${useText ? `: “${useText}”` : "."}${qualifiedWarning ? ` ${qualifiedWarning}` : ""}`
            : facts.zoningEvidenceAmbiguous
              ? `Official zoning map has a boundary or multiple-polygon match; the district and intended use remain ambiguous.${qualifiedWarning ? ` ${qualifiedWarning}` : ""}`
               : administrativeLabel
                 ? `“${facts.zoning}” is an administrative area label, not a verified zoning district; contractor-use compatibility remains unconfirmed.${qualifiedWarning ? ` ${qualifiedWarning}` : ""}`
                 : qualifiedWarning || "Zoning compatibility for contractor operations, equipment storage, warehouse use, and fleet parking is unconfirmed.",
      {
        compatibility,
        designation: facts.zoning,
        source: facts.zoningEvidenceSource || facts.evidenceSource,
        observedAt: facts.zoningEvidenceDate,
        authoritative: hasAuthoritativeEvidence,
        sourceUrl: facts.zoningEvidenceUrl,
        confidence: facts.zoningEvidenceConfidence,
        ambiguous: facts.zoningEvidenceAmbiguous,
        definition: facts.zoningEvidenceDefinition,
        municipality: facts.zoningEvidenceMunicipality,
        administrativeLabel,
        residentialDevelopmentWarning: qualifiedWarning,
        providerConflictWarning,
      });
  }
  if (criteria.businessUseRequired || criteria.projectStrategy === "new_construction") {
    const site = deriveSiteProgramScreen({
      lotSqft: candidate.lotSqft ?? undefined,
      plannedBuildingSqft: criteria.plannedBuildingSqft,
      parkingProgramSqft: criteria.parkingProgramSqft,
      reservePercent: criteria.siteConstraintReservePercent,
    });
    const siteAreaUnverified = facts.siteAreaConsistency !== undefined &&
      facts.siteAreaConsistency !== "consistent";
    const screenSite = siteAreaUnverified
      ? {
          ...site,
          status: "unknown" as const,
          detail: facts.siteAreaConsistency === "inconsistent"
            ? "Reported area is inconsistent across multiple parcels or source records; confirm the assembled site area before relying on the screening program."
            : "Assembled site area is not verified across the available parcel or source records; confirm it before relying on the screening program.",
        }
      : site;
    check(
      "completeSiteProgram",
      screenSite.status === "pass" ? true : screenSite.status === "fail" ? false : undefined,
      screenSite.detail,
      screenSite,
    );
  }
  if (criteria.usePreference === "industrial-first" && !criteria.businessUseRequired) {
    const residentialWithoutEvidence = facts.normalizedClass === "multi-family" && industrialEvidence.status !== "positive";
    const industrialStatus = industrialEvidence.status === "positive"
      ? true
      : industrialEvidence.status === "negative" || residentialWithoutEvidence
        ? false
        : undefined;
    check(
      "industrialSuitability",
      industrialStatus,
      industrialEvidence.detail,
      industrialEvidence,
    );
  }
  const isLand = facts.normalizedClass === "land";
  const isNewConstruction = criteria.projectStrategy === "new_construction";
  if (isNewConstruction || isLand) {
    if (!criteria.businessUseRequired && !isNewConstruction) {
      check("verifiedZoning", facts.zoningVerified, facts.zoningVerified === true ? "Zoning verified by evidence" : "Zoning must be verified; listing text is not evidence", facts.zoningVerified);
    }
    check("verifiedBuildability", facts.buildabilityVerified, facts.buildabilityVerified === true ? "Buildability verified by evidence" : "Buildability must be verified by evidence", facts.buildabilityVerified);
  } else {
    check("existingBuildingMinimumSqft", facts.buildingSqft === undefined ? undefined : facts.buildingSqft >= criteria.existingBuildingMinSqft,
      facts.buildingSqft === undefined ? "Building area unavailable" : `${facts.buildingSqft} sqft`, facts.buildingSqft);
  }
  const disclosedPrice = facts.askingPrice !== undefined && facts.askingPrice > 0
    ? facts.askingPrice
    : undefined;
  const constructionAllowance = criteria.newConstructionAllowance ?? criteria.constructionAllowance;
  const totalCost = disclosedPrice === undefined ? undefined : disclosedPrice + (isNewConstruction || isLand ? constructionAllowance : 0);
  const isLease = facts.transactionType === "lease";
  const budgetKnown = !isNewConstruction || facts.constructionCostVerified === true;
  const knownLowerBoundExceedsBudget = totalCost !== undefined && totalCost > criteria.maxAllInBudget;
  const budgetStatus = isLease
    ? undefined
    : knownLowerBoundExceedsBudget
      ? false
      : !budgetKnown
        ? undefined
        : totalCost === undefined
          ? undefined
          : true;
  check(
    "allInBudget",
    budgetStatus,
    isLease
      ? "Lease alternative; rent is not a purchase price and is excluded from purchase-budget grading."
      : knownLowerBoundExceedsBudget
        ? `Known lower-bound cost ${totalCost} exceeds the ${criteria.maxAllInBudget.toLocaleString()} budget before unverified optional allowances.`
        : !budgetKnown
          ? `Complete new-construction cost is unverified; the ${constructionAllowance.toLocaleString()} allowance is a screening input, not a realistic estimate. Confirm sitework, demolition, soft costs, contingency, and other project expenses before relying on affordability.`
          : totalCost === undefined ? "Asking price unavailable" : `All-in cost ${totalCost}`,
    isLease ? { transactionType: "lease" } : {
      totalCost,
      purchasePrice: disclosedPrice,
      constructionAllowance: isNewConstruction || isLand ? constructionAllowance : 0,
      budgetKnown,
    },
  );
  const reportedCapacity = facts.siteCapacityVehicles;
  const potentialCapacity = facts.siteCapacityPotentialVehicles;
  const capacityMeetsMinimum = reportedCapacity === undefined
    ? undefined
    : reportedCapacity >= criteria.siteCapacityMinVehicles
      ? true
      : facts.siteCapacityVerified
        ? false
        : undefined;
  const capacityDetail = reportedCapacity === undefined
    ? potentialCapacity === undefined
      ? "Existing parking and expansion capacity unavailable"
      : `Existing parking unavailable; parcel screening suggests room for about ${potentialCapacity} vehicles after parking-lot development, subject to feasibility and approval`
    : reportedCapacity >= criteria.siteCapacityMinVehicles
      ? `${reportedCapacity} existing vehicles`
      : potentialCapacity === undefined
        ? `${reportedCapacity} existing vehicle${reportedCapacity === 1 ? "" : "s"}; additional parking may be built, but achievable capacity requires verification`
        : `${reportedCapacity} existing vehicle${reportedCapacity === 1 ? "" : "s"}; parcel screening suggests room for about ${potentialCapacity} vehicles after parking-lot development, subject to feasibility and approval`;
  check("siteCapacity", capacityMeetsMinimum, capacityDetail, {
    existingVehicles: reportedCapacity,
    potentialVehicles: potentialCapacity,
    verified: facts.siteCapacityVerified === true,
  });
  // A computed area estimate is screening-only and can establish neither a strict match nor a known failure.
  if (facts.siteCapacityEstimate) {
    const capacity = evaluations.find((evaluation) => evaluation.requirement === "siteCapacity");
    if (capacity) {
      capacity.status = "unknown";
      capacity.detail += "; screening estimate requires verification";
    }
  }
  if (distanceContext?.status === "straight_line_prefilter") {
    check(
      "drivingDistance",
      false,
      `Straight-line distance is ${distanceContext.lowerBoundMiles.toFixed(2)} miles, already beyond the ${criteria.maxDrivingMiles}-mile road-distance target; no road route was requested.`,
      distanceContext,
    );
  } else {
    check(
      "drivingDistance",
      drivingMiles === undefined ? undefined : drivingMiles <= criteria.maxDrivingMiles,
      drivingMiles === undefined ? "Road distance unavailable" : `${drivingMiles.toFixed(2)} driving miles`,
      drivingMiles,
    );
  }

  const statuses = evaluations.map(e => e.status);
  const hasFail = statuses.includes("fail");
  const hasUnknown = statuses.includes("unknown");
  return {
    overall: hasFail ? "fail" : hasUnknown ? "unknown" : "pass",
    bucket: hasFail ? "near" : hasUnknown ? "verification" : "strict",
    evaluations,
  };
}
