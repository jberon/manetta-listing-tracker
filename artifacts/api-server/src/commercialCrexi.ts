import type { CommercialCandidate } from "./commercialRentcast";

/**
 * The Parse scraper contract is pinned to the user-authorized Crexi
 * marketplace.  A source version is kept with every normalized record so
 * inventory from an older provider or a different operation cannot satisfy a
 * current Crexi scope.
 */
export const CREXI_SCRAPER_ID = "f413ffac-918a-4bf6-96cc-4ab8f57ad2de";
// Bump both provenance markers whenever the discovery contract changes. This
// deliberately invalidates every previously persisted commercial run,
// including replay/import records that happened to look fresh.
export const CREXI_SOURCE_VERSION = "crexi-search-properties-detail-v3-retain-distance-classifications";
export const CREXI_SEARCH_SCOPE_VERSION = "crexi-nj-bbox-commercial-v3-retain-distance-classifications";
export const CREXI_MAX_SEARCH_PAGES = 3;
export const CREXI_MAX_DETAIL_REQUESTS = 24;
export const CREXI_CACHE_TTL_MS = 18 * 60 * 60 * 1000;

const CREXI_API_ORIGIN = "https://api.parse.bot";
const CREXI_PROPERTY_TYPES = "industrial,mixed_use,land,special_purpose";
const SQFT_PER_ACRE = 43_560;

type JsonObject = Record<string, unknown>;

export type CrexiSearchInput = {
  latitude: number;
  longitude: number;
  radiusMiles: number;
  maxPrice: number;
  apiKey?: string;
  scraperId?: string;
  timeoutMs?: number;
  maxPages?: number;
  pageSize?: number;
};

export type CrexiDetailInput = {
  propertyId: string;
  apiKey?: string;
  scraperId?: string;
  timeoutMs?: number;
  bypassCache?: boolean;
};

export type CrexiProviderHealth = Record<string, unknown> & {
  status: string;
  provider: "Parse Crexi";
  sourceVersion: string;
  scopeVersion: string;
};

type CrexiSearchPage = {
  page: number;
  page_size: number;
  total_count: number;
  total_pages: number;
  has_more: boolean;
  listings: JsonObject[];
};

const detailCache = new Map<string, { expiresAt: number; detail: JsonObject }>();

function stringValue(...values: unknown[]): string | undefined {
  const value = values.find(item => typeof item === "string" && item.trim());
  return typeof value === "string" ? value.trim() : undefined;
}

function numberValue(...values: unknown[]): number | undefined {
  const value = values.find(item => typeof item === "number" && Number.isFinite(item));
  return typeof value === "number" ? value : undefined;
}

function numericValue(...values: unknown[]): number | undefined {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim()) {
      const parsed = Number(value.replace(/,/g, ""));
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return undefined;
}

function integerValue(...values: unknown[]): number | undefined {
  const value = numericValue(...values);
  return value === undefined ? undefined : Math.round(value);
}

function booleanValue(...values: unknown[]): boolean | undefined {
  const value = values.find(item => typeof item === "boolean");
  return typeof value === "boolean" ? value : undefined;
}

function arrayValue(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function safeListingUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  try {
    const url = new URL(value);
    if (
      (url.protocol === "https:" || url.protocol === "http:") &&
      (url.hostname === "crexi.com" || url.hostname.endsWith(".crexi.com"))
    ) return url.toString();
  } catch {
    // Preserve no URL rather than inventing a flyer or property URL.
  }
  return undefined;
}

function normalizedType(value: string): CommercialCandidate["normalizedClass"] {
  const type = value.toLowerCase();
  if (/\bindustrial\b|\bwarehouse\b|\bmanufactur/.test(type)) return "industrial";
  if (/mixed[\s_-]*use/.test(type)) return "mixed-use";
  if (/\bland\b|\blot\b|\bvacant/.test(type)) return "land";
  if (/\bcommercial\b|\boffice\b|\bretail\b|\bspecial[\s_-]*purpose\b/.test(type)) return "commercial";
  if (/\bmulti[\s_-]*family\b|\bmultifamily\b|\bapartment\b|\bresidential\b/.test(type)) return "multi-family";
  return "unknown";
}

