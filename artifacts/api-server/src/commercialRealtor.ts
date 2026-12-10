import type { CommercialCandidate } from "./commercialRentcast";
import { RentCastCoverageError } from "./commercialRentcast";
import { classifyProviderFailure } from "./providerRefreshPolicy";

function normalizeType(type?: string): CommercialCandidate["normalizedClass"] {
  const s = (type || "").toLowerCase();
  if (s.includes("land") || s.includes("lot")) return "land";
  if (s.includes("multi") || s.includes("duplex") || s.includes("triplex")) return "multi-family";
  if (s.includes("industrial") || s.includes("warehouse")) return "industrial";
  if (s.includes("mixed")) return "mixed-use";
  if (s.includes("commercial") || s.includes("office") || s.includes("retail")) return "commercial";
  return "unknown";
}
export function normalizeRealtorCommercial(raw: Record<string, unknown>): CommercialCandidate | null {
  const location = raw.location as {
    address?: {
      line?: unknown;
      coordinate?: { lat?: unknown; lon?: unknown };
    };
  } | undefined;
  const address = location?.address || {};
  const id = String(raw.property_id || raw.listing_id || "");
  if (!id || !address.line) return null;
  const description = raw.description as {
    type?: unknown;
    sqft?: unknown;
    lot_sqft?: unknown;
    units?: unknown;
    garage?: unknown;
    zoning?: unknown;
    land_use?: unknown;
  } | undefined;
  const taxRecord = raw.tax_record as { parcel_id?: unknown } | undefined;
  return {
    source: "realtor",
    sourceId: id,
    address: String(address.line),
    latitude: typeof address.coordinate?.lat === "number" ? address.coordinate.lat : undefined,
    longitude: typeof address.coordinate?.lon === "number" ? address.coordinate.lon : undefined,
    rawPropertyType: typeof description?.type === "string" ? description.type : undefined,
    normalizedClass: normalizeType(typeof description?.type === "string" ? description.type : undefined),
    askingPrice: typeof raw.list_price === "number" ? raw.list_price : undefined,
    buildingSqft: typeof description?.sqft === "number" ? description.sqft : undefined,
    lotSqft: typeof description?.lot_sqft === "number" ? description.lot_sqft : undefined,
    listingUrl: typeof raw.href === "string" ? raw.href : typeof raw.permalink === "string" ? raw.permalink : undefined,
    freshnessAt: typeof raw.last_update_date === "string" ? raw.last_update_date : typeof raw.list_date === "string" ? raw.list_date : undefined,
    unitCount: typeof description?.units === "number"
      ? description.units
      : typeof raw.units === "number" ? raw.units : undefined,
    parking: typeof description?.garage === "number"
      ? description.garage
      : typeof raw.parking_garage === "number" ? raw.parking_garage : undefined,
    parcelId: typeof raw.parcel_id === "string"
      ? raw.parcel_id
      : typeof taxRecord?.parcel_id === "string" ? taxRecord.parcel_id : undefined,
    zoning: typeof raw.zoning === "string" ? raw.zoning : typeof description?.zoning === "string" ? description.zoning : undefined,
    landUse: typeof raw.land_use === "string" ? raw.land_use : typeof description?.land_use === "string" ? description.land_use : undefined,
    providerEvidence: {
      provider: "realtor",
      rawPropertyType: description?.type,
      zoning: typeof raw.zoning === "string" ? raw.zoning : description?.zoning,
      landUse: typeof raw.land_use === "string" ? raw.land_use : description?.land_use,
    },
    raw,
  };
}
export async function searchRealtorCommercial(input: { city: string; state: string; apiKey?: string; timeoutMs?: number; includeResidentialFallbacks?: boolean }) {
  const key = input.apiKey || process.env.RAPIDAPI_KEY;
  if (!key) throw new RentCastCoverageError("configuration", "RAPIDAPI_KEY is not configured");
  if (!input.city || !input.state) {
    throw new RentCastCoverageError("configuration", "Realtor search requires a city and state");
  }
  const limit = 200;
  const records: Record<string, unknown>[] = [];
  for (let page = 0; page < 5; page++) {
    let response: Response;
    try {
      response = await fetch("https://realty-in-us.p.rapidapi.com/properties/v3/list", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-RapidAPI-Key": key,
          "X-RapidAPI-Host": "realty-in-us.p.rapidapi.com",
        },
        body: JSON.stringify({
          limit,
          offset: page * limit,
          city: input.city,
          state_code: input.state,
          status: ["for_sale"],
          type: input.includeResidentialFallbacks === false
            ? ["commercial", "industrial", "mixed_use", "land"]
            : ["commercial", "industrial", "mixed_use", "land", "multi_family"],
          sort: { direction: "desc", field: "list_date" },
        }),
        signal: AbortSignal.timeout(input.timeoutMs ?? 12000),
      });
    } catch { throw new RentCastCoverageError("network", "Realtor provider request failed"); }
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new RentCastCoverageError(
        response.status,
        body || `Realtor provider unavailable (${response.status})`,
        {
          retryAfter: response.headers.get("retry-after") || undefined,
          resetAt: response.headers.get("x-ratelimit-requests-reset") || response.headers.get("x-ratelimit-reset") || undefined,
        },
      );
    }
    const payload: any = await response.json();
    if (
      (Array.isArray(payload?.errors) && payload.errors.length > 0) ||
      (payload?.errors != null && !Array.isArray(payload.errors))
    ) {
      throw new RentCastCoverageError("network", "Realtor returned an application error");
    }
    const pageRecords = payload?.data?.home_search?.results ?? payload?.data?.results;
    if (!Array.isArray(pageRecords)) throw new RentCastCoverageError("network", "Realtor returned invalid listing payload");
    const knownIds = new Set(records.map(record => String(record.property_id || record.listing_id || "")).filter(Boolean));
    const newRecords = pageRecords.filter(
      (record: Record<string, unknown>) => !knownIds.has(String(record.property_id || record.listing_id || "")),
    );
    records.push(...newRecords);
    if (pageRecords.length > 0 && newRecords.length === 0) break;
    if (pageRecords.length < limit) break;
    if (page === 4) throw new RentCastCoverageError("network", "Realtor result coverage exceeded the pagination limit");
  }
  return records.map(normalizeRealtorCommercial).filter((x: CommercialCandidate | null): x is CommercialCandidate => !!x);
}

