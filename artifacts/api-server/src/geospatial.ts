export type Coordinates = { latitude: number; longitude: number };
export type RouteResult = { status: "ok"; miles: number; geometry?: Array<[number, number]> } | {
  status: "error"; provider: string; code: string; message: string;
};
export type Geocoder = (address: string) => Promise<Coordinates | null>;
export type Router = (from: Coordinates, to: Coordinates) => Promise<RouteResult>;

const USER_AGENT = "ManettaListingTracker/1.0 (commercial buyer workspace)";
const cache = new Map<string, Coordinates | null>();
const routeCache = new Map<string, RouteResult>();
export type Municipality = { city: string; state: string };
const municipalityCache = new Map<string, Municipality[]>();
const STATE_ABBREVIATIONS_BY_FIPS: Record<string, string> = {
  "01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA", "08": "CO",
  "09": "CT", "10": "DE", "11": "DC", "12": "FL", "13": "GA", "15": "HI",
  "16": "ID", "17": "IL", "18": "IN", "19": "IA", "20": "KS", "21": "KY",
  "22": "LA", "23": "ME", "24": "MD", "25": "MA", "26": "MI", "27": "MN",
  "28": "MS", "29": "MO", "30": "MT", "31": "NE", "32": "NV", "33": "NH",
  "34": "NJ", "35": "NM", "36": "NY", "37": "NC", "38": "ND", "39": "OH",
  "40": "OK", "41": "OR", "42": "PA", "44": "RI", "45": "SC", "46": "SD",
  "47": "TN", "48": "TX", "49": "UT", "50": "VT", "51": "VA", "53": "WA",
  "54": "WV", "55": "WI", "56": "WY", "60": "AS", "66": "GU", "69": "MP",
  "72": "PR", "74": "UM", "78": "VI",
};

export function stateAbbreviationFromFips(fips: string | undefined): string | undefined {
  return fips ? STATE_ABBREVIATIONS_BY_FIPS[fips.padStart(2, "0")] : undefined;
}

export function stateAbbreviationFromOsm(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const code = value.trim().toUpperCase().replace(/^US-/, "");
  return Object.values(STATE_ABBREVIATIONS_BY_FIPS).includes(code) ? code : undefined;
}

export function straightLineMiles(from: Coordinates, to: Coordinates): number {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDelta = radians(to.latitude - from.latitude);
  const longitudeDelta = radians(to.longitude - from.longitude);
  const a = Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) *
    Math.sin(longitudeDelta / 2) ** 2;
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function fetchJson(url: string, timeoutMs: number): Promise<unknown> {
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`provider_http_${response.status}`);
  return response.json();
}

export function createNominatimGeocoder(options: { timeoutMs?: number } = {}): Geocoder {
  const timeoutMs = options.timeoutMs ?? 8000;
  return async (address) => {
    const key = address.trim().toLowerCase();
    if (cache.has(key)) return cache.get(key)!;
    try {
      const data = await fetchJson(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(address)}`, timeoutMs);
      const item = Array.isArray(data) ? data[0] as { lat?: string; lon?: string } | undefined : undefined;
      const result = item?.lat && item.lon ? { latitude: Number(item.lat), longitude: Number(item.lon) } : null;
      cache.set(key, result);
      return result;
    } catch {
      // Provider failure is represented as no coordinates, never as a guessed location.
      return null;
    }
  };
}

export function createOsrmRouter(options: { timeoutMs?: number } = {}): Router {
  const timeoutMs = options.timeoutMs ?? 10000;
  return async (from, to) => {
    const key = `${from.latitude},${from.longitude}:${to.latitude},${to.longitude}`;
    if (routeCache.has(key)) return routeCache.get(key)!;
    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${from.longitude},${from.latitude};${to.longitude},${to.latitude}?overview=full&geometries=geojson`;
      const data = await fetchJson(url, timeoutMs) as {
        code?: string;
        routes?: Array<{
          distance?: number;
          geometry?: { coordinates?: Array<[number, number]> };
        }>;
      };
      if (data.code !== "Ok" || !data.routes?.[0]?.distance) {
        const result: RouteResult = { status: "error", provider: "osrm", code: data.code || "no_route", message: "Road route unavailable" };
        return result;
      }
      const geometry = data.routes[0].geometry?.coordinates?.map(
        ([longitude, latitude]) => [latitude, longitude] as [number, number],
      );
      const result: RouteResult = {
        status: "ok",
        miles: data.routes[0].distance / 1609.344,
        geometry,
      };
      routeCache.set(key, result);
      return result;
    } catch (error) {
      const result: RouteResult = { status: "error", provider: "osrm", code: error instanceof Error ? error.message : "request_failed", message: "Road routing provider failed" };
      return result;
    }
  };
}