function typeValues(listing: JsonObject): string[] {
  return [
    ...arrayValue(listing.property_types),
    ...arrayValue(listing.sub_types),
  ].filter((value): value is string => typeof value === "string" && Boolean(value.trim()));
}

function isResidentialOnly(listing: JsonObject): boolean {
  const types = typeValues(listing);
  const description = stringValue(listing.description) || "";
  const text = [...types, description].join(" ");
  const hasBusinessClass = types.some(value =>
    /\bindustrial\b|\bwarehouse\b|\bmanufactur|\bmixed[\s_-]*use\b|\bcommercial\b|\boffice\b|\bretail\b|\bspecial[\s_-]*purpose\b|\bself[\s_-]*storage\b/i.test(value),
  );
  return !hasBusinessClass && (
    /\bresidential[\s_-]*only\b|\bfor residential use only\b|\bresidential development\b/i.test(text) ||
    types.some(value => /^\s*(?:residential|single[\s_-]*family|multi[\s_-]*family|multifamily|apartment|mobile[\s_-]*home park|rv park)\s*$/i.test(value))
  );
}

function providerEvidence(
  listing: JsonObject,
  detail: JsonObject | undefined,
  detailStatus: "not_requested" | "fetched" | "error" = "not_requested",
  detailError?: string,
): Record<string, unknown> {
  const summary = {
    id: listing.id,
    name: listing.name,
    address: listing.address,
    askingPrice: listing.asking_price ?? null,
    isUnpriced: listing.is_unpriced === true,
    buildingSqft: listing.building_sf ?? null,
    lotSqft: listing.lot_size_sf ?? null,
    lotAcres: listing.lot_size_acres ?? null,
    pricePerSqft: listing.price_per_sf ?? null,
    pricePerAcre: listing.price_per_acre ?? null,
    capRate: listing.cap_rate ?? null,
    noi: listing.noi ?? null,
    stories: listing.stories_count ?? null,
    yearBuilt: listing.year_built ?? null,
    propertyTypes: arrayValue(listing.property_types),
    subTypes: arrayValue(listing.sub_types),
    status: listing.status,
    description: listing.description,
    brokerageName: listing.brokerage_name,
    brokerName: listing.broker_name,
    brokers: arrayValue(listing.brokers).map(value =>
      typeof value === "string"
        ? value
        : value && typeof value === "object"
          ? stringValue(
              (value as JsonObject).name,
              (value as JsonObject).full_name,
              (value as JsonObject).broker_name,
              [(value as JsonObject).first_name, (value as JsonObject).last_name].filter(item => typeof item === "string").join(" "),
            )
          : undefined,
    ).filter(Boolean),
    activatedOn: listing.activated_on,
    updatedOn: listing.updated_on,
    hasOm: listing.has_om === true,
    hasFlyer: listing.has_flyer === true,
    hasVideo: listing.has_video === true,
    hasVirtualTour: listing.has_virtual_tour === true,
  };
  const factConflicts = detail
    ? [
        ["askingPrice", listing.asking_price, detail.asking_price],
        ["buildingSqft", listing.building_sf, detail.building_sf],
        ["lotSqft", listing.lot_size_sf, detail.lot_size_sf],
        ["lotAcres", listing.lot_size_acres, detail.lot_size_acres],
        ["capRate", listing.cap_rate, detail.cap_rate],
        ["noi", listing.noi, detail.noi],
        ["zoning", listing.zoning, detail.zoning],
      ].flatMap(([field, searchValue, detailValue]) =>
        searchValue != null && detailValue != null && String(searchValue) !== String(detailValue)
          ? [{ field, searchValue, detailValue }]
          : [],
      )
    : [];
  return {
    provider: "parse-crexi",
    operation: "search_properties + get_property_detail",
    sourceVersion: CREXI_SOURCE_VERSION,
    scopeVersion: CREXI_SEARCH_SCOPE_VERSION,
    transactionType: "sale",
    detailStatus,
    ...(detailError ? { detailError } : {}),
    ...(factConflicts.length ? { factConflicts } : {}),
    searchSummary: summary,
    ...(detail ? {
      detail: {
        id: detail.id,
        name: detail.name,
        status: detail.status,
        isSold: detail.is_sold,
        isPaused: detail.is_paused,
        askingPrice: detail.asking_price ?? null,
        isUnpriced: detail.is_unpriced === true,
        capRate: detail.cap_rate ?? null,
        noi: detail.noi ?? null,
        buildingSqft: detail.building_sf ?? null,
        netRentableSqft: detail.net_rentable_sf ?? null,
        buildingsCount: detail.buildings_count ?? null,
        stories: numericValue((detail.details as JsonObject | undefined)?.Stories, detail.stories_count) ?? null,
        lotSqft: detail.lot_size_sf ?? null,
        lotAcres: detail.lot_size_acres ?? null,
        zoning: detail.zoning ?? null,
        parcelNumbers: detail.parcel_numbers ?? null,
        loadingDocks: detail.loading_docks ?? null,
        dockHighDoors: detail.dock_high_doors ?? null,
        ceilingHeight: detail.ceiling_height ?? null,
        parkingSpaces: detail.parking_spaces ?? null,
        parkingPer1000Sqft: detail.parking_per_1000_sf ?? null,
        yearBuilt: detail.year_built ?? null,
        yearRenovated: detail.year_renovated ?? null,
        ownership: detail.ownership ?? null,
        tenancy: detail.tenancy ?? null,
        leaseType: detail.lease_type ?? null,
        investmentType: detail.investment_type ?? null,
        groundLease: detail.ground_lease ?? null,
        propertyTypes: arrayValue(detail.property_types),
        subTypes: arrayValue(detail.sub_types),
        loginRequiredFields: arrayValue(detail.login_required_fields),
        marketingDescription: detail.marketing_description ?? null,
        investmentHighlights: detail.investment_highlights ?? null,
        hasOm: detail.has_om === true,
        hasFlyer: detail.has_flyer === true,
        hasVirtualTour: detail.has_virtual_tour === true,
        brokers: arrayValue(detail.brokers).map(value =>
          typeof value === "string"
            ? value
            : value && typeof value === "object"
              ? stringValue(
                  (value as JsonObject).name,
                  (value as JsonObject).full_name,
                  (value as JsonObject).broker_name,
                  [(value as JsonObject).first_name, (value as JsonObject).last_name].filter(item => typeof item === "string").join(" "),
                )
              : undefined,
        ).filter(Boolean),
      },
    } : {}),
    ...(detail?.url ? { sourceUrl: safeListingUrl(detail.url) } : {}),
  };
}

