import {
  LOOPNET_SALE_SOURCE_VERSION,
  MIDLAND_PARK_SALE_QUERY,
  normalizeLoopnetSale,
  searchLoopnetCommercialSale,
  type LoopnetSaleAddressQuery,
} from "./commercialLoopnet";
import type { CommercialCandidate } from "./commercialRentcast";
import { classifyProviderFailure } from "./providerRefreshPolicy";

/**
 * Research leads are deliberately a separate source scope from live Crexi and
 * CBRE inventory. They are useful acquisition leads, not proof that a site
 * satisfies the buyer's zoning, price, route, or buildability requirements.
 */
export const RESEARCH_SOURCE_VERSION = "commercial-research-leads-2026-09-11-v1";
export const RESEARCH_SCOPE_VERSION = "loopnet-address-sale-and-broker-materials-v1";
export const NJMLS_RESEARCH_SOURCE_URL = "https://www.newjerseymls.com/services/internet-data-exchange-idx/";

export type ResearchSourceLink = {
  label: string;
  url: string;
  source: string;
  accessStatus: "public" | "license_required" | "connector";
  observedAt?: string;
  note?: string;
};

type CuratedResearchLead = {
  sourceId: string;
  address: string;
  latitude: number;
  longitude: number;
  rawPropertyType: string;
  buildingSqft: number;
  lotSqft: number;
  parking?: number;
  zoning?: string;
  listingUrl: string;
  summary: string;
  confidence: "medium";
  sources: ResearchSourceLink[];
  unansweredDiligence: string[];
  factConflicts?: Array<{ field: string; sources: string[]; note: string }>;
};

const OBSERVED_AT = "2026-09-11T00:00:00.000Z";

/**
 * These are the two industrial owner-user leads documented in the source
 * audit. Coordinates were geocoded from the full street addresses with
 * OpenStreetMap Nominatim (OSM way records linked below) and are used only to
 * obtain an OSRM route; they are not parcel or zoning evidence.
 */
export const CURATED_RESEARCH_LEADS: readonly CuratedResearchLead[] = [
  {
    sourceId: "loopnet-41112422",
    address: "9 Industrial Park, Waldwick, NJ 07463",
    latitude: 41.0205733,
    longitude: -74.1265939,
    rawPropertyType: "Industrial / warehouse",
    buildingSqft: 16245,
    lotSqft: Math.round(0.81 * 43560),
    parking: 25,
    listingUrl: "https://www.loopnet.com/Listing/9-Industrial-Park-Waldwick-NJ/41112422/",
    summary: "Industrial owner-user conversion lead with broker-reported 25-car parking, two tailboards, and two drive-ins. Asking price is call-for-pricing.",
    confidence: "medium",
    sources: [
      {
        label: "LoopNet listing",
        url: "https://www.loopnet.com/Listing/9-Industrial-Park-Waldwick-NJ/41112422/",
        source: "LoopNet",
        accessStatus: "public",
        observedAt: OBSERVED_AT,
      },
      {
        label: "MB Corporate fact sheet",
        url: "https://images1.loopnet.com/d2/L3JNtF8ODwO831SGWOXPOmPXOE-HtZVNVP6m6MMeCXQ/Fact%20Sheet9%20Industrial%20Park%20Waldwick.pdf",
        source: "MB Corporate Real Estate",
        accessStatus: "public",
        observedAt: OBSERVED_AT,
      },
      {
        label: "MB Corporate inventory",
        url: "https://mbcorpre.com/properties-for-sale/",
        source: "MB Corporate Real Estate",
        accessStatus: "public",
        observedAt: OBSERVED_AT,
      },
      {
        label: "Address coordinate geocode",
        url: "https://www.openstreetmap.org/way/11587998",
        source: "OpenStreetMap Nominatim",
        accessStatus: "public",
        observedAt: OBSERVED_AT,
        note: "Address geocode only; not parcel, zoning, or buildability evidence.",
      },
    ],
    unansweredDiligence: [
      "Current asking price and complete acquisition terms are not disclosed.",
      "Permitted contractor storage, warehouse, and fleet-parking use requires municipal or legal confirmation.",
      "OSRM road routing is obtained during evaluation; confirm access, turning movements, title/parcel boundaries, utilities, environmental constraints, and buildability.",
      "Occupancy, lease status, and sitework or conversion cost are not established by the research record.",
    ],
  },
  {
    sourceId: "loopnet-40408734",
    address: "268 Greenwood Avenue, Midland Park, NJ 07432",
    latitude: 40.998416,
    longitude: -74.15462,
    rawPropertyType: "Industrial / owner-user",
    buildingSqft: 10000,
    lotSqft: Math.round(0.23 * 43560),
    parking: 15,
    zoning: "I-2",
    listingUrl: "https://www.loopnet.com/Listing/268-Greenwood-Ave-Midland-Park-NJ/40408734/",
    summary: "Industrial owner-user/conversion lead with two drive-ins and an advertised 15–16 spaces. Asking price is please-inquire; a private lot may not be included.",
    confidence: "medium",
    sources: [
      {
        label: "LoopNet listing",
        url: "https://www.loopnet.com/Listing/268-Greenwood-Ave-Midland-Park-NJ/40408734/",
        source: "LoopNet",
        accessStatus: "public",
        observedAt: OBSERVED_AT,
      },
      {
        label: "Lee & Associates brochure",
        url: "https://images1.loopnet.com/d2/NyW_b6iIBQx3uNeHdctGx-bQ792ry-pYwMmFLkEd6oM/Marketing%20BrochureFlyer.pdf",
        source: "Lee & Associates",
        accessStatus: "public",
        observedAt: OBSERVED_AT,
      },
      {
        label: "Address coordinate geocode",
        url: "https://www.openstreetmap.org/way/48212254",
        source: "OpenStreetMap Nominatim",
        accessStatus: "public",
        observedAt: OBSERVED_AT,
        note: "Address geocode only; not parcel, zoning, or buildability evidence.",
      },
    ],
    unansweredDiligence: [
      "Current asking price, sale-versus-sale-leaseback terms, and complete acquisition cost are not disclosed.",
      "Whether the private parking lot is included in the sale and whether 20 spaces can be approved remain unverified.",
      "LoopNet and broker materials conflict on office area (approximately 1,500 versus 4,000 square feet); reconcile with plans.",
      "OSRM road routing is obtained during evaluation; confirm access, turning movements, permitted contractor storage, warehouse, and fleet-parking use, title/parcel boundaries, utilities, and environmental constraints.",
    ],
    factConflicts: [
      {
        field: "officeSqft",
        sources: ["LoopNet listing narrative", "Lee & Associates brochure"],
        note: "Approximately 1,500 sqft in listing narrative versus approximately 4,000 sqft in broker brochure.",
      },
      {
        field: "parking",
        sources: ["LoopNet listing", "broker materials"],
        note: "Advertised 15–16 spaces; private-lot inclusion is not documented.",
      },
    ],
  },
];

