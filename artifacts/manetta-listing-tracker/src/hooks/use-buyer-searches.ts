import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import type { 
  BuyerSearch, 
  BuyerSearchRun, 
  BuyerResult, 
  BuyerCandidate, 
  BuyerEvidence, 
  BuyerDueDiligence, 
  BuyerNotification 
} from "@shared/schema";

export type BuyerRequirementEvaluation = {
  requirement: string;
  status: "pass" | "fail" | "unknown";
  detail: string;
  evidence?: unknown;
};

export type BuyerAcquisitionDetails = {
  source: string;
  sourceAuthority: "property_detail" | "search_summary" | "saved_candidate";
  observedAt?: string;
  detailStatus?: "fetched" | "not_requested" | "error";
  detailError?: string;
  loginRequiredFields: string[];
  thumbnailUrl?: string;
  occupancy?: string | number;
  tenancy?: string;
  buildingsCount?: number;
  loadingDocks?: number;
  dockHighDoors?: number;
  parkingExternalSpaces?: number;
  parkingInternalSpaces?: number;
  parkingRatio?: number;
  parkingRatioPer?: number;
  saleDeadline?: string;
  auctionDeadline?: string;
  brokerNames: string[];
  brokerageName?: string;
  brokerageWebsite?: string;
  brokerLicenses: string[];
  ownership?: string;
  groundLease?: string;
  buildingClass?: string;
  yearBuilt?: number;
  yearRenovated?: number;
  documentFlags: {
    hasOm?: boolean;
    hasFlyer?: boolean;
    hasVideo?: boolean;
    hasVirtualTour?: boolean;
  };
};

export type BuyerResearchSource = {
  label?: string;
  source?: string;
  url?: string;
  type?: string;
  accessStatus?: string;
  observedAt?: string;
  note?: string;
};

export type BuyerResearchLead = {
  title?: string;
  summary?: string;
  notes?: string;
  confidence?: string;
  status?: string;
  priceStatus?: string;
  accessStatus?: string;
  source?: string;
  observedAt?: string;
  lastResearchedAt?: string;
};

export type BuyerSearchResultRow = {
  result: BuyerResult & {
    evaluations: BuyerRequirementEvaluation[];
    routeGeometry?: Array<[number, number]> | null;
  };
  candidate: BuyerCandidate & {
    providerEvidence?: (BuyerCandidate["providerEvidence"] & {
      researchLead?: BuyerResearchLead;
      researchEvidence?: {
        researchLead?: BuyerResearchLead;
        sources?: BuyerResearchSource[] | Record<string, unknown>;
        sourceLinks?: BuyerResearchSource[] | Record<string, unknown>;
        sourceType?: string;
        sourceAuthority?: string;
        source?: string;
        researchStatus?: string;
        accessStatus?: string;
        unansweredDiligence?: string[];
        lastResearchedAt?: string;
        sourceUrl?: string;
      };
      sources?: BuyerResearchSource[] | Record<string, unknown>;
      sourceLinks?: BuyerResearchSource[] | Record<string, unknown>;
      sourceType?: string;
      sourceAuthority?: string;
      researchStatus?: string;
      accessStatus?: string;
      unansweredDiligence?: string[];
      lastResearchedAt?: string;
    }) | null;
    acquisitionDetails?: BuyerAcquisitionDetails;
  };
  evidence: BuyerEvidence[];
  dueDiligence: BuyerDueDiligence[];
};

export type BuyerSearchDetailData = {
  search: BuyerSearch;
  latestRun: BuyerSearchRun | null;
  results: BuyerSearchResultRow[];
  resultsAreStale: boolean;
  providerStatus: Record<string, ProviderHealth> | null;
  notifications: BuyerNotification[];
  bucketCounts: Record<string, number>;
};

export type ProviderHealth = {
  status?: string;
  count?: number;
  code?: string | number;
  providerErrorStatus?: "stale_input" | "upstream_error" | "blocked" | "scraper_error";
  message?: string;
  provider?: string;
  sourceVersion?: string;
  scopeVersion?: string;
  routedCount?: number;
  errorCount?: number;
  detailRequested?: number;
  detailSucceeded?: number;
  detailFailed?: number;
  detailWarnings?: string[];
  pagesRequested?: number;
  pagesAvailable?: number;
  truncated?: boolean;
  providerTotal?: number;
  fetched?: number;
  normalized?: number;
  curatedCount?: number;
  connectorCount?: number;
  residentialExcluded?: number;
  classExcluded?: number;
  radiusPrefilterExcluded?: number;
  routedOut?: number;
  accessStatus?: string;
  licenseRequired?: boolean;
  connectionStatus?: string;
  sourceLinks?: Array<{ label?: string; url?: string }>;
  lastResearchedAt?: string;
  provenance?: {
    mode?: string;
    sourceVersion?: string;
    scopeVersion?: string;
    loopnetOperation?: string;
    bounded?: boolean;
    [key: string]: unknown;
  };
  coverage?: {
    status?: string;
    exhaustive?: boolean;
    pagesRequested?: number;
    pagesAvailable?: number;
    providerTotal?: number;
  };
  discoveryProvenance?: {
    mode?: string;
    adapter?: string;
    scraperId?: string;
  };
};

export function useBuyerSearches() {
  return useQuery<BuyerSearch[]>({
    queryKey: ["/api/buyer-searches"],
    // Keep the list in sync with another tab without hammering the API.
    refetchInterval: 15000,
    refetchOnWindowFocus: true,
    staleTime: 5000,
  });
}