function parseErrorStatus(status: number, message: string): number | "configuration" | "network" {
  if (status === 401 || status === 403) return status;
  if (status >= 500) return "network";
  return status;
}

export class CrexiCoverageError extends Error {
  constructor(
    public readonly status: number | "configuration" | "network",
    message: string,
    public readonly metadata: { retryAfter?: string; resetAt?: string } = {},
  ) {
    super(message);
    this.name = "CrexiCoverageError";
  }
}

function apiUrl(scraperId: string, endpoint: "search_properties" | "get_property_detail") {
  return new URL(`/scraper/${encodeURIComponent(scraperId)}/${endpoint}`, CREXI_API_ORIGIN);
}

async function parseJsonResponse(
  response: Response,
  operation: string,
): Promise<JsonObject> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new CrexiCoverageError(
      response.ok ? "network" : parseErrorStatus(response.status, ""),
      `Parse Crexi ${operation} returned invalid JSON`,
      {
        retryAfter: response.headers.get("retry-after") || undefined,
        resetAt: response.headers.get("x-ratelimit-reset") || undefined,
      },
    );
  }
  if (!response.ok) {
    const body = payload && typeof payload === "object" ? payload as JsonObject : {};
    const message = stringValue(body.message, body.error, body.detail) || `Parse Crexi ${operation} failed (${response.status})`;
    throw new CrexiCoverageError(
      parseErrorStatus(response.status, message),
      message,
      {
        retryAfter: response.headers.get("retry-after") || undefined,
        resetAt: response.headers.get("x-ratelimit-reset") || undefined,
      },
    );
  }
  if (!payload || typeof payload !== "object") {
    throw new CrexiCoverageError("network", `Parse Crexi ${operation} returned an invalid response`);
  }
  const envelope = payload as JsonObject;
  if (envelope.status !== "success") {
    const message = stringValue(envelope.message, envelope.error) || `Parse Crexi ${operation} did not return success`;
    throw new CrexiCoverageError(
      /\b(?:api key|unauthorized|not authorized|authentication|subscription|account)\b/i.test(message)
        ? "configuration"
        : "network",
      message,
    );
  }
  if (!envelope.data || typeof envelope.data !== "object") {
    throw new CrexiCoverageError("network", `Parse Crexi ${operation} returned no data`);
  }
  return envelope.data as JsonObject;
}

