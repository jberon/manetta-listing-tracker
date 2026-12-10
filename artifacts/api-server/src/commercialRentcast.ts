import { COMMERCIAL_CLASSES } from "@workspace/db";

export type CommercialCandidate = {
  source: string;
  sourceId: string;
  address: string;
  latitude?: number;
  longitude?: number;
  rawPropertyType?: string;
  normalizedClass: typeof COMMERCIAL_CLASSES[number] | "unknown";
  askingPrice?: number;
  buildingSqft?: number;
  lotSqft?: number;
  listingUrl?: string;
  freshnessAt?: string;
  unitCount?: number;
  parking?: number;
  parcelId?: string;
  zoning?: string;
  landUse?: string;
  providerEvidence?: Record<string, unknown>;
  transactionType?: "sale" | "lease";
  leaseRate?: number;
  leaseRateUnit?: string;
  leaseTerm?: string;
  raw: Record<string, unknown>;
};

export function commercialCandidateStorageValues(candidate: CommercialCandidate) {
  const freshnessAt = candidate.freshnessAt ? new Date(candidate.freshnessAt) : null;
  return {
    source: candidate.source,
    sourceId: candidate.sourceId,
    address: candidate.address,
    latitude: candidate.latitude ?? null,
    longitude: candidate.longitude ?? null,
    rawPropertyType: candidate.rawPropertyType ?? null,
    normalizedClass: candidate.normalizedClass,
    askingPrice: candidate.askingPrice ?? null,
    buildingSqft: candidate.buildingSqft ?? null,
    lotSqft: candidate.lotSqft ?? null,
    listingUrl: candidate.listingUrl ?? null,
    freshnessAt: freshnessAt && !Number.isNaN(freshnessAt.getTime()) ? freshnessAt : null,
    unitCount: candidate.unitCount ?? null,
    parking: candidate.parking ?? null,
    parcelId: candidate.parcelId ?? null,
    zoning: candidate.zoning ?? null,
    providerEvidence: candidate.providerEvidence ?? null,
    raw: candidate as unknown as Record<string, unknown>,
  };
}

export class RentCastCoverageError extends Error {
  constructor(
    public readonly status: number | "configuration" | "network",
    message: string,
    public readonly metadata: { retryAfter?: string; resetAt?: string } = {},
  ) {
    super(message);
    this.name = "RentCastCoverageError";
  }
}

export function assertInventoryProviderSucceeded(
  rentcastSucceeded: boolean,
  realtorSucceeded: boolean,
  loopnetSucceeded = false,
): void {
  if (!rentcastSucceeded && !realtorSucceeded && !loopnetSucceeded) {
    throw Object.assign(
      new Error("All inventory providers failed; the prior completed results remain available"),
      { statusCode: 503 },
    );
  }
}

function normalizeClass(type?: string): CommercialCandidate["normalizedClass"] {
  const value = (type || "").toLowerCase();
  if (value.includes("industrial") || value.includes("warehouse") || value.includes("manufactur")) return "industrial";
  if (value.includes("mixed")) return "mixed-use";
  if (value.includes("multi") || value.includes("duplex") || value.includes("triplex") || value.includes("fourplex")) return "multi-family";
  if (value.includes("land") || value.includes("lot") || value.includes("vacant")) return "land";
  if (value.includes("commercial") || value.includes("office") || value.includes("retail")) return "commercial";
  return "unknown";
}

