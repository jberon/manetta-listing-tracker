import type { CommercialCandidate } from "./commercialRentcast";
import { RentCastCoverageError } from "./commercialRentcast";

const LOOPNET_HOST = "loopnet-api.p.rapidapi.com";
const LOOPNET_SALE_ENDPOINT = `https://${LOOPNET_HOST}/loopnet/v2/sale/searchByAddress`;

/**
 * This is intentionally a provider-contract version rather than a generic
 * provider name.  A prior LoopNet lease response must never be reused as sale
 * inventory after the sale operation was enabled.
 */
export const LOOPNET_SALE_SOURCE_VERSION = "loopnet-sale-search-by-address-v1";
export const LOOPNET_SALE_MAX_QUERIES = 5;

export type LoopnetSaleAddressQuery = {
  country: "US";
  state: string | null;
  city: string | null;
  county: string | null;
  zipCode: string | null;
};

/**
 * The first query is deliberately the buyer's exact locality. The bounded
 * defaults below add only explicitly verified nearby municipality/ZIP pairs;
 * the service reports this as bounded scope.
 */
export const MIDLAND_PARK_SALE_QUERY: LoopnetSaleAddressQuery = {
  country: "US",
  state: "NJ",
  city: "Midland Park",
  county: null,
  zipCode: "07432",
};

/**
 * Bounded, verified municipality/ZIP coverage around Midland Park. These are
 * address queries, not the former internal zipCodeId operation. The buyer
 * service still applies its seven-mile straight-line/OSRM filters and reports
 * this as bounded coverage rather than claiming every property in the radius.
 */
export const LOOPNET_SALE_COVERAGE_QUERIES: LoopnetSaleAddressQuery[] = [
  MIDLAND_PARK_SALE_QUERY,
  { country: "US", state: "NJ", city: "Ridgewood", county: null, zipCode: "07450" },
  { country: "US", state: "NJ", city: "Waldwick", county: null, zipCode: "07463" },
  { country: "US", state: "NJ", city: "Wyckoff", county: null, zipCode: "07481" },
  { country: "US", state: "NJ", city: "Fair Lawn", county: null, zipCode: "07410" },
];

type Coordinate = [number, number];

function numberValue(...values: unknown[]): number | undefined {
  const value = values.find(item => typeof item === "number" && Number.isFinite(item));
  return typeof value === "number" ? value : undefined;
}

function stringValue(...values: unknown[]): string | undefined {
  const value = values.find(item => typeof item === "string" && item.trim());
  return typeof value === "string" ? value.trim() : undefined;
}

function identifierValue(...values: unknown[]): string | undefined {
  const value = values.find(item =>
    (typeof item === "string" && item.trim()) ||
    (typeof item === "number" && Number.isFinite(item)),
  );
  return value === undefined ? undefined : String(value).trim();
}

function safeListingUrl(value: string | undefined, listingId: string): string {
  if (value) {
    try {
      const url = new URL(value);
      if (url.protocol === "https:" && (url.hostname === "loopnet.com" || url.hostname.endsWith(".loopnet.com"))) {
        return url.toString();
      }
    } catch {
      // Fall through to the canonical provider URL.
    }
  }
  return `https://www.loopnet.com/Listing/${encodeURIComponent(listingId)}/`;
}

function coordinatesOf(raw: Record<string, unknown>): Coordinate | undefined {
  const coordinates = raw.coordinations;
  if (Array.isArray(coordinates) && Array.isArray(coordinates[0])) {
    const [longitude, latitude] = coordinates[0];
    if (
      typeof longitude === "number" &&
      Number.isFinite(longitude) &&
      typeof latitude === "number" &&
      Number.isFinite(latitude)
    ) {
      return [longitude, latitude];
    }
  }
  const longitude = numberValue(raw.longitude, raw.lon);
  const latitude = numberValue(raw.latitude, raw.lat);
  return longitude !== undefined && latitude !== undefined
    ? [longitude, latitude]
    : undefined;
}

function normalizeClass(propertyType?: string): CommercialCandidate["normalizedClass"] {
  const value = (propertyType || "").toLowerCase();
  if (value.includes("industrial") || value.includes("warehouse") || value.includes("manufactur")) return "industrial";
  if (value.includes("mixed")) return "mixed-use";
  if (value.includes("land") || value.includes("lot") || value.includes("vacant")) return "land";
  if (value.includes("multi") || value.includes("residential") || value.includes("apartment")) return "multi-family";
  if (value.includes("office") || value.includes("retail") || value.includes("commercial")) return "commercial";
  return "unknown";
}

/**
 * The verified sale operation currently returns compact listing identifiers
 * and coordinates.  Missing property facts remain unknown; in particular,
 * this normalizer never turns a listing id into an address or a price.
 */