function requestHeaders(apiKey: string): Record<string, string> {
  return { "X-API-Key": apiKey, Accept: "application/json" };
}

function assertInput(input: CrexiSearchInput) {
  if (!Number.isFinite(input.latitude) || !Number.isFinite(input.longitude) ||
      !Number.isFinite(input.radiusMiles) || input.radiusMiles <= 0 ||
      !Number.isFinite(input.maxPrice) || input.maxPrice <= 0) {
    throw new CrexiCoverageError("configuration", "Parse Crexi search requires finite anchor, radius, and budget values");
  }
}

/**
 * Calculate a bounding box around the actual geocoded anchor. The box is only
 * a provider prefilter; OSRM remains the authority for the seven-mile result.
 */
export function crexiBoundingBox(latitude: number, longitude: number, radiusMiles: number) {
  const latDelta = radiusMiles / 69.0;
  const cosLatitude = Math.max(0.2, Math.cos(latitude * Math.PI / 180));
  const lngDelta = radiusMiles / (69.0 * cosLatitude);
  return {
    min_lat: Math.max(-90, latitude - latDelta),
    max_lat: Math.min(90, latitude + latDelta),
    min_lng: Math.max(-180, longitude - lngDelta),
    max_lng: Math.min(180, longitude + lngDelta),
  };
}

async function searchCrexiPage(
  input: CrexiSearchInput,
  page: number,
  apiKey: string,
): Promise<CrexiSearchPage> {
  const box = crexiBoundingBox(input.latitude, input.longitude, input.radiusMiles);
  const url = apiUrl(input.scraperId || CREXI_SCRAPER_ID, "search_properties");
  url.search = new URLSearchParams({
    state: "NJ",
    property_type: CREXI_PROPERTY_TYPES,
    max_lat: String(box.max_lat),
    min_lat: String(box.min_lat),
    max_lng: String(box.max_lng),
    min_lng: String(box.min_lng),
    max_price: String(Math.round(input.maxPrice)),
    include_unpriced: "true",
    page: String(page),
    page_size: String(Math.min(60, Math.max(1, input.pageSize || 60))),
    sort_order: "rank",
    sort_direction: "Descending",
  }).toString();
  let response: Response;
  try {
    response = await fetch(url, {
      headers: requestHeaders(apiKey),
      signal: AbortSignal.timeout(input.timeoutMs ?? 45_000),
      redirect: "error",
    });
  } catch (error) {
    if (error instanceof CrexiCoverageError) throw error;
    throw new CrexiCoverageError("network", `Parse Crexi ${input.scraperId || CREXI_SCRAPER_ID} search request failed`);
  }
  const data = await parseJsonResponse(response, "search_properties");
  if (!Array.isArray(data.listings) ||
      typeof data.page !== "number" ||
      typeof data.total_pages !== "number" ||
      typeof data.total_count !== "number") {
    throw new CrexiCoverageError("network", "Parse Crexi search_properties returned an invalid listing page");
  }
  return {
    page: data.page,
    page_size: integerValue(data.page_size) || 0,
    total_count: integerValue(data.total_count) || 0,
    total_pages: integerValue(data.total_pages) || 0,
    has_more: data.has_more === true,
    listings: data.listings.filter((listing): listing is JsonObject => Boolean(listing && typeof listing === "object")),
  };
}