export type CommercialResearchSearchInput = {
  apiKey?: string;
  timeoutMs?: number;
  query?: LoopnetSaleAddressQuery;
};

export type CommercialResearchSearchResult = {
  candidates: CommercialCandidate[];
  health: Record<string, unknown>;
};

function staticCandidate(lead: CuratedResearchLead): CommercialCandidate {
  const coordinateSource = lead.sources.find(source => source.source === "OpenStreetMap Nominatim");
  const providerEvidence: Record<string, unknown> = {
    provider: "researched-loopnet",
    source: "LoopNet / broker research",
    sourceVersion: RESEARCH_SOURCE_VERSION,
    scopeVersion: RESEARCH_SCOPE_VERSION,
    transactionType: "sale",
    sourceType: "public research lead",
    sourceAuthority: "research",
    researchStatus: "lead_only",
    accessStatus: "public source; connector freshness not verified",
    lastResearchedAt: OBSERVED_AT,
    sourceUrl: lead.listingUrl,
    coordinateProvenance: {
      provider: "OpenStreetMap Nominatim",
      method: "full-address-geocode",
      sourceUrl: coordinateSource?.url,
      observedAt: OBSERVED_AT,
      note: "Coordinates support OSRM routing only; they are not parcel, zoning, or buildability evidence.",
    },
    sources: lead.sources,
    researchLead: {
      title: lead.address,
      summary: lead.summary,
      confidence: lead.confidence,
      status: "lead_only",
      priceStatus: "unknown_not_disclosed",
      accessStatus: "public research source",
      source: "LoopNet / broker materials",
      observedAt: OBSERVED_AT,
    },
    unansweredDiligence: lead.unansweredDiligence,
    ...(lead.factConflicts ? { factConflicts: lead.factConflicts } : {}),
  };
  return {
    source: "researched-loopnet",
    sourceId: lead.sourceId,
    address: lead.address,
    latitude: lead.latitude,
    longitude: lead.longitude,
    rawPropertyType: lead.rawPropertyType,
    normalizedClass: "industrial",
    askingPrice: undefined,
    buildingSqft: lead.buildingSqft,
    lotSqft: lead.lotSqft,
    listingUrl: lead.listingUrl,
    freshnessAt: OBSERVED_AT,
    parking: lead.parking,
    zoning: lead.zoning,
    providerEvidence,
    transactionType: "sale",
    raw: {
      researchRecord: true,
      sourceVersion: RESEARCH_SOURCE_VERSION,
      sourceId: lead.sourceId,
    },
  };
}

