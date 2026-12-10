import { createHash } from "node:crypto";
import { isAdministrativeWardLabel } from "./buyerRequirements";

export const NJTPA_ZONING_ATLAS_QUERY_URL = "https://services1.arcgis.com/62BbyekYOM5s5n0K/arcgis/rest/services/NJTPA_ZoningAtlas_Final_WFL1/FeatureServer/0/query";
export const NJTPA_ZONING_ATLAS_SOURCE_URL = "https://www.arcgis.com/home/item.html?id=2b937e6659944874b4764739a83c9c1b";
export const NJTPA_ZONING_ATLAS_SOURCE_TITLE = "NJTPA Zoning Atlas (2026)";

export type Coordinate = { latitude: number; longitude: number };
export type OfficialDistrictEvidence = {
  kind: "automatic_official_district";
  compatibility: "unknown" | "incompatible";
  sourceType: "municipal";
  authoritative: true;
  designation: string;
  definition?: string;
  municipality: string;
  county?: string;
  districtType?: string;
  specialNotes?: string;
  tooltipNotes?: string;
  datasetUpdated: "2026-07";
  mapDate?: string;
  adoptDate?: string;
  datasetSource?: string;
  combinedDesignation?: string;
  administrativeLabel?: boolean;
  minimumLotSqft?: number;
  sourceTitle: string;
  sourceUrl: string;
  ordinanceUrl?: string;
  mapUrl?: string;
  confidence: "high" | "low";
  ambiguous: boolean;
  conflictingDistricts?: Array<{ municipality: string; designation: string; definition?: string }>;
  fingerprint: string;
};

export function selectNewOfficialEvidence<T extends { candidateId: string; value?: unknown }>(
  existing: T[],
  matches: Array<{ candidateId: string; evidence: OfficialDistrictEvidence }>,
) {
  const fingerprints = new Set(existing.flatMap(record => {
    if (!record.value || typeof record.value !== "object") return [];
    const fingerprint = (record.value as { fingerprint?: unknown }).fingerprint;
    return typeof fingerprint === "string" ? [`${record.candidateId}:${fingerprint}`] : [];
  }));
  return matches.filter(({ candidateId, evidence }) => {
    const key = `${candidateId}:${evidence.fingerprint}`;
    if (fingerprints.has(key)) return false;
    fingerprints.add(key);
    return true;
  });
}

type ArcGisFeature = {
  attributes: Record<string, unknown>;
  geometry: { rings: number[][][] };
};
export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Pick<Response, "ok" | "status" | "json">>;

const MUNICIPAL_LINKS: Record<string, { ordinanceUrl?: string; mapUrl?: string }> = {
  "midland park": {
    ordinanceUrl: "https://ecode360.com/34953997",
    mapUrl: "https://www.midlandparknj.gov/DocumentCenter/View/1545/Midland-Park-Zoning-Map",
  },
};

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function pointOnSegment(point: [number, number], a: number[], b: number[], epsilon = 1e-10): boolean {
  const cross = (point[1] - a[1]) * (b[0] - a[0]) - (point[0] - a[0]) * (b[1] - a[1]);
  if (Math.abs(cross) > epsilon) return false;
  return point[0] >= Math.min(a[0], b[0]) - epsilon && point[0] <= Math.max(a[0], b[0]) + epsilon &&
    point[1] >= Math.min(a[1], b[1]) - epsilon && point[1] <= Math.max(a[1], b[1]) + epsilon;
}

/** Even/odd ring containment handles multipart polygons and holes independent of ring orientation. */
export function pointInPolygon(point: [number, number], rings: number[][][]): "inside" | "boundary" | "outside" {
  let inside = false;
  for (const ring of rings) {
    if (!Array.isArray(ring) || ring.length < 3) continue;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[j];
      const b = ring[i];
      if (!Array.isArray(a) || !Array.isArray(b) || a.length < 2 || b.length < 2) continue;
      if (pointOnSegment(point, a, b)) return "boundary";
      if ((a[1] > point[1]) !== (b[1] > point[1]) &&
        point[0] < ((b[0] - a[0]) * (point[1] - a[1])) / (b[1] - a[1]) + a[0]) {
        inside = !inside;
      }
    }
  }
  return inside ? "inside" : "outside";
}