export async function searchCrexiCommercial(input: CrexiSearchInput): Promise<{
  candidates: CommercialCandidate[];
  health: CrexiProviderHealth;
}> {
  assertInput(input);
  const apiKey = input.apiKey || process.env.PARSE_API_KEY;
  if (!apiKey) throw new CrexiCoverageError("configuration", "PARSE_API_KEY is not configured");
  const maxPages = Math.min(CREXI_MAX_SEARCH_PAGES, Math.max(1, input.maxPages || CREXI_MAX_SEARCH_PAGES));
  const pages: CrexiSearchPage[] = [];
  const records: JsonObject[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const current = await searchCrexiPage(input, page, apiKey);
    pages.push(current);
    records.push(...current.listings);
    if (!current.has_more || page >= current.total_pages) break;
  }
  const excludedResidentialOnly = records.filter(record => isResidentialOnly(record)).length;
  const deduped = Array.from(new Map(
    records
      .filter(record => record.id !== undefined && !isResidentialOnly(record))
      .map(record => [String(record.id), record]),
  ).values());
  const normalizedCandidates = deduped.map(record => normalizeCrexiCommercial(record));
  const normalizedCount = normalizedCandidates.filter((candidate): candidate is CommercialCandidate => candidate !== null).length;
  const missingCoordinates = normalizedCandidates.filter(candidate =>
    candidate !== null &&
    (candidate.latitude === undefined || candidate.longitude === undefined),
  ).length;
  const candidates = normalizedCandidates
    .filter((candidate): candidate is CommercialCandidate =>
      candidate !== null &&
      candidate.latitude !== undefined &&
      candidate.longitude !== undefined &&
      Number.isFinite(candidate.latitude) &&
      Number.isFinite(candidate.longitude),
    );
  const requestedPages = pages.length;
  const providerTotal = pages[0]?.total_count || records.length;
  const pagesAvailable = pages[0]?.total_pages || requestedPages;
  // Do not infer exhaustive coverage solely from has_more: a provider can
  // return a malformed/optimistic page flag. The advertised page count must
  // also fit within our bounded request.
  const truncated = pages.at(-1)?.has_more === true || pagesAvailable > maxPages;
  const exhaustive = !truncated && pagesAvailable <= requestedPages;
  return {
    candidates,
    health: {
      status: "fresh",
      provider: "Parse Crexi",
      sourceVersion: CREXI_SOURCE_VERSION,
      scopeVersion: CREXI_SEARCH_SCOPE_VERSION,
      operation: "search_properties",
      discoveryProvenance: {
        mode: "live",
        adapter: "parse-crexi-search_properties",
        scraperId: input.scraperId || CREXI_SCRAPER_ID,
      },
      coverage: {
        mode: "bounded-page-search",
        status: exhaustive ? "complete" : "partial",
        exhaustive,
        pageLimit: maxPages,
        pagesRequested: requestedPages,
        pagesAvailable,
        providerTotal,
      },
      state: "NJ",
      propertyTypes: CREXI_PROPERTY_TYPES.split(","),
      includeUnpriced: true,
      maxPrice: input.maxPrice,
      bbox: crexiBoundingBox(input.latitude, input.longitude, input.radiusMiles),
      pagesRequested: requestedPages,
      pagesAvailable,
      truncated,
      totalCount: providerTotal,
      fetchedCount: records.length,
      providerTotal,
      fetched: records.length,
      normalized: normalizedCount,
      excludedResidentialOnly,
      excludedMissingCoordinates: missingCoordinates,
      message: truncated
        ? `Search results were bounded at ${maxPages} pages; later pages were not requested.`
        : undefined,
    },
  };
}

export async function getCrexiPropertyDetail(input: CrexiDetailInput): Promise<JsonObject> {
  const apiKey = input.apiKey || process.env.PARSE_API_KEY;
  if (!apiKey) throw new CrexiCoverageError("configuration", "PARSE_API_KEY is not configured");
  if (!/^\d+$/.test(input.propertyId)) {
    throw new CrexiCoverageError("configuration", "Crexi property_id must be the numeric string returned by search_properties");
  }
  const scraperId = input.scraperId || CREXI_SCRAPER_ID;
  const cacheKey = `${scraperId}:${input.propertyId}`;
  const cached = detailCache.get(cacheKey);
  if (!input.bypassCache && cached && cached.expiresAt > Date.now()) return cached.detail;
  const url = apiUrl(scraperId, "get_property_detail");
  url.search = new URLSearchParams({ property_id: input.propertyId }).toString();
  let response: Response;
  try {
    response = await fetch(url, {
      headers: requestHeaders(apiKey),
      signal: AbortSignal.timeout(input.timeoutMs ?? 45_000),
      redirect: "error",
    });
  } catch {
    throw new CrexiCoverageError("network", `Parse Crexi detail request failed for property ${input.propertyId}`);
  }
  const detail = await parseJsonResponse(response, "get_property_detail");
  const returnedId = numberValue(detail.id);
  if (returnedId === undefined || String(returnedId) !== input.propertyId) {
    throw new CrexiCoverageError("network", `Parse Crexi detail returned the wrong property for ${input.propertyId}`);
  }
  detailCache.set(cacheKey, { expiresAt: Date.now() + CREXI_CACHE_TTL_MS, detail });
  return detail;
}

