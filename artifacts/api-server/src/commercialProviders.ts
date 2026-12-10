import {
  CREXI_SEARCH_SCOPE_VERSION,
  CREXI_SOURCE_VERSION,
  enrichCrexiCandidates,
  searchCrexiCommercial,
  type CrexiSearchInput,
} from "./commercialCrexi";
import {
  CBRE_MAX_DETAIL_REQUESTS,
  CBRE_SEARCH_SCOPE_VERSION,
  CBRE_SOURCE_VERSION,
  enrichCbreCandidates,
  searchCbreCommercial,
  type CbreSearchInput,
} from "./commercialCbre";
import type { CommercialCandidate } from "./commercialRentcast";

export type CommercialProviderSearchInput = {
  latitude: number;
  longitude: number;
  radiusMiles: number;
  maxPrice: number;
  state?: string;
  apiKey?: string;
  timeoutMs?: number;
  maxPages?: number;
};

export type CommercialProviderAdapter = {
  key: "crexi" | "cbre";
  displayName: string;
  sourceVersion: string;
  scopeVersion: string;
  search(input: CommercialProviderSearchInput): Promise<{
    candidates: CommercialCandidate[];
    health: Record<string, unknown>;
  }>;
  enrich(candidates: CommercialCandidate[], input: CommercialProviderSearchInput & { maxDetails?: number }): Promise<{
    candidates: CommercialCandidate[];
    detailRequested: number;
    detailSucceeded: number;
    detailFailed: number;
    detailWarnings: string[];
    halted: boolean;
    haltReason?: string;
    haltStatus?: number | "configuration" | "network";
  }>;
};

const crexiAdapter: CommercialProviderAdapter = {
  key: "crexi",
  displayName: "Parse Crexi",
  sourceVersion: CREXI_SOURCE_VERSION,
  scopeVersion: CREXI_SEARCH_SCOPE_VERSION,
  search(input) {
    const request: CrexiSearchInput = {
      latitude: input.latitude,
      longitude: input.longitude,
      radiusMiles: input.radiusMiles,
      maxPrice: input.maxPrice,
      apiKey: input.apiKey,
      timeoutMs: input.timeoutMs,
      maxPages: input.maxPages,
    };
    return searchCrexiCommercial(request);
  },
  enrich(candidates, input) {
    return enrichCrexiCandidates(candidates, {
      apiKey: input.apiKey,
      timeoutMs: input.timeoutMs,
      maxDetails: input.maxDetails,
      bypassCache: true,
    });
  },
};

const cbreAdapter: CommercialProviderAdapter = {
  key: "cbre",
  displayName: "Parse CBRE",
  sourceVersion: CBRE_SOURCE_VERSION,
  scopeVersion: CBRE_SEARCH_SCOPE_VERSION,
  search(input) {
    const request: CbreSearchInput = {
      latitude: input.latitude,
      longitude: input.longitude,
      radiusMiles: input.radiusMiles,
      maxPrice: input.maxPrice,
      state: input.state,
      apiKey: input.apiKey,
      timeoutMs: input.timeoutMs,
      maxPages: input.maxPages,
    };
    return searchCbreCommercial(request);
  },
  enrich(candidates, input) {
    return enrichCbreCandidates(candidates, {
      apiKey: input.apiKey,
      timeoutMs: input.timeoutMs,
      maxDetails: Math.min(CBRE_MAX_DETAIL_REQUESTS, input.maxDetails ?? CBRE_MAX_DETAIL_REQUESTS),
    });
  },
};

export const COMMERCIAL_INVENTORY_PROVIDERS: readonly CommercialProviderAdapter[] = [
  cbreAdapter,
  crexiAdapter,
];

export function getCommercialInventoryProvider(key: CommercialProviderAdapter["key"]) {
  return COMMERCIAL_INVENTORY_PROVIDERS.find(provider => provider.key === key);
}