function decorateLoopnetCandidate(candidate: CommercialCandidate): CommercialCandidate {
  const listingUrl = candidate.listingUrl;
  const sourceId = `loopnet-probe-${candidate.sourceId}`;
  const providerEvidence = {
    ...(candidate.providerEvidence || {}),
    provider: "researched-loopnet",
    source: "LoopNet address-sale connector",
    sourceVersion: RESEARCH_SOURCE_VERSION,
    scopeVersion: RESEARCH_SCOPE_VERSION,
    sourceType: "bounded connector probe",
    sourceAuthority: "research",
    researchStatus: "connector_observed",
    accessStatus: "connector response",
    lastResearchedAt: new Date().toISOString(),
    ...(listingUrl ? {
      sources: [{
        label: "LoopNet connector listing",
        url: listingUrl,
        source: "LoopNet",
        accessStatus: "connector",
      }],
      sourceUrl: listingUrl,
    } : {}),
    unansweredDiligence: [
      "Connector output is a bounded address search, not exhaustive radius coverage.",
      "Zoning, permitted contractor use, buildability, title, and complete project cost remain unverified.",
    ],
    researchLead: {
      title: candidate.address,
      summary: "Observed through the bounded LoopNet sale-by-address connector; missing facts remain unknown.",
      confidence: "low",
      status: "connector_observed",
      priceStatus: candidate.askingPrice === undefined ? "unknown_not_disclosed" : "connector_reported",
      accessStatus: "connector response",
      source: "LoopNet address-sale connector",
      observedAt: new Date().toISOString(),
    },
  };
  return {
    ...candidate,
    source: "researched-loopnet",
    sourceId,
    providerEvidence,
    raw: {
      researchRecord: true,
      connector: "loopnet-sale-address",
      sourceVersion: RESEARCH_SOURCE_VERSION,
      sourceId,
    },
  };
}

const REVIEWED_LOOPNET_41046615 = {
  sourceId: "loopnet-probe-41046615",
  address: "118 Godwin Ave, Midland Park, NJ 07432",
  listingUrl: "https://www.loopnet.com/Listing/41046615/",
  askingPrice: 4_000_000,
  rawPropertyType: "Retail / convenience store",
  buildingSqft: 5_000,
  lotSqft: Math.round(0.86 * 43560),
  parking: 76,
  zoning: "B1",
  leasedStatus: "100% leased",
  broker: "Newmark",
  listingUpdatedAt: "2026-07-07",
} as const;
const HISTORICAL_LOOPNET_41046615_COORDINATES = {
  latitude: 40.98605,
  longitude: -74.13875,
  observedAt: "2026-09-11T22:18:43.330Z",
} as const;

/**
 * A public-web review supplements the location-only connector record for this
 * exact source ID. It intentionally does not add coordinates: route data must
 * continue to come from the connector or a separately evidenced geocode.
 */