export function normalizeRentCastCommercial(raw: Record<string, unknown>): CommercialCandidate | null {
  const sourceId = String(raw.id || raw.mlsNumber || "");
  const address = String(raw.formattedAddress || raw.addressLine1 || "");
  if (!sourceId || !address) return null;
  const price = typeof raw.price === "number" ? raw.price : undefined;
  return {
    source: "rentcast",
    sourceId,
    address,
    latitude: typeof raw.latitude === "number" ? raw.latitude : undefined,
    longitude: typeof raw.longitude === "number" ? raw.longitude : undefined,
    rawPropertyType: typeof raw.propertyType === "string" ? raw.propertyType : undefined,
    normalizedClass: normalizeClass(typeof raw.propertyType === "string" ? raw.propertyType : undefined),
    askingPrice: price,
    buildingSqft: typeof raw.squareFootage === "number" ? raw.squareFootage : undefined,
    lotSqft: typeof raw.lotSize === "number" ? raw.lotSize : undefined,
    listingUrl: typeof raw.listingUrl === "string" ? raw.listingUrl : undefined,
    freshnessAt: typeof raw.lastSeenDate === "string" ? raw.lastSeenDate : typeof raw.listedDate === "string" ? raw.listedDate : undefined,
    unitCount: typeof raw.units === "number" ? raw.units : undefined,
    parking: typeof raw.parkingSpaces === "number" ? raw.parkingSpaces : undefined,
    parcelId: typeof raw.parcelId === "string" ? raw.parcelId : undefined,
    zoning: typeof raw.zoning === "string" ? raw.zoning : undefined,
    landUse: typeof raw.landUse === "string" ? raw.landUse : typeof raw.propertyUse === "string" ? raw.propertyUse : undefined,
    providerEvidence: {
      provider: "rentcast",
      rawPropertyType: raw.propertyType,
      zoning: typeof raw.zoning === "string" ? raw.zoning : undefined,
      landUse: typeof raw.landUse === "string" ? raw.landUse : typeof raw.propertyUse === "string" ? raw.propertyUse : undefined,
    },
    raw,
  };
}

export async function searchRentCastCommercial(input: {
  latitude: number;
  longitude: number;
  radiusMiles: number;
  apiKey?: string;
  timeoutMs?: number;
  includeResidentialFallbacks?: boolean;
}): Promise<CommercialCandidate[]> {
  const apiKey = input.apiKey || process.env.RENTCAST_API_KEY;
  if (!apiKey) throw new RentCastCoverageError("configuration", "RentCast API key is not configured");
  const limit = 500;
  const records: Record<string, unknown>[] = [];
  const propertyTypes = input.includeResidentialFallbacks === false
    ? ["Commercial", "Land"]
    : ["Commercial", "Land", "Multi-Family"];
  for (const propertyType of propertyTypes) {
    for (let page = 0; page < 4; page++) {
      const params = new URLSearchParams({
        latitude: String(input.latitude),
        longitude: String(input.longitude),
        radius: String(input.radiusMiles),
        status: "Active",
        propertyType,
        limit: String(limit),
        offset: String(page * limit),
      });
      let response: Response;
      try {
        response = await fetch(`https://api.rentcast.io/v1/listings/sale?${params}`, {
          headers: { Accept: "application/json", "X-Api-Key": apiKey },
          signal: AbortSignal.timeout(input.timeoutMs ?? 12000),
        });
      } catch {
        throw new RentCastCoverageError("network", "RentCast query failed");
      }
      if (!response.ok) {
        const body = await response.text().catch(() => "");
        const message = body || (response.status === 403
          ? "RentCast subscription is inactive or not authorized for commercial coverage (403)"
          : `RentCast commercial coverage unavailable (${response.status})`);
        throw new RentCastCoverageError(response.status, message, {
          retryAfter: response.headers.get("retry-after") || undefined,
          resetAt: response.headers.get("x-ratelimit-reset") || undefined,
        });
      }
      const payload: unknown = await response.json();
      if (!Array.isArray(payload)) throw new RentCastCoverageError("network", "RentCast returned an invalid listing payload");
      const knownIds = new Set(records.map(record => String(record.id || record.mlsNumber || "")).filter(Boolean));
      const newRecords = (payload as Record<string, unknown>[]).filter(
        record => !knownIds.has(String(record.id || record.mlsNumber || "")),
      );
      records.push(...newRecords);
      if (payload.length > 0 && newRecords.length === 0) break;
      if (payload.length < limit) break;
      if (page === 3) throw new RentCastCoverageError("network", `RentCast ${propertyType} coverage exceeded the pagination limit`);
    }
  }
  const normalized = records.map(normalizeRentCastCommercial).filter((item): item is CommercialCandidate => item !== null);
  return Array.from(new Map(normalized.map((item) => [item.sourceId, item])).values());
}