export function normalizeCrexiCommercial(
  listing: JsonObject,
  detail?: JsonObject,
  detailStatus: "not_requested" | "fetched" | "error" = detail ? "fetched" : "not_requested",
  detailError?: string,
): CommercialCandidate | null {
  const sourceId = numberValue(listing.id, detail?.id);
  const address = stringValue(
    listing.address,
    listing.street_address,
    detail?.address,
  );
  if (sourceId === undefined || !address) return null;
  const state = stringValue(detail?.state, listing.state);
  if (state && state.toUpperCase() !== "NJ" && state.toLowerCase() !== "new jersey") return null;
  if (isResidentialOnly(listing) || (detail && isResidentialOnly(detail))) return null;
  const types = typeValues(detail || listing);
  const propertyType = types.find(value => normalizedType(value) !== "unknown") || types[0];
  const normalized = normalizedType(propertyType || "");
  const buildingSqft = integerValue(detail?.building_sf, listing.building_sf);
  const detailLotSqft = integerValue(detail?.lot_size_sf);
  const detailLotAcres = numericValue(detail?.lot_size_acres);
  const lotSqft = detailLotSqft ?? (detailLotAcres !== undefined ? Math.round(detailLotAcres * SQFT_PER_ACRE) : undefined) ??
    integerValue(listing.lot_size_sf) ??
    (numericValue(listing.lot_size_acres) !== undefined ? Math.round(numericValue(listing.lot_size_acres)! * SQFT_PER_ACRE) : undefined);
  const askingPrice = integerValue(detail?.asking_price, listing.asking_price);
  const disclosedAskingPrice =
    detail?.is_unpriced === true ||
    listing.is_unpriced === true ||
    askingPrice === undefined ||
    askingPrice <= 0
      ? undefined
      : askingPrice;
  const coordinates = detail || listing;
  const zoning = stringValue(detail?.zoning, (detail?.details as JsonObject | undefined)?.Zoning);
  const parcelNumbers = arrayValue(detail?.parcel_numbers).filter((value): value is string => typeof value === "string" && Boolean(value.trim()));
  const listingUrl = safeListingUrl(detail?.url) || safeListingUrl(listing.url);
  const freshnessAt = stringValue(detail?.updated_on, listing.updated_on, detail?.activated_on, listing.activated_on);
  const parking = integerValue(detail?.parking_spaces, listing.parking_spaces);
  const detailData = detail ? providerEvidence(listing, detail, detailStatus, detailError) : providerEvidence(listing, undefined, detailStatus, detailError);
  const reportedAreaConsistency = stringValue(
    detail?.site_area_consistency,
    detail?.siteAreaConsistency,
    listing.site_area_consistency,
    listing.siteAreaConsistency,
  );
  if (reportedAreaConsistency === "consistent" || reportedAreaConsistency === "inconsistent" || reportedAreaConsistency === "unknown") {
    detailData.siteAreaConsistency = reportedAreaConsistency;
  }
  if (parcelNumbers.length) {
    const existingDetail = detailData.detail && typeof detailData.detail === "object" ? detailData.detail as JsonObject : {};
    detailData.detail = { ...existingDetail, parcelNumbers };
  }
  return {
    source: "crexi",
    sourceId: String(sourceId),
    address,
    latitude: numberValue(coordinates.latitude),
    longitude: numberValue(coordinates.longitude),
    rawPropertyType: propertyType,
    normalizedClass: normalized,
    askingPrice: disclosedAskingPrice,
    buildingSqft,
    lotSqft,
    listingUrl,
    freshnessAt,
    unitCount: integerValue(detail?.number_of_units),
    parking,
    parcelId: parcelNumbers[0],
    zoning,
    landUse: types.length ? types.join(", ") : undefined,
    providerEvidence: detailData,
    transactionType: "sale",
    raw: { search: listing, ...(detail ? { detail } : {}) },
  };
}