export function normalizeLoopnetSale(
  raw: Record<string, unknown>,
  query: LoopnetSaleAddressQuery = MIDLAND_PARK_SALE_QUERY,
): CommercialCandidate | null {
  const listingId = identifierValue(raw.listingId, raw.listingID, raw.id);
  if (!listingId) return null;
  const coordinates = coordinatesOf(raw);
  const address = stringValue(raw.address, raw.formattedAddress, raw.propertyAddress, raw.title);
  const propertyType = stringValue(
    raw.propertyType,
    raw.property_type,
    raw.assetType,
    raw.asset_type,
    raw.category,
  );
  const askingPrice = numberValue(
    raw.askingPrice,
    raw.asking_price,
    raw.listPrice,
    raw.list_price,
    raw.price,
  );
  const buildingSqft = numberValue(raw.buildingSqft, raw.building_sqft, raw.squareFootage, raw.square_footage);
  const lotSqft = numberValue(raw.lotSqft, raw.lot_sqft, raw.lotSize, raw.lot_size);
  const unitCount = numberValue(raw.unitCount, raw.unit_count, raw.units);
  const listingUrl = safeListingUrl(
    stringValue(raw.listingUrl, raw.listing_url, raw.href, raw.permalink),
    listingId,
  );
  const freshnessAt = stringValue(raw.updatedAt, raw.updated_at, raw.lastUpdated, raw.last_updated);
  const providerEvidence: Record<string, unknown> = {
    provider: "loopnet",
    operation: "v2/sale/searchByAddress",
    sourceVersion: LOOPNET_SALE_SOURCE_VERSION,
    transactionType: "sale",
    query,
    rawPropertyType: propertyType,
    compactRecord: !address && askingPrice === undefined && propertyType === undefined,
    sourceUrl: listingUrl,
  };

  return {
    source: "loopnet",
    sourceId: listingId,
    // Compact records do not contain an address. Keep the listing visibly
    // location-only rather than fabricating a street address.
    address: address || `LoopNet listing ${listingId} (location only)`,
    latitude: coordinates?.[1],
    longitude: coordinates?.[0],
    rawPropertyType: propertyType,
    normalizedClass: normalizeClass(propertyType),
    askingPrice,
    buildingSqft,
    lotSqft,
    listingUrl,
    freshnessAt,
    unitCount,
    parking: numberValue(raw.parking, raw.parkingSpaces, raw.parking_spaces),
    parcelId: stringValue(raw.parcelId, raw.parcel_id),
    zoning: stringValue(raw.zoning),
    landUse: stringValue(raw.landUse, raw.land_use, raw.propertyUse, raw.property_use),
    providerEvidence,
    transactionType: "sale",
    raw,
  };
}

export type LoopnetSaleSearchInput = {
  query: LoopnetSaleAddressQuery;
  page?: number;
  apiKey?: string;
  timeoutMs?: number;
};

/**
 * The address operation has a documented, stable request shape. Do not add
 * fields or silently turn a postal ZIP into an internal location id.
 */
export async function searchLoopnetCommercialSale(
  input: LoopnetSaleSearchInput,
): Promise<CommercialCandidate[]> {
  const apiKey = input.apiKey || process.env.RAPIDAPI_KEY;
  if (!apiKey) {
    throw new RentCastCoverageError("configuration", "LoopNet sale search unavailable: RAPIDAPI_KEY is not configured");
  }
  const query = input.query;
  if (
    !query ||
    query.country !== "US" ||
    (query.state !== null && typeof query.state !== "string") ||
    (query.city !== null && typeof query.city !== "string") ||
    (query.county !== null && typeof query.county !== "string") ||
    (query.zipCode !== null && typeof query.zipCode !== "string")
  ) {
    throw new RentCastCoverageError("configuration", "LoopNet sale search requires a verified US address query");
  }
  const page = input.page ?? 1;
  if (!Number.isInteger(page) || page < 1 || page > 5) {
    throw new RentCastCoverageError("configuration", "LoopNet sale search page must be an integer from 1 through 5");
  }

  let response: Response;
  try {
    response = await fetch(LOOPNET_SALE_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-RapidAPI-Key": apiKey,
        "X-RapidAPI-Host": LOOPNET_HOST,
      },
      body: JSON.stringify({
        country: query.country,
        state: query.state,
        city: query.city,
        county: query.county,
        zipCode: query.zipCode,
        page,
      }),
      signal: AbortSignal.timeout(input.timeoutMs ?? 12000),
    });
  } catch {
    throw new RentCastCoverageError("network", "LoopNet sale provider request failed");
  }

  if (!response.ok) {
    const body = (await response.text().catch(() => "")).slice(0, 500);
    throw new RentCastCoverageError(
      response.status,
      body || `LoopNet sale provider unavailable (${response.status})`,
      {
        retryAfter: response.headers.get("retry-after") || undefined,
        resetAt: response.headers.get("x-ratelimit-requests-reset") ||
          response.headers.get("x-ratelimit-reset") || undefined,
      },
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new RentCastCoverageError("network", "LoopNet returned an invalid sale payload");
  }
  if (!payload || typeof payload !== "object") {
    throw new RentCastCoverageError("network", "LoopNet returned an invalid sale payload");
  }
  const body = payload as { status?: unknown; message?: unknown; data?: unknown };
  if (body.status && body.status !== "success") {
    throw new RentCastCoverageError(
      /\b(subscription|not subscribed|inactive|billing|unauthorized|not authorized)\b/i.test(String(body.message || ""))
        ? "configuration"
        : "network",
      typeof body.message === "string"
        ? `LoopNet sale provider response: ${body.message}`
        : "LoopNet sale provider did not return success",
    );
  }
  if (!Array.isArray(body.data)) {
    throw new RentCastCoverageError("network", "LoopNet returned an invalid sale listing payload");
  }

  const listings = body.data.flatMap(record => {
    if (!record || typeof record !== "object") return [];
    const group = record as Record<string, unknown>;
    if (!Array.isArray(group.listings)) return [group];
    return group.listings.filter((listing): listing is Record<string, unknown> =>
      Boolean(listing && typeof listing === "object"),
    );
  });
  return listings
    .map(record => normalizeLoopnetSale(record, query))
    .filter((candidate): candidate is CommercialCandidate => candidate !== null);
}

export const loopnetSaleEndpointForTests = LOOPNET_SALE_ENDPOINT;