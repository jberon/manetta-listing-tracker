import type { CommercialCandidate } from "./commercialRentcast";
import { crexiBoundingBox } from "./commercialCrexi";

/**
 * CBRE is an additive inventory source. Keep its provenance separate from
 * Crexi so a CBRE outage cannot erase a healthy Crexi run (or vice versa).
 */
export const CBRE_SCRAPER_ID = "7c1b5e39-12f3-456f-9809-bbb5201ad757";
export const CBRE_SOURCE_VERSION = "parse-cbre-search-detail-v1";
export const CBRE_SEARCH_SCOPE_VERSION = "cbre-us-sale-bbox-v1";
export const CBRE_MAX_SEARCH_PAGES = 3;
export const CBRE_MAX_DETAIL_REQUESTS = 24;
const CBRE_API_ORIGIN = "https://api.parse.bot";
const CBRE_PROPERTY_TYPES = [
  "Industrial",
  "FlexIndustrial",
  "Land",
  "SpecialPurpose",
  "Office",
  "Retail",
] as const;

type JsonObject = Record<string, unknown>;

export type CbreSearchInput = {
  latitude: number;
  longitude: number;
  radiusMiles: number;
  maxPrice: number;
  state?: string;
  apiKey?: string;
  scraperId?: string;
  timeoutMs?: number;
  maxPages?: number;
  pageSize?: number;
};

export type CbreProviderHealth = Record<string, unknown> & {
  status: string;
  provider: "Parse CBRE";
  sourceVersion: string;
  scopeVersion: string;
};

export class CbreCoverageError extends Error {
  constructor(
    public readonly status: number | "configuration" | "network",
    message: string,
    public readonly metadata: {
      retryAfter?: string;
      resetAt?: string;
      providerStatus?: "stale_input" | "upstream_error" | "blocked" | "scraper_error";
    } = {},
  ) {
    super(message);
    this.name = "CbreCoverageError";
  }
}

function record(value: unknown): JsonObject | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as JsonObject
    : undefined;
}

function stringValue(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value !== "string") continue;
    const result = value.trim();
    if (result) return result;
  }
  return undefined;
}

function numberValue(...values: unknown[]): number | undefined {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim()) {
      const parsed = Number(value.replace(/,/g, ""));
      if (Number.isFinite(parsed)) return parsed;
    }
    const item = record(value);
    if (item) {
      const nested = numberValue(item.amount, item.value, item.number);
      if (nested !== undefined) return nested;
    }
  }
  return undefined;
}

function integerValue(...values: unknown[]): number | undefined {
  const value = numberValue(...values);
  return value === undefined ? undefined : Math.round(value);
}

function safeHttpUrl(value: unknown): string | undefined {
  const result = stringValue(value);
  if (!result) return undefined;
  try {
    const url = new URL(result);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function firstHttpUrl(...values: unknown[]): string | undefined {
  for (const value of values) {
    const url = safeHttpUrl(value);
    if (url) return url;
  }
  return undefined;
}

function firstImageUrl(...values: unknown[]): string | undefined {
  const candidates: unknown[] = [];
  const add = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(add);
      return;
    }
    const item = record(value);
    if (item) {
      add(item.url);
      add(item.image_url);
      add(item.imageUrl);
      add(item.thumbnail_url);
      add(item.thumbnailUrl);
      add(item.src);
      return;
    }
    candidates.push(value);
  };
  values.forEach(add);
  return firstHttpUrl(...candidates);
}