export function isClearlyResidentialDistrict(designation?: string, definition?: string, districtType?: string): boolean {
  if (isAdministrativeWardLabel(designation)) return false;
  if (/^residential$/i.test((districtType || "").trim())) return true;
  if (/^nonresidential$/i.test((districtType || "").trim())) return false;
  const value = [designation, definition].filter(Boolean).join(" ").trim();
  if (/\b(?:industrial|manufactur|business|commercial|mixed[- ]use|office|research)\b/i.test(definition || "")) {
    return false;
  }
  return /\b(?:residential(?:\s+(?:district|zone|zoning))?|single[- ]family|one[- ]family|two[- ]family)\b/i.test(value) ||
    /^\s*R(?:-\d|\d|A\b|-[A-Z])/i.test(designation || "");
}

function fingerprintValue(value: Omit<OfficialDistrictEvidence, "fingerprint">): string {
  const stable = Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
  return createHash("sha256").update(JSON.stringify(stable)).digest("hex");
}

export function parseArcGisFeatures(payload: unknown): {
  features: ArcGisFeature[];
  exceededTransferLimit: boolean;
  recordCount: number;
} {
  if (!payload || typeof payload !== "object" || !Array.isArray((payload as { features?: unknown }).features)) {
    throw new Error("Official zoning provider returned malformed data");
  }
  if ("error" in payload) throw new Error("Official zoning provider returned an ArcGIS error");
  const rawFeatures = (payload as { features: unknown[] }).features;
  const features = rawFeatures.flatMap(feature => {
    if (!feature || typeof feature !== "object") throw new Error("Official zoning feature is malformed");
    const attributes = (feature as { attributes?: unknown }).attributes;
    const geometry = (feature as { geometry?: { rings?: unknown } }).geometry;
    if (!attributes || typeof attributes !== "object") {
      throw new Error("Official zoning feature is missing attributes");
    }
    // The Atlas currently contains an isolated record with no geometry. Skip
    // that record without discarding thousands of valid polygons in the page.
    if (!geometry || !Array.isArray(geometry.rings)) return [];
    return [{ attributes: attributes as Record<string, unknown>, geometry: { rings: geometry.rings as number[][][] } }];
  });
  if (rawFeatures.length > 0 && features.length === 0) {
    throw new Error("Official zoning provider returned no usable polygon geometry");
  }
  return {
    features,
    exceededTransferLimit: (payload as { exceededTransferLimit?: unknown }).exceededTransferLimit === true,
    recordCount: rawFeatures.length,
  };
}

function evidenceFromFeature(
  feature: ArcGisFeature,
  ambiguous: boolean,
  conflictingDistricts?: Array<{ municipality: string; designation: string; definition?: string }>,
): OfficialDistrictEvidence | undefined {
  const municipality = text(feature.attributes.Jurisdiction) || text(feature.attributes.Jurisdiction_Atlas);
  const designation = text(feature.attributes.Zoning_Code);
  if (!municipality || !designation) return undefined;
  const definition = text(feature.attributes.Full_District_Name);
  const districtType = text(feature.attributes.Type_of_Zoning_District);
  const administrativeLabel = isAdministrativeWardLabel(designation);
  const links = MUNICIPAL_LINKS[municipality.toLowerCase()] || {};
  const base: Omit<OfficialDistrictEvidence, "fingerprint"> = {
    kind: "automatic_official_district",
    compatibility: !ambiguous && !administrativeLabel && isClearlyResidentialDistrict(designation, definition, districtType) ? "incompatible" : "unknown",
    sourceType: "municipal",
    authoritative: true,
    designation,
    ...(definition ? { definition } : {}),
    municipality,
    ...(text(feature.attributes.County) ? { county: text(feature.attributes.County) } : {}),
    ...(districtType ? { districtType } : {}),
    ...(administrativeLabel ? { administrativeLabel: true } : {}),
    ...(text(feature.attributes.Special_Notes) ? { specialNotes: text(feature.attributes.Special_Notes) } : {}),
    ...(text(feature.attributes.Tooltip_Notes) ? { tooltipNotes: text(feature.attributes.Tooltip_Notes) } : {}),
    datasetUpdated: "2026-07",
    sourceTitle: NJTPA_ZONING_ATLAS_SOURCE_TITLE,
    sourceUrl: NJTPA_ZONING_ATLAS_SOURCE_URL,
    ...links,
    confidence: ambiguous ? "low" : "high",
    ambiguous,
    ...(conflictingDistricts?.length ? { conflictingDistricts } : {}),
  };
  return { ...base, fingerprint: fingerprintValue(base) };
}