export function useBuyerSearch(id: string) {
  return useQuery<BuyerSearchDetailData>({
    queryKey: [`/api/buyer-searches/${id}`],
    enabled: !!id,
    // Poll quickly only while a run is active; continue a bounded, slow poll so
    // changes made in another tab are eventually visible.
    refetchInterval: (query) => {
      const run = query.state.data?.latestRun;
      const leaseIsCurrent = run?.leaseExpiresAt
        ? new Date(run.leaseExpiresAt).getTime() > Date.now()
        : false;
      return run?.status === "running" && leaseIsCurrent ? 2000 : 15000;
    },
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true,
    staleTime: 5000,
  });
}

export function useCreateBuyerSearch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: Partial<BuyerSearch>) => {
      const res = await apiRequest("POST", "/api/buyer-searches", data);
      return res.json() as Promise<BuyerSearch>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/buyer-searches"] });
    },
  });
}

export function useUpdateBuyerSearch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<BuyerSearch> }) => {
      const res = await apiRequest("PATCH", `/api/buyer-searches/${id}`, data);
      return res.json() as Promise<BuyerSearch>;
    },
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/buyer-searches"] });
      queryClient.invalidateQueries({ queryKey: [`/api/buyer-searches/${id}`] });
    },
  });
}

export function useDeleteBuyerSearch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await apiRequest("DELETE", `/api/buyer-searches/${id}`);
    },
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ["/api/buyer-searches"] });
      queryClient.invalidateQueries({ queryKey: [`/api/buyer-searches/${id}`] });
    },
  });
}

export function useDuplicateBuyerSearch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const res = await apiRequest("POST", `/api/buyer-searches/${id}/duplicate`, { name });
      return res.json() as Promise<BuyerSearch>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/buyer-searches"] });
    },
  });
}

export function useSetBuyerSearchStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "active" | "paused" }) => {
      const res = await apiRequest("POST", `/api/buyer-searches/${id}/status`, { status });
      return res.json() as Promise<BuyerSearch>;
    },
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/buyer-searches"] });
      queryClient.invalidateQueries({ queryKey: [`/api/buyer-searches/${id}`] });
    },
  });
}

export function useRunBuyerSearch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await apiRequest("POST", `/api/buyer-searches/${id}/run`);
      return res.json() as Promise<{
        run: BuyerSearchRun;
        providerStatus: Record<string, ProviderHealth>;
        resultCount: number;
      }>;
    },
    onSettled: (_data, _error, id) => {
      queryClient.invalidateQueries({ queryKey: ["/api/buyer-searches"] });
      queryClient.invalidateQueries({ queryKey: [`/api/buyer-searches/${id}`] });
    },
  });
}

export function useRefreshBuyerZoning() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await apiRequest("POST", `/api/buyer-searches/${id}/enrich-zoning`);
      return res.json() as Promise<{
        summary: { queried: number; matched: number; created: number; unchanged: number; outsideCoverage: number; failed: number };
        health: ProviderHealth;
      }>;
    },
    onSettled: (_data, _error, id) => {
      queryClient.invalidateQueries({ queryKey: [`/api/buyer-searches/${id}`] });
    },
  });
}

export function useUpdateEvidence() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ 
      candidateId, 
      searchId, 
      data 
    }: { 
      candidateId: string; 
      searchId: string; 
      data: {
        field: "zoning" | "buildability" | "siteCapacityVehicles" | "residentialDevelopment";
        status: "pass" | "fail" | "unknown";
        value?: unknown;
        source?: string;
        note?: string;
         zoningCompatibility?: "permitted" | "conditional" | "unknown" | "incompatible";
         zoningSourceType?: "municipal" | "parcel" | "attorney" | "listing" | "broker" | "other";
      }
    }) => {
      const res = await apiRequest("PATCH", `/api/buyer-searches/candidates/${candidateId}/evidence`, {
        ...data,
        searchId,
      });
      return res.json() as Promise<BuyerEvidence>;
    },
    onSuccess: (_, { searchId }) => {
      queryClient.invalidateQueries({ queryKey: [`/api/buyer-searches/${searchId}`] });
    },
  });
}

export function useUpdateChecklist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ 
      candidateId, 
      searchId, 
      data 
    }: { 
      candidateId: string; 
      searchId: string; 
      data: {
        item: string;
        status: "open" | "in_progress" | "verified" | "blocked" | "not_applicable";
        note?: string;
        expectedVersion?: number;
      }
    }) => {
      const res = await apiRequest("PATCH", `/api/buyer-searches/candidates/${candidateId}/checklist`, {
        ...data,
        searchId,
      });
      return res.json() as Promise<BuyerDueDiligence>;
    },
    onSuccess: (updated, { searchId, candidateId }) => {
      queryClient.setQueryData<BuyerSearchDetailData>(
        [`/api/buyer-searches/${searchId}`],
        current => current ? {
          ...current,
          results: current.results.map(row => row.candidate.id === candidateId ? {
            ...row,
            dueDiligence: row.dueDiligence.map(item => item.id === updated.id ? updated : item),
          } : row),
        } : current,
      );
      queryClient.invalidateQueries({ queryKey: [`/api/buyer-searches/${searchId}`] });
    },
    onError: (_error, { searchId }) => {
      queryClient.invalidateQueries({ queryKey: [`/api/buyer-searches/${searchId}`] });
    },
  });
}

export function useReadNotification() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, searchId }: { id: string; searchId: string }) => {
      const res = await apiRequest("POST", `/api/buyer-searches/notifications/${id}/read`);
      return res.json() as Promise<BuyerNotification>;
    },
    onSuccess: (_, { searchId }) => {
      queryClient.invalidateQueries({ queryKey: [`/api/buyer-searches/${searchId}`] });
    },
  });
}