export async function findNearbyMunicipalities(
  origin: Coordinates,
  radiusMiles: number,
  timeoutMs = 12000,
): Promise<Municipality[]> {
  const key = `${origin.latitude.toFixed(4)},${origin.longitude.toFixed(4)}:${radiusMiles.toFixed(1)}`;
  const cached = municipalityCache.get(key);
  if (cached) return cached;
  const radiusMeters = Math.ceil(radiusMiles * 1609.344);
  try {
    const censusParams = new URLSearchParams({
      where: "1=1",
      geometry: `${origin.longitude},${origin.latitude}`,
      geometryType: "esriGeometryPoint",
      inSR: "4326",
      spatialRel: "esriSpatialRelIntersects",
      distance: String(radiusMiles),
      units: "esriSRUnit_StatuteMile",
      outFields: "BASENAME,STATE",
      resultRecordCount: "1000",
      returnGeometry: "false",
      f: "json",
    });
    const censusFeatures: Array<{ attributes?: { BASENAME?: string; STATE?: string } }> = [];
    let offset = 0;
    let exceeded = true;
    while (exceeded && offset < 10000) {
      censusParams.set("resultOffset", String(offset));
      const census = await fetchJson(
        `https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer/1/query?${censusParams}`,
        timeoutMs,
      ) as { features?: Array<{ attributes?: { BASENAME?: string; STATE?: string } }>; exceededTransferLimit?: boolean };
      const page = census.features || [];
      censusFeatures.push(...page);
      exceeded = census.exceededTransferLimit === true;
      if (!page.length) break;
      offset += page.length;
    }
    if (exceeded) throw new Error("Census municipality coverage exceeded pagination limit");
    const censusEntries: Array<readonly [string, Municipality]> = [];
    for (const feature of censusFeatures) {
      const city = feature.attributes?.BASENAME?.trim();
      const state = stateAbbreviationFromFips(feature.attributes?.STATE?.trim());
      if (city && state) censusEntries.push([`${city}|${state}`, { city, state }]);
    }
    const censusNames = Array.from(new Map(censusEntries).values());
    if (censusNames.length > 0) {
      municipalityCache.set(key, censusNames);
      return censusNames;
    }
  } catch {
    // Fall through to OpenStreetMap discovery; health is handled by the caller if both fail.
  }
  const query = `[out:json][timeout:20];node(around:${radiusMeters},${origin.latitude},${origin.longitude})["place"~"^(city|town|village|borough)$"];out tags;`;
  let payload: {
    elements?: Array<{
      lat?: number;
      lon?: number;
      tags?: {
        name?: string;
        "addr:state"?: string;
        "is_in:state_code"?: string;
      };
    }>;
  } | undefined;
  let lastError: unknown;
  for (const endpoint of [
    "https://overpass-api.de/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
  ]) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": USER_AGENT,
        },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) throw new Error(`provider_http_${response.status}`);
      payload = await response.json() as typeof payload;
      break;
    } catch (error) {
      lastError = error;
    }
  }
  if (!payload) throw lastError instanceof Error ? lastError : new Error("municipality_discovery_failed");
  const entries: Array<readonly [string, Municipality]> = [];
  let namedWithoutState = 0;
  for (const element of payload.elements || []) {
    const city = element.tags?.name?.trim();
    const state = stateAbbreviationFromOsm(
      element.tags?.["addr:state"] || element.tags?.["is_in:state_code"],
    );
    if (city && state) entries.push([`${city}|${state}`, { city, state }]);
    else if (city) namedWithoutState++;
  }
  const names = Array.from(new Map(entries).values());
  if (!names.length || namedWithoutState > 0) {
    throw new Error(
      "OpenStreetMap municipality results did not provide complete, verifiable state coverage",
    );
  }
  municipalityCache.set(key, names);
  return names;
}

/** Run routing with bounded concurrency; route errors remain actionable unknowns. */
export async function routeWithinDrivingRadius(
  origin: Coordinates,
  destinations: Coordinates[],
  maxMiles: number,
  router: Router,
  concurrency = 3,
): Promise<RouteResult[]> {
  const output: RouteResult[] = new Array(destinations.length);
  let next = 0;
  const worker = async () => {
    while (next < destinations.length) {
      const index = next++;
      output[index] = await router(origin, destinations[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, destinations.length || 1)) }, worker));
  return output;
}