export function matchOfficialDistricts(points: Coordinate[], features: ArcGisFeature[]): Array<OfficialDistrictEvidence | undefined> {
  return points.map(point => {
    const located = features.map(feature => ({
      feature,
      location: pointInPolygon([point.longitude, point.latitude], feature.geometry.rings),
    }));
    const matches = located.filter(match => match.location !== "outside").map(match => match.feature);
    if (!matches.length) return undefined;
    const ambiguous = matches.length > 1 || located.some(match => match.location === "boundary");
    const sorted = [...matches].sort((a, b) =>
      `${text(a.attributes.Jurisdiction) || text(a.attributes.Jurisdiction_Atlas)}|${text(a.attributes.Zoning_Code)}`.localeCompare(
        `${text(b.attributes.Jurisdiction) || text(b.attributes.Jurisdiction_Atlas)}|${text(b.attributes.Zoning_Code)}`,
      ));
    const conflicts = ambiguous
      ? sorted.flatMap(feature => {
          const municipality = text(feature.attributes.Jurisdiction) || text(feature.attributes.Jurisdiction_Atlas);
          const designation = text(feature.attributes.Zoning_Code);
          if (!municipality || !designation) return [];
          const definition = text(feature.attributes.Full_District_Name);
          return [{ municipality, designation, ...(definition ? { definition } : {}) }];
        })
      : undefined;
    return evidenceFromFeature(sorted[0], ambiguous, conflicts);
  });
}

export async function fetchOfficialZoning(
  points: Coordinate[],
  options: { fetch?: FetchLike; timeoutMs?: number; pageSize?: number } = {},
): Promise<Array<OfficialDistrictEvidence | undefined>> {
  if (!points.length) return [];
  const fetcher = options.fetch || fetch;
  const timeoutMs = options.timeoutMs ?? 8_000;
  const pageSize = options.pageSize ?? 2_000;
  const xs = points.map(point => point.longitude);
  const ys = points.map(point => point.latitude);
  const envelope = `${Math.min(...xs)},${Math.min(...ys)},${Math.max(...xs)},${Math.max(...ys)}`;
  const features: ArcGisFeature[] = [];
  let offset = 0;
  for (;;) {
    const url = new URL(NJTPA_ZONING_ATLAS_QUERY_URL);
    url.search = new URLSearchParams({
      where: "1=1",
      geometry: envelope,
      geometryType: "esriGeometryEnvelope",
      inSR: "4326",
      outSR: "4326",
      spatialRel: "esriSpatialRelIntersects",
      outFields: "County,Jurisdiction,Jurisdiction_Atlas,Zoning_Code,Full_District_Name,Type_of_Zoning_District,Special_Notes,Tooltip_Notes",
      returnGeometry: "true",
      resultOffset: String(offset),
      resultRecordCount: String(pageSize),
      f: "json",
    }).toString();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetcher(url, { signal: controller.signal });
      if (!response.ok) throw new Error(`Official zoning provider returned HTTP ${response.status}`);
      const parsed = parseArcGisFeatures(await response.json());
      features.push(...parsed.features);
      if (!parsed.exceededTransferLimit && parsed.recordCount < pageSize) break;
      if (!parsed.recordCount) throw new Error("Official zoning provider pagination did not advance");
      offset += parsed.recordCount;
    } finally {
      clearTimeout(timer);
    }
  }
  return matchOfficialDistricts(points, features);
}