function arrayValue(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function apiUrl(scraperId: string, endpoint: string) {
  return `${CBRE_API_ORIGIN}/scraper/${encodeURIComponent(scraperId)}${endpoint}`;
}

function requestHeaders(apiKey: string) {
  return {
    Accept: "application/json",
    "X-API-Key": apiKey,
  };
}

function parseState(address: string): string | undefined {
  const match = address.match(/(?:,|\s)\s*([A-Z]{2})(?:\s+\d{5}(?:-\d{4})?)?(?:\s*,?\s*(?:USA|US))?\s*$/i);
  return match?.[1]?.toUpperCase();
}

function classForPropertyType(value?: string): CommercialCandidate["normalizedClass"] {
  const normalized = (value || "").toLowerCase();
  if (normalized === "industrial" || normalized === "flexindustrial") return "industrial";
  if (normalized === "land") return "land";
  if (["office", "retail", "specialpurpose"].includes(normalized)) return "commercial";
  return "unknown";
}

function areaValue(value: unknown): number | undefined {
  const item = record(value);
  return integerValue(
    value,
    item?.value,
    item?.amount,
    item?.square_feet,
    item?.squareFeet,
    item?.sqft,
    item?.size,
  );
}

function cbreAddress(value: unknown): string | undefined {
  const address = record(value);
  return stringValue(
    address?.formatted,
    [address?.line1, address?.line2, address?.city, address?.state, address?.postal_code]
      .filter(item => typeof item === "string" && item.trim())
      .join(", "),
    typeof value === "string" ? value : undefined,
  );
}

function cbreCoordinates(value: unknown): { latitude?: number; longitude?: number } {
  const coordinates = record(value);
  return {
    latitude: numberValue(coordinates?.latitude, coordinates?.lat),
    longitude: numberValue(coordinates?.longitude, coordinates?.lng, coordinates?.lon),
  };
}

function parkingCount(value: unknown): number | undefined {
  const parking = record(value);
  if (!parking) return integerValue(value);
  const external = integerValue(parking.external_spaces, parking.externalSpaces);
  const internal = integerValue(parking.internal_spaces, parking.internalSpaces);
  // Do not add distinct source-reported counts: without a source contract
  // they may be overlapping, and ratio is not a vehicle count.
  if (external !== undefined && internal === undefined) return external;
  if (internal !== undefined && external === undefined) return internal;
  return undefined;
}

function brokerNames(value: unknown): string[] {
  return arrayValue(value).flatMap(item => {
    const broker = record(item);
    const name = stringValue(
      broker?.name,
      broker?.full_name,
      [broker?.first_name, broker?.last_name]
        .filter(part => typeof part === "string" && part.trim())
        .join(" "),
    );
    return name ? [name] : [];
  });
}

function safeBrokers(value: unknown): Record<string, unknown>[] {
  return arrayValue(value).flatMap(item => {
    const broker = record(item);
    if (!broker) return [];
    const name = stringValue(
      broker.name,
      broker.full_name,
      [broker.first_name, broker.last_name]
        .filter(part => typeof part === "string" && part.trim())
        .join(" "),
    );
    const rawLicenses = broker.licenses ?? broker.license ?? broker.license_number;
    const licenses = (Array.isArray(rawLicenses) ? rawLicenses : rawLicenses == null ? [] : [rawLicenses])
      .map(license => {
        const item = record(license);
        return item
          ? {
              number: item.number ?? item.license_number ?? item.licenseNumber,
              state: item.state ?? item.license_state ?? item.licenseState,
            }
          : license;
      })
      .filter(value => typeof value === "string" || record(value));
    return [{
      ...(name ? { name } : {}),
      ...(stringValue(broker.brokerage_name, broker.brokerageName)
        ? { brokerage_name: stringValue(broker.brokerage_name, broker.brokerageName) }
        : {}),
      ...(safeHttpUrl(broker.brokerage_website ?? broker.brokerageWebsite)
        ? { brokerage_website: safeHttpUrl(broker.brokerage_website ?? broker.brokerageWebsite) }
        : {}),
      ...(licenses.length ? { licenses } : {}),
    }];
  });
}

/**
 * Keep source fields useful to the shared acquisition projection while
 * excluding contact emails/phones and unbounded source payloads.
 */
function safeProviderEvidence(listing: JsonObject, detail?: JsonObject): Record<string, unknown> {
  const detailListing = record(detail?.listing);
  const source = detail || listing;
  const field = (...keys: string[]) => {
    for (const key of keys) {
      if (source[key] != null) return source[key];
      if (detailListing?.[key] != null) return detailListing[key];
      if (listing[key] != null) return listing[key];
    }
    return undefined;
  };
  const brokers = brokerNames(
    source.brokers || source.agents || detailListing?.brokers || detailListing?.agents || listing.brokers || listing.agents,
  );
  const sourceBrokers = source.brokers || source.agents || detailListing?.brokers || detailListing?.agents;
  const detailBrokers = safeBrokers(sourceBrokers);
  const documentAvailability = (value: unknown): boolean | undefined =>
    typeof value === "boolean" ? value : Array.isArray(value) ? value.length > 0 : undefined;
  const brokerageName = stringValue(
    ...detailBrokers.map(item => item.brokerage_name),
    source.brokerage_name,
    source.brokerageName,
    typeof source.brokerage === "string" ? source.brokerage : undefined,
  );
  const brokerageWebsite = firstHttpUrl(
    ...detailBrokers.map(item => item.brokerage_website),
    source.brokerage_website,
    source.brokerageWebsite,
  );
  const reportedAreaConsistency = stringValue(
    field("site_area_consistency", "siteAreaConsistency"),
  );
  const detailRecord = detail ? {
    status: field("status"),
    askingPrice: field("asking_price", "askingPrice") ?? null,
    priceOnApplication: field("price_on_application", "priceOnApplication") ?? null,
    isUnpriced: numberValue(field("asking_price", "askingPrice")) === undefined ||
      (numberValue(field("asking_price", "askingPrice")) || 0) <= 0 ||
      field("price_on_application", "priceOnApplication") === true,
    buildingSqft: areaValue(field("building_area", "buildingArea", "building_sf")),
    lotSqft: areaValue(field("lot_area", "lotArea", "lot_sf")),
    thumbnailUrl: firstImageUrl(field("thumbnail_url", "thumbnailUrl", "primary_image_url", "primaryImageUrl"), field("photos", "images")),
    hasFlyer: documentAvailability(field("brochures", "brochure", "flyers", "flyer")),
    hasVideo: documentAvailability(field("videos", "video")),
    hasVirtualTour: documentAvailability(field("virtual_tour", "virtualTour", "virtual_tour_url", "virtualTourUrl")),
    propertyType: field("property_type", "propertyType"),
    propertySubtype: field("property_subtype", "propertySubtype"),
    transactionTypes: arrayValue(field("transaction_types", "transactionTypes")),
    brokers: detailBrokers.length ? detailBrokers : brokers,
    ...(brokerageName ? { brokerage_name: brokerageName } : {}),
    ...(brokerageWebsite ? { brokerage_website: brokerageWebsite } : {}),
    sourceUpdatedAt: field("last_updated", "lastUpdated", "source_last_updated"),
    listingUrl: safeHttpUrl(field("listing_url", "listingUrl", "url")),
    occupancy: field("occupancy", "occupancy_status", "occupancyStatus"),
    tenancy: field("tenancy", "tenancy_type", "tenancyType"),
    buildingsCount: field("buildings_count", "building_count", "buildingsCount", "number_of_buildings", "numberOfBuildings"),
    loadingDocks: field("loading_docks", "loadingDocks", "loading_doors", "loadingDoors"),
    dockHighDoors: field("dock_high_doors", "dockHighDoors", "dock_high_loading_doors"),
    buildingClass: field("building_class", "buildingClass", "class", "building_type", "buildingType"),
    yearBuilt: field("year_built", "yearBuilt"),
    yearRenovated: field("year_renovated", "yearRenovated", "renovated_year", "renovatedYear"),
    ownership: field("ownership", "ownership_type", "ownershipType"),
    groundLease: field("ground_lease", "groundlease", "groundLease"),
    parkingExternalSpaces: integerValue(
      record(field("parking"))?.external_spaces,
      record(field("parking"))?.externalSpaces,
    ),
    parkingInternalSpaces: integerValue(
      record(field("parking"))?.internal_spaces,
      record(field("parking"))?.internalSpaces,
    ),
    parkingRatio: numberValue(record(field("parking"))?.ratio),
    parkingRatioPer: numberValue(record(field("parking"))?.ratio_per, record(field("parking"))?.ratioPer),
  } : undefined;
  return {
    provider: "parse-cbre",
    operation: "search_properties(transaction_type=sale) + get_property_detail",
    sourceVersion: CBRE_SOURCE_VERSION,
    scopeVersion: CBRE_SEARCH_SCOPE_VERSION,
    transactionType: "sale",
    ...(reportedAreaConsistency === "consistent" ||
    reportedAreaConsistency === "inconsistent" ||
    reportedAreaConsistency === "unknown"
      ? { siteAreaConsistency: reportedAreaConsistency }
      : {}),
    searchSummary: {
      id: listing.listing_id,
      address: cbreAddress(listing.address),
      askingPrice: listing.asking_price ?? null,
      priceOnApplication: listing.price_on_application ?? null,
      isUnpriced: numberValue(listing.asking_price) === undefined ||
        (numberValue(listing.asking_price) || 0) <= 0 ||
        listing.price_on_application === true,
      propertyType: listing.property_type,
      propertySubtype: listing.property_subtype,
      transactionTypes: arrayValue(listing.transaction_types),
      thumbnailUrl: firstImageUrl(
        listing.thumbnail_url,
        listing.thumbnailUrl,
        listing.primary_image_url,
        listing.primaryImageUrl,
        listing.photos,
        listing.images,
      ),
      brokers,
      brokerageName: typeof listing.brokerage === "string" ? listing.brokerage : undefined,
      status: listing.status,
      sourceUpdatedAt: listing.last_updated ?? listing.source_last_updated,
      listingUrl: safeHttpUrl(listing.listing_url ?? listing.listingUrl ?? listing.url),
      parkingExternalSpaces: integerValue(
        record(listing.parking)?.external_spaces,
        record(listing.parking)?.externalSpaces,
      ),
      parkingInternalSpaces: integerValue(
        record(listing.parking)?.internal_spaces,
        record(listing.parking)?.internalSpaces,
      ),
      parkingRatio: numberValue(record(listing.parking)?.ratio),
      parkingRatioPer: numberValue(record(listing.parking)?.ratio_per, record(listing.parking)?.ratioPer),
      loadingDocks: numberValue(listing.loading_docks, listing.loadingDocks),
      dockHighDoors: numberValue(listing.loading_doors, listing.loadingDoors),
    },
    ...(detailRecord ? { detail: detailRecord, detailStatus: "fetched" } : { detailStatus: "not_requested" }),
  };
}

function normalizedListing(
  listing: JsonObject,
  detail?: JsonObject,
): CommercialCandidate | null {
  const detailListing = record(detail?.listing) || detail;
  const sourceId = stringValue(
    listing.listing_id,
    listing.listingId,
    detailListing?.listing_id,
    detailListing?.listingId,
    detail?.listing_id,
    detail?.listingId,
  );
  const address = cbreAddress(listing.address) || cbreAddress(detailListing?.address);
  if (!sourceId || !address) return null;
  const propertyType = stringValue(
    detailListing?.property_type,
    detailListing?.propertyType,
    listing.property_type,
    listing.propertyType,
  );
  const normalizedClass = classForPropertyType(propertyType);
  const sourceCoordinates = cbreCoordinates(detailListing?.coordinates || listing.coordinates);
  const coordinates = {
    latitude: numberValue(sourceCoordinates.latitude, detailListing?.latitude, listing.latitude),
    longitude: numberValue(sourceCoordinates.longitude, detailListing?.longitude, listing.longitude),
  };
  const askingPrice = numberValue(
    detailListing?.asking_price,
    detailListing?.askingPrice,
    listing.asking_price,
    listing.askingPrice,
  );
  const disclosedPrice = askingPrice !== undefined && askingPrice > 0 ? Math.round(askingPrice) : undefined;
  const detailArea = detailListing?.building_area ?? detailListing?.buildingArea;
  const listingArea = listing.building_area ?? listing.buildingArea;
  const detailLotArea = detailListing?.lot_area ?? detailListing?.lotArea;
  const listingLotArea = listing.lot_area ?? listing.lotArea;
  const listingUrl = safeHttpUrl(
    detailListing?.listing_url ?? detailListing?.listingUrl ?? detailListing?.url
      ?? listing.listing_url ?? listing.listingUrl ?? listing.url,
  );
  const freshnessAt = stringValue(
    detailListing?.last_updated,
    detailListing?.lastUpdated,
    detailListing?.source_last_updated,
    listing.last_updated,
    listing.lastUpdated,
    listing.source_last_updated,
  );
  return {
    source: "cbre",
    sourceId,
    address,
    latitude: coordinates.latitude,
    longitude: coordinates.longitude,
    rawPropertyType: propertyType,
    normalizedClass,
    askingPrice: disclosedPrice,
    buildingSqft: areaValue(detailArea) ?? areaValue(listingArea),
    lotSqft: areaValue(detailLotArea) ?? areaValue(listingLotArea),
    listingUrl,
    freshnessAt,
    unitCount: integerValue(detailListing?.unit_count, detailListing?.unitCount, listing.unit_count, listing.unitCount),
    parking: parkingCount(detailListing?.parking ?? listing.parking),
    parcelId: stringValue(detailListing?.parcel_id, detailListing?.parcelId, listing.parcel_id, listing.parcelId),
    zoning: stringValue(detailListing?.zoning, listing.zoning),
    providerEvidence: safeProviderEvidence(listing, detail),
    transactionType: "sale",
    raw: {
      search: listing,
      ...(detail ? { detail } : {}),
    },
  };
}

function payloadData(payload: unknown): JsonObject {
  const root = record(payload);
  return record(root?.data) || root || {};
}

async function requestJson(
  endpoint: string,
  params: Record<string, string>,
  input: { apiKey: string; scraperId: string; timeoutMs: number },
): Promise<unknown> {
  const url = new URL(apiUrl(input.scraperId, endpoint));
  url.search = new URLSearchParams(params).toString();
  let response: Response;
  try {
    response = await fetch(url, {
      headers: requestHeaders(input.apiKey),
      signal: AbortSignal.timeout(input.timeoutMs),
      redirect: "error",
    });
  } catch {
    throw new CbreCoverageError("network", `Parse CBRE ${endpoint} request failed`);
  }
  if (!response.ok) {
    const message = (await response.text().catch(() => "")) || `Parse CBRE request failed (${response.status})`;
    const providerStatus = /\bstale_input\b/i.test(message) || response.status === 422
      ? "stale_input" as const
      : /\bupstream_error\b/i.test(message) || response.status === 502
        ? "upstream_error" as const
        : /\bblocked\b|\bantibot\b/i.test(message) || response.status === 503
          ? "blocked" as const
          : response.status >= 500
            ? "scraper_error" as const
            : undefined;
    throw new CbreCoverageError(
      response.status,
      message,
      {
        retryAfter: response.headers.get("retry-after") || undefined,
        resetAt: response.headers.get("x-ratelimit-reset") || undefined,
        providerStatus,
      },
    );
  }
  try {
    const payload = await response.json();
    const envelope = record(payload);
    if (envelope?.status && envelope.status !== "success") {
      const message = stringValue(envelope.message, envelope.error, envelope.detail)
        || `Parse CBRE ${endpoint} did not return success`;
      const providerStatus = ["stale_input", "upstream_error", "blocked", "scraper_error"].includes(String(envelope.status))
        ? envelope.status as "stale_input" | "upstream_error" | "blocked" | "scraper_error"
        : undefined;
      throw new CbreCoverageError(
        /\b(?:api key|unauthorized|not authorized|authentication|subscription|account)\b/i.test(message)
          ? "configuration"
          : "network",
        message,
        providerStatus ? { providerStatus } : {},
      );
    }
    return payload;
  } catch (error) {
    if (error instanceof CbreCoverageError) throw error;
    throw new CbreCoverageError("network", `Parse CBRE ${endpoint} returned invalid JSON`);
  }
}

export async function searchCbreCommercial(input: CbreSearchInput): Promise<{
  candidates: CommercialCandidate[];
  health: CbreProviderHealth;
}> {
  if (!Number.isFinite(input.latitude) || !Number.isFinite(input.longitude) ||
      !Number.isFinite(input.radiusMiles) || input.radiusMiles <= 0 ||
      !Number.isFinite(input.maxPrice) || input.maxPrice <= 0) {
    throw new CbreCoverageError("configuration", "Parse CBRE search requires finite anchor, radius, and budget values");
  }
  const apiKey = input.apiKey || process.env.PARSE_API_KEY;
  if (!apiKey) throw new CbreCoverageError("configuration", "PARSE_API_KEY is not configured");
  const scraperId = input.scraperId || CBRE_SCRAPER_ID;
  const maxPages = Math.min(CBRE_MAX_SEARCH_PAGES, Math.max(1, input.maxPages ?? CBRE_MAX_SEARCH_PAGES));
  const pageSize = Math.min(100, Math.max(1, input.pageSize ?? 100));
  const state = input.state?.trim().toUpperCase();
  const bbox = crexiBoundingBox(input.latitude, input.longitude, input.radiusMiles);
  const records: JsonObject[] = [];
  const seen = new Set<string>();
  let pagesRequested = 0;
  let pagesAvailable = 1;
  let providerTotal = 0;
  let truncated = false;
  for (let page = 1; page <= maxPages; page++) {
    const payload = await requestJson("/search_properties", {
      bbox: `${bbox.min_lat},${bbox.min_lng},${bbox.max_lat},${bbox.max_lng}`,
      page: String(page),
      page_size: String(pageSize),
      sort: "desc(Common.LastUpdated)",
      ...(state ? { state } : {}),
      property_types: CBRE_PROPERTY_TYPES.join(","),
      include_unpriced: "true",
      max_price: String(input.maxPrice),
      transaction_type: "sale",
    }, { apiKey, scraperId, timeoutMs: input.timeoutMs ?? 30_000 });
    const data = payloadData(payload);
    if (!Array.isArray(data.listings)) {
      throw new CbreCoverageError("network", "Parse CBRE search_properties returned an invalid listing page");
    }
    const pageListings = arrayValue(data.listings).map(record).filter((item): item is JsonObject => Boolean(item));
    pagesRequested++;
    providerTotal = numberValue(data.total_matches, data.totalMatches, data.total_count, providerTotal) || providerTotal;
    pagesAvailable = numberValue(data.total_pages, data.totalPages) || pagesAvailable;
    for (const item of pageListings) {
      const id = stringValue(item.listing_id, item.listingId);
      const transactionTypes = arrayValue(item.transaction_types ?? item.transactionTypes)
        .map(value => typeof value === "string" ? value.toLowerCase() : "")
        .filter(Boolean);
      // The structured transaction_types field is authoritative. A CBRE
      // canonical URL may still contain /for-lease for a sale listing.
      if (transactionTypes.length > 0 && !transactionTypes.includes("sale")) continue;
      if (id && !seen.has(id)) {
        seen.add(id);
        records.push(item);
      }
    }
    const hasMore = data.has_more === true || data.hasMore === true;
    truncated = data.truncated === true || (hasMore && page === maxPages);
    if (!hasMore || page >= maxPages) break;
  }
  const candidates = records
    .map(item => normalizedListing(item))
    .filter((item): item is CommercialCandidate => Boolean(item));
  const exhaustive = !truncated && pagesAvailable <= pagesRequested;
  return {
    candidates,
    health: {
      status: "fresh",
      provider: "Parse CBRE",
      sourceVersion: CBRE_SOURCE_VERSION,
      scopeVersion: CBRE_SEARCH_SCOPE_VERSION,
      operation: "search_properties",
      scraperId,
      discoveryProvenance: {
        mode: "live",
        adapter: "parse-cbre-search_properties",
        scraperId,
      },
      transactionType: "sale",
      propertyTypes: [...CBRE_PROPERTY_TYPES],
      state: state || undefined,
      bbox,
      pagesRequested,
      pagesAvailable,
      providerTotal,
      fetched: records.length,
      fetchedCount: records.length,
      normalized: candidates.length,
      totalCount: providerTotal,
      includeUnpriced: true,
      maxPrice: input.maxPrice,
      message: truncated
        ? `Search results were bounded at ${maxPages} pages; later pages were not requested.`
        : undefined,
      truncated,
      coverage: {
        status: exhaustive ? "complete" : "partial",
        exhaustive,
        pagesRequested,
        pagesAvailable,
        providerTotal,
      },
    },
  };
}

export async function getCbrePropertyDetail(input: {
  propertyId: string;
  apiKey?: string;
  scraperId?: string;
  timeoutMs?: number;
}): Promise<JsonObject> {
  const apiKey = input.apiKey || process.env.PARSE_API_KEY;
  if (!apiKey) throw new CbreCoverageError("configuration", "PARSE_API_KEY is not configured");
  if (!input.propertyId.trim()) throw new CbreCoverageError("configuration", "CBRE property_id is required");
  const payload = await requestJson("/get_property_detail", { property_id: input.propertyId }, {
    apiKey,
    scraperId: input.scraperId || CBRE_SCRAPER_ID,
    timeoutMs: input.timeoutMs ?? 45_000,
  });
  return payloadData(payload);
}

export async function enrichCbreCandidates(
  candidates: CommercialCandidate[],
  input: Omit<CbreSearchInput, "latitude" | "longitude" | "radiusMiles" | "maxPrice"> & { maxDetails?: number },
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
  const maxDetails = Math.min(CBRE_MAX_DETAIL_REQUESTS, Math.max(0, input.maxDetails ?? CBRE_MAX_DETAIL_REQUESTS));
  const eligible = candidates.slice(0, maxDetails);
  let detailRequested = 0;
  let detailSucceeded = 0;
  let detailFailed = 0;
  const detailWarnings: string[] = [];
  let halted = false;
  let haltReason: string | undefined;
  let haltStatus: number | "configuration" | "network" | undefined;
  const enriched: CommercialCandidate[] = [];
  for (const candidate of candidates) {
    if (!eligible.includes(candidate)) {
      enriched.push(candidate);
      continue;
    }
    try {
      detailRequested++;
      const detail = await getCbrePropertyDetail({
        propertyId: candidate.sourceId,
        apiKey: input.apiKey,
        scraperId: input.scraperId,
        timeoutMs: input.timeoutMs,
      });
      const normalized = normalizedListing(
        candidate.raw.search && typeof candidate.raw.search === "object"
          ? candidate.raw.search as JsonObject
          : candidate.raw,
        detail,
      );
      if (normalized) {
        enriched.push(normalized);
        detailSucceeded++;
      } else {
        enriched.push(candidate);
        detailFailed++;
        detailWarnings.push(`${candidate.sourceId}: detail could not be normalized`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "CBRE detail unavailable";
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
      const status = error instanceof CbreCoverageError ? error.status : undefined;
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
        break;
      }
    }
  }
  if (halted) {
    const stopIndex = enriched.length;
    for (let index = stopIndex; index < candidates.length; index++) enriched.push(candidates[index]);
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

export function cbreStateFromAddress(address: string): string | undefined {
  return parseState(address);
}