export function enrichReviewedResearchCandidate(candidate: CommercialCandidate): CommercialCandidate {
  if (candidate.sourceId !== REVIEWED_LOOPNET_41046615.sourceId) return candidate;
  const existingEvidence = candidate.providerEvidence || {};
  const existingSources = Array.isArray(existingEvidence.sources)
    ? existingEvidence.sources.filter((source): source is Record<string, unknown> =>
        Boolean(source) && typeof source === "object",
      )
    : [];
  const reviewedSource = {
    label: "LoopNet public listing (reviewed)",
    url: REVIEWED_LOOPNET_41046615.listingUrl,
    source: "LoopNet",
    accessStatus: "public" as const,
    observedAt: OBSERVED_AT,
    note: "Public listing review supplies address, asking price, retail use, building/lot area, parking, lease status, zoning, broker, and listing update date.",
  };
  const sources = existingSources.some(source => source.url === reviewedSource.url)
    ? existingSources
    : [...existingSources, reviewedSource];
  const reviewedFacts = {
    ...REVIEWED_LOOPNET_41046615,
    sourceAuthority: "research",
    observedAt: OBSERVED_AT,
  };
  const hasCandidateCoordinates =
    typeof candidate.latitude === "number" &&
    Number.isFinite(candidate.latitude) &&
    typeof candidate.longitude === "number" &&
    Number.isFinite(candidate.longitude);
  const coordinateProvenance = hasCandidateCoordinates
    ? existingEvidence.coordinateProvenance
    : {
        provider: "LoopNet address-sale connector",
        method: "historical-candidate-record-restoration",
        sourceAuthority: "research",
        sourceId: REVIEWED_LOOPNET_41046615.sourceId,
        observedAt: HISTORICAL_LOOPNET_41046615_COORDINATES.observedAt,
        note: "Restored from the prior saved LoopNet connector candidate record; no public-review coordinates were inferred.",
      };
  const providerEvidence: Record<string, unknown> = {
    ...existingEvidence,
    provider: "researched-loopnet",
    source: "LoopNet public listing review",
    sourceVersion: RESEARCH_SOURCE_VERSION,
    scopeVersion: RESEARCH_SCOPE_VERSION,
    sourceType: "reviewed public web enrichment",
    sourceAuthority: "research",
    researchStatus: "reviewed_public_web",
    accessStatus: "public source",
    sourceUrl: REVIEWED_LOOPNET_41046615.listingUrl,
    lastResearchedAt: OBSERVED_AT,
    sources,
    ...(coordinateProvenance ? { coordinateProvenance } : {}),
    reviewedFacts,
    researchLead: {
      ...(typeof existingEvidence.researchLead === "object" && existingEvidence.researchLead
        ? existingEvidence.researchLead
        : {}),
      title: REVIEWED_LOOPNET_41046615.address,
      summary: "Public LoopNet listing reviewed: $4,000,000 retail/convenience-store sale listing, 100% leased, with 5,000 sqft building, 0.86-acre lot, and 76 parking spaces.",
      confidence: "medium",
      status: "reviewed_public_web",
      priceStatus: "reported",
      accessStatus: "public source",
      source: "LoopNet public listing",
      observedAt: OBSERVED_AT,
    },
    unansweredDiligence: [
      "Public listing reports $4,000,000 asking price; confirm current terms, lease economics, and complete acquisition cost.",
      "Listing reports 100% leased; confirm tenant, lease term, assignment rights, and owner-user availability.",
      "Confirm B1 zoning, permitted contractor operations, title/parcel boundaries, utilities, environmental conditions, and buildability.",
      "OSRM road routing is obtained during evaluation; confirm access, turning movements, and commercial vehicle operations.",
    ],
  };
  return {
    ...candidate,
    address: REVIEWED_LOOPNET_41046615.address,
    latitude: hasCandidateCoordinates ? candidate.latitude : HISTORICAL_LOOPNET_41046615_COORDINATES.latitude,
    longitude: hasCandidateCoordinates ? candidate.longitude : HISTORICAL_LOOPNET_41046615_COORDINATES.longitude,
    listingUrl: REVIEWED_LOOPNET_41046615.listingUrl,
    rawPropertyType: REVIEWED_LOOPNET_41046615.rawPropertyType,
    normalizedClass: "commercial",
    askingPrice: REVIEWED_LOOPNET_41046615.askingPrice,
    buildingSqft: REVIEWED_LOOPNET_41046615.buildingSqft,
    lotSqft: REVIEWED_LOOPNET_41046615.lotSqft,
    parking: REVIEWED_LOOPNET_41046615.parking,
    zoning: REVIEWED_LOOPNET_41046615.zoning,
    freshnessAt: "2026-07-07T00:00:00.000Z",
    providerEvidence,
    raw: {
      ...candidate.raw,
      reviewedPublicListing: reviewedFacts,
    },
  };
}

export function enrichReviewedResearchCandidates(candidates: CommercialCandidate[]): CommercialCandidate[] {
  return candidates.map(enrichReviewedResearchCandidate);
}

function dedupeCandidates(candidates: CommercialCandidate[]): CommercialCandidate[] {
  const seen = new Set<string>();
  const output: CommercialCandidate[] = [];
  for (const candidate of candidates) {
    const urlKey = candidate.listingUrl?.toLowerCase();
    const listingKey = candidate.listingUrl?.match(/\/(\d+)\/?$/)?.[1];
    const idKey = `${candidate.source}:${candidate.sourceId}`;
    const keys = [idKey, urlKey && `url:${urlKey}`, listingKey && `loopnet:${listingKey}`]
      .filter((value): value is string => Boolean(value));
    if (keys.some(key => seen.has(key))) continue;
    keys.forEach(key => seen.add(key));
    output.push(candidate);
  }
  return output;
}