const areaCache = new Map<string, { expiresAt: number; candidates: CommercialCandidate[] }>();

export async function searchRealtorCommercialArea(input: {
  cities: string[];
  state: string;
  apiKey?: string;
  timeoutMs?: number;
  concurrency?: number;
  includeResidentialFallbacks?: boolean;
}) {
  const cities = Array.from(new Set(input.cities.map((city) => city.trim()).filter(Boolean)));
  const candidates: CommercialCandidate[] = [];
  const failedCities: string[] = [];
  let next = 0;
  let successfulCities = 0;
  const failures: unknown[] = [];
  let terminalFailure: unknown;
  const worker = async () => {
    while (next < cities.length && terminalFailure === undefined) {
      const city = cities[next++];
      const cacheKey = `${input.state.toUpperCase()}:${city.toLowerCase()}:residential-${input.includeResidentialFallbacks !== false}`;
      const cached = areaCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        candidates.push(...cached.candidates);
        successfulCities++;
        continue;
      }
      try {
        let cityCandidates: CommercialCandidate[] | undefined;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            cityCandidates = await searchRealtorCommercial({
              city,
              state: input.state,
              apiKey: input.apiKey,
              timeoutMs: input.timeoutMs,
            includeResidentialFallbacks: input.includeResidentialFallbacks,
            });
            break;
          } catch (error) {
            const status = error instanceof RentCastCoverageError ? error.status : "network";
            const failure = classifyProviderFailure({
              status,
              message: error instanceof Error ? error.message : "",
              ...(error instanceof RentCastCoverageError ? error.metadata : {}),
            });
            const retryable = failure.failureKind === "transient";
            if (!retryable || attempt === 1) throw error;
            await new Promise((resolve) => setTimeout(resolve, 400));
          }
        }
        if (!cityCandidates) throw new Error("Realtor municipality search did not complete");
        areaCache.set(cacheKey, { expiresAt: Date.now() + 15 * 60 * 1000, candidates: cityCandidates });
        candidates.push(...cityCandidates);
        successfulCities++;
      } catch (error) {
        failures.push(error);
        failedCities.push(city);
        if (error instanceof RentCastCoverageError) {
          const kind = classifyProviderFailure({
            status: error.status,
            message: error.message,
            ...error.metadata,
          }).failureKind;
          if (["quota_exhausted", "authentication", "rate_limited", "configuration"].includes(kind)) {
            terminalFailure ??= error;
          }
        }
      }
    }
  };
  await Promise.all(Array.from(
    { length: Math.max(1, Math.min(input.concurrency ?? 3, cities.length || 1)) },
    worker,
  ));
  if (terminalFailure !== undefined) throw terminalFailure;
  if (successfulCities === 0) {
    const actionable = failures.find(error => {
      if (!(error instanceof RentCastCoverageError)) return false;
      return ["quota_exhausted", "authentication", "configuration"].includes(
        classifyProviderFailure({ status: error.status, message: error.message, ...error.metadata }).failureKind,
      );
    });
    if (actionable) throw actionable;
    throw new RentCastCoverageError("network", "Realtor provider failed for every municipality in the search area");
  }
  return {
    candidates: Array.from(new Map(candidates.map((candidate) => [candidate.sourceId, candidate])).values()),
    citiesSearched: successfulCities,
    failedCities,
  };
}