export async function enrichCrexiCandidates(
  candidates: CommercialCandidate[],
  input: Omit<CrexiDetailInput, "propertyId"> & { maxDetails?: number },
): Promise<{
  candidates: CommercialCandidate[];
  detailRequested: number;
  detailSucceeded: number;
  detailFailed: number;
  detailWarnings: string[];
  halted: boolean;
  haltReason?: string;
  haltStatus?: number | "configuration" | "network";
}> {
  const maxDetails = Math.min(CREXI_MAX_DETAIL_REQUESTS, Math.max(0, input.maxDetails ?? CREXI_MAX_DETAIL_REQUESTS));
  const eligible = candidates.filter(candidate => /^\d+$/.test(candidate.sourceId)).slice(0, maxDetails);
  const eligibleIds = new Set(eligible.map(candidate => candidate.sourceId));
  let detailRequested = 0;
  let detailSucceeded = 0;
  let detailFailed = 0;
  const detailWarnings: string[] = [];
  let halted = false;
  let haltReason: string | undefined;
  let haltStatus: number | "configuration" | "network" | undefined;
  const enriched: CommercialCandidate[] = [];
  let haltedAtIndex = -1;
  for (let candidateIndex = 0; candidateIndex < candidates.length; candidateIndex++) {
    const candidate = candidates[candidateIndex];
    if (!eligibleIds.has(candidate.sourceId)) {
      enriched.push(candidate);
      continue;
    }
    try {
      detailRequested++;
      const detail = await getCrexiPropertyDetail({ ...input, propertyId: candidate.sourceId });
      const normalized = normalizeCrexiCommercial(
        candidate.raw.search && typeof candidate.raw.search === "object"
          ? candidate.raw.search as JsonObject
          : candidate.raw,
        detail,
        "fetched",
      );
      if (normalized) {
        enriched.push(normalized);
        detailSucceeded++;
      } else {
        detailWarnings.push(`${candidate.sourceId}: detail was residential-only and was excluded`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "detail unavailable";
      enriched.push({
        ...candidate,
        providerEvidence: {
          ...(candidate.providerEvidence || {}),
          detailStatus: "error",
          detailError: message,
        },
      });
      detailFailed++;
      detailWarnings.push(`${candidate.sourceId}: ${message}`);
      const status = error instanceof CrexiCoverageError ? error.status : undefined;
      if (
        status === "configuration" ||
        status === 401 ||
        status === 402 ||
        status === 403 ||
        status === 429 ||
        /\b(?:quota|limit|subscription|account|api key|unauthorized|authentication)\b/i.test(message)
      ) {
        halted = true;
        haltReason = message;
        haltStatus = status || "network";
        haltedAtIndex = candidateIndex;
        break;
      }
    }
  }
  if (halted) {
    // Detail retrieval is bounded and account failures stop the loop. Keep
    // summaries for candidates that were not requested, with an explicit
    // warning in provider health rather than pretending they were enriched.
    const remaining = candidates.slice(haltedAtIndex + 1);
    for (const candidate of remaining) {
      if (!enriched.some(item => item.sourceId === candidate.sourceId)) enriched.push(candidate);
    }
    detailWarnings.push(`Further Crexi detail requests stopped: ${haltReason}`);
  }
  return {
    candidates: enriched,
    detailRequested,
    detailSucceeded,
    detailFailed,
    detailWarnings,
    halted,
    haltReason,
    haltStatus,
  };
}

export function clearCrexiDetailCacheForTests() {
  detailCache.clear();
}

export const crexiSearchEndpointForTests = `${CREXI_API_ORIGIN}/scraper/${CREXI_SCRAPER_ID}/search_properties`;
export const crexiDetailEndpointForTests = `${CREXI_API_ORIGIN}/scraper/${CREXI_SCRAPER_ID}/get_property_detail`;