export async function searchCommercialResearch(
  input: CommercialResearchSearchInput = {},
): Promise<CommercialResearchSearchResult> {
  const staticCandidates = CURATED_RESEARCH_LEADS.map(staticCandidate);
  const apiKey = input.apiKey || process.env.RAPIDAPI_KEY;
  const query = input.query || MIDLAND_PARK_SALE_QUERY;
  const loopnetHealth: Record<string, unknown> = {
    provider: "LoopNet address-sale connector",
    sourceVersion: LOOPNET_SALE_SOURCE_VERSION,
    scopeVersion: RESEARCH_SCOPE_VERSION,
    status: apiKey ? "not_checked" : "disabled",
    accessStatus: apiKey ? "configured" : "not_configured",
    queryCount: 0,
    bounded: true,
  };
  let dynamicCandidates: CommercialCandidate[] = [];
  if (apiKey) {
    try {
      // One verified address query and one page: deliberately bounded so a
      // connector probe cannot silently become a radius-wide scrape.
      dynamicCandidates = (await searchLoopnetCommercialSale({
        query,
        page: 1,
        apiKey,
        timeoutMs: input.timeoutMs ?? 12000,
      })).map(decorateLoopnetCandidate).map(enrichReviewedResearchCandidate);
      loopnetHealth.status = "fresh";
      loopnetHealth.queryCount = 1;
      loopnetHealth.normalized = dynamicCandidates.length;
      loopnetHealth.provenance = "loopnet-sale-search-by-address";
    } catch (error) {
      loopnetHealth.status = "error";
      loopnetHealth.queryCount = 1;
      loopnetHealth.code = error instanceof Error ? error.name : "connector_error";
      const providerStatus = error && typeof error === "object" && "status" in error
        ? (error as { status?: unknown }).status
        : undefined;
      if (typeof providerStatus === "string" || typeof providerStatus === "number") {
        loopnetHealth.providerErrorStatus = providerStatus;
      }
      loopnetHealth.message = error instanceof Error ? error.message : "LoopNet connector probe failed";
      const classified = classifyProviderFailure({
        status: providerStatus === "configuration" || providerStatus === "network" || typeof providerStatus === "number"
          ? providerStatus
          : "network",
        message: loopnetHealth.message as string,
      });
      loopnetHealth.status = "cooldown";
      loopnetHealth.failureKind = classified.failureKind;
      loopnetHealth.nextRefreshAt = classified.nextAttemptAt;
      loopnetHealth.provenance = "loopnet-sale-search-by-address";
    }
  } else {
    loopnetHealth.message = "LoopNet sale search unavailable: RAPIDAPI_KEY is not configured";
  }

  const candidates = dedupeCandidates([...staticCandidates, ...dynamicCandidates]);
  return {
    candidates,
    health: {
      provider: "Commercial research leads",
      sourceVersion: RESEARCH_SOURCE_VERSION,
      scopeVersion: RESEARCH_SCOPE_VERSION,
      status: loopnetHealth.status === "fresh" ? "fresh" : "degraded",
      count: candidates.length,
      curatedCount: staticCandidates.length,
      connectorCount: dynamicCandidates.length,
      ...(typeof loopnetHealth.nextRefreshAt === "string"
        ? { nextRefreshAt: loopnetHealth.nextRefreshAt }
        : {}),
      accessStatus: apiKey ? "LoopNet connector configured" : "LoopNet connector unavailable; curated leads retained",
      sourceLinks: [
        { label: "NJMLS IDX access", url: NJMLS_RESEARCH_SOURCE_URL },
      ],
      loopnet: loopnetHealth,
      njmls: {
        provider: "NJMLS",
        status: "disabled",
        accessStatus: "license_required",
        connectionStatus: "not_connected",
        message: "NJMLS commercial/IDX access requires a licensed participant or authorized data feed; no connector is configured.",
        sourceUrl: NJMLS_RESEARCH_SOURCE_URL,
      },
      provenance: {
        mode: "curated_research_and_bounded_connector",
        sourceVersion: RESEARCH_SOURCE_VERSION,
        loopnetOperation: "v2/sale/searchByAddress",
        loopnetQuery: query,
        bounded: true,
      },
    },
  };
}

export function researchCandidateForLead(sourceId: string): CommercialCandidate | undefined {
  const lead = CURATED_RESEARCH_LEADS.find(item => item.sourceId === sourceId);
  return lead ? staticCandidate(lead) : undefined;
}
