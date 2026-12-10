/**
 * The marketplace payload is intentionally much larger than the buyer UI
 * contract. Keep this projection pure and allow-list based so saved search
 * and detail payloads can be hydrated without exposing raw provider data.
 *
 * This module only describes facts already present in a saved record. It does
 * not infer contacts, URLs, dates, or missing values.
 */

export type CommercialListingDetails = {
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

type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : undefined;
}

function text(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function textValue(...values: unknown[]): string | undefined {
  for (const value of values) {
    const result = text(value);
    if (result) return result;
  }
  return undefined;
}

function finiteNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.replace(/,/g, ""));
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function integerValue(...values: unknown[]): number | undefined {
  const value = values.map(finiteNumber).find(item => item !== undefined);
  return value === undefined ? undefined : Math.round(value);
}

function booleanValue(...values: unknown[]): boolean | undefined {
  return values.find((value): value is boolean => typeof value === "boolean");
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function safeHttpUrl(value: unknown): string | undefined {
  const candidate = text(value);
  if (!candidate) return undefined;
  try {
    const url = new URL(candidate);
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.toString()
      : undefined;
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

function nestedValue(source: JsonRecord | undefined, ...keys: string[]): unknown {
  if (!source) return undefined;
  for (const key of keys) {
    if (source[key] != null) return source[key];
  }
  return undefined;
}

function sourceRecords(input: JsonRecord) {
  const providerEvidence = record(input.providerEvidence);
  const raw = record(input.raw);
  const nestedRaw = record(raw?.raw);
  const rawDetail = record(raw?.detail) || record(nestedRaw?.detail);
  const rawSearch = record(raw?.search) || record(nestedRaw?.search);
  const providerDetail = record(providerEvidence?.detail);
  const providerSummary = record(providerEvidence?.searchSummary);
  const detail = rawDetail || providerDetail;
  const search = rawSearch || providerSummary;
  return {
    providerEvidence,
    providerDetail,
    providerSummary,
    detail,
    search,
  };
}

function valueFrom(
  detail: JsonRecord | undefined,
  providerDetail: JsonRecord | undefined,
  search: JsonRecord | undefined,
  providerSummary: JsonRecord | undefined,
  ...keys: string[]
) {
  return nestedValue(detail, ...keys)
    ?? nestedValue(providerDetail, ...keys)
    ?? nestedValue(search, ...keys)
    ?? nestedValue(providerSummary, ...keys);
}

function valuesFrom(
  detail: JsonRecord | undefined,
  providerDetail: JsonRecord | undefined,
  search: JsonRecord | undefined,
  providerSummary: JsonRecord | undefined,
  ...keys: string[]
) {
  return keys.map(key => valueFrom(detail, providerDetail, search, providerSummary, key));
}

function valueWithDetails(
  detail: JsonRecord | undefined,
  providerDetail: JsonRecord | undefined,
  search: JsonRecord | undefined,
  providerSummary: JsonRecord | undefined,
  ...keys: string[]
) {
  return valueFrom(detail, providerDetail, search, providerSummary, ...keys)
    ?? nestedValue(record(detail?.details), ...keys);
}

function personName(value: unknown): string | undefined {
  if (typeof value === "string") return text(value);
  const item = record(value);
  if (!item) return undefined;
  return textValue(
    item.name,
    item.full_name,
    item.fullName,
    item.display_name,
    item.displayName,
    item.broker_name,
    [item.first_name, item.last_name]
      .filter((part): part is string => typeof part === "string" && Boolean(part.trim()))
      .join(" "),
  );
}

function brokerNamesFrom(...values: unknown[]): string[] {
  const names: string[] = [];
  const add = (value: unknown) => {
    const name = personName(value);
    if (name && !names.includes(name)) names.push(name);
  };
  for (const value of values) {
    if (Array.isArray(value)) value.forEach(add);
    else add(value);
  }
  return names;
}

function licenseValue(value: unknown): string | undefined {
  if (typeof value === "string") return text(value);
  const item = record(value);
  if (!item) return undefined;
  const number = textValue(
    item.license_number,
    item.licenseNumber,
    item.license,
    item.number,
  );
  const state = textValue(item.license_state, item.licenseState, item.state);
  if (!number) return undefined;
  return state ? `${number} (${state})` : number;
}

function licensesFrom(...values: unknown[]): string[] {
  const licenses: string[] = [];
  const add = (value: unknown) => {
    const license = licenseValue(value);
    if (license && !licenses.includes(license)) licenses.push(license);
    const item = record(value);
    if (item?.licenses) {
      for (const nested of array(item.licenses)) add(nested);
    }
  };
  for (const value of values) {
    if (Array.isArray(value)) value.forEach(add);
    else add(value);
  }
  return licenses;
}

function occupancyValue(...values: unknown[]): string | number | undefined {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100) return value;
    const string = text(value);
    if (string) return string;
  }
  return undefined;
}

function firstImageUrl(...values: unknown[]): string | undefined {
  const candidates: unknown[] = [];
  const add = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(add);
    else {
      const item = record(value);
      if (item) {
        add(item.url);
        add(item.image_url);
        add(item.imageUrl);
        add(item.thumbnail_url);
        add(item.thumbnailUrl);
        add(item.src);
      } else {
        candidates.push(value);
      }
    }
  };
  values.forEach(add);
  for (const candidate of candidates) {
    const url = safeHttpUrl(candidate);
    if (url) return url;
  }
  return undefined;
}

function stringList(...values: unknown[]): string[] {
  const entries = values.flatMap(value => Array.isArray(value) ? value : [value]);
  return Array.from(new Set(entries
    .map(text)
    .filter((value): value is string => Boolean(value))));
}

function dateValue(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
    const result = text(value);
    if (result) return result;
  }
  return undefined;
}

/**
 * Project saved commercial search/detail payloads into fields useful for
 * acquisition review. The returned object deliberately contains no raw
 * payload, email, phone number, gallery, or unvalidated URL.
 */
export function projectCommercialAcquisitionDetails(input: JsonRecord): CommercialListingDetails {
  const {
    providerEvidence,
    providerDetail,
    providerSummary,
    detail,
    search,
  } = sourceRecords(input);
  const nestedSearch = record(search?.details);

  const detailStatus = text(providerEvidence?.detailStatus);
  const source = text(input.source) || "commercial listing";
  const sourceAuthority: CommercialListingDetails["sourceAuthority"] = detail
    ? "property_detail"
    : search
      ? "search_summary"
      : "saved_candidate";
  const observedAt = dateValue(
    nestedValue(detail, "updated_on", "updatedOn", "activated_on", "activatedOn", "last_updated", "lastUpdated", "source_last_updated", "sourceUpdatedAt"),
    nestedValue(providerDetail, "updatedOn", "activatedOn", "last_updated", "lastUpdated", "source_last_updated", "sourceUpdatedAt"),
    nestedValue(search, "updated_on", "updatedOn", "activated_on", "activatedOn", "last_updated", "lastUpdated", "source_last_updated", "sourceUpdatedAt"),
    nestedValue(providerSummary, "updatedOn", "activatedOn", "sourceUpdatedAt"),
    input.freshnessAt,
  );

  const loginRequiredFields = stringList(
    valueFrom(detail, providerDetail, search, providerSummary, "login_required_fields", "loginRequiredFields"),
  );
  const brokerValues = [
    valueFrom(detail, providerDetail, search, providerSummary, "brokers", "agents"),
    valueFrom(detail, providerDetail, search, providerSummary, "broker", "broker_name", "brokerName"),
  ];
  const brokerNames = brokerNamesFrom(...brokerValues);
  const brokerObjects = [
    valueFrom(detail, providerDetail, search, providerSummary, "brokers", "agents"),
  ];
  const brokerLicenses = licensesFrom(
    valueFrom(detail, providerDetail, search, providerSummary, "licenses", "broker_licenses", "brokerLicenses"),
    ...brokerObjects,
  );

  const brokerage = valueFrom(detail, providerDetail, search, providerSummary, "brokerage");
  const brokerageObject = record(brokerage);
  const brokerRecords = brokerValues.flatMap(value => Array.isArray(value) ? value : [value])
    .map(record)
    .filter((value): value is JsonRecord => Boolean(value));
  const brokerageName = textValue(
    ...brokerRecords.flatMap(item => [item.brokerage_name, item.brokerageName]),
    valueFrom(detail, providerDetail, search, providerSummary, "brokerage_name", "brokerageName"),
    brokerageObject?.name,
  );
  const brokerageWebsite = firstHttpUrl(
    ...brokerRecords.flatMap(item => [item.brokerage_website, item.brokerageWebsite]),
    ...valuesFrom(detail, providerDetail, search, providerSummary,
      "brokerage_website", "brokerageWebsite", "brokerage_url", "brokerageUrl", "broker_website", "brokerWebsite"),
    brokerageObject?.website,
    brokerageObject?.website_url,
  );

  const documentFlags = {
    hasOm: booleanValue(
      valueFrom(detail, providerDetail, search, providerSummary, "has_om", "hasOm"),
    ),
    hasFlyer: booleanValue(
      valueFrom(detail, providerDetail, search, providerSummary, "has_flyer", "hasFlyer"),
    ),
    hasVideo: booleanValue(
      valueFrom(detail, providerDetail, search, providerSummary, "has_video", "hasVideo"),
    ),
    hasVirtualTour: booleanValue(
      valueFrom(detail, providerDetail, search, providerSummary, "has_virtual_tour", "hasVirtualTour"),
    ),
  };

  const thumbnailUrl = firstImageUrl(
    ...valuesFrom(detail, providerDetail, search, providerSummary,
      "thumbnail_url", "thumbnailUrl", "primary_image_url", "primaryImageUrl",
      "image_url", "imageUrl", "primary_image", "primaryImage", "image", "photo_url", "photoUrl"),
    valueFrom(detail, providerDetail, search, providerSummary, "images", "photos"),
  );

  const result: CommercialListingDetails = {
    source,
    sourceAuthority,
    observedAt,
    detailStatus: detailStatus === "fetched" || detailStatus === "error" || detailStatus === "not_requested"
      ? detailStatus
      : undefined,
    detailError: text(providerEvidence?.detailError),
    loginRequiredFields,
    thumbnailUrl,
    occupancy: occupancyValue(
      valueWithDetails(detail, providerDetail, search, providerSummary, "occupancy", "occupancy_status", "occupancyStatus"),
    ),
    tenancy: textValue(
      valueWithDetails(detail, providerDetail, search, providerSummary, "tenancy", "tenancy_type", "tenancyType", "Tenancy"),
    ),
    buildingsCount: integerValue(
      valueWithDetails(detail, providerDetail, search, providerSummary, "buildings_count", "building_count", "buildingsCount", "number_of_buildings", "numberOfBuildings", "Buildings"),
    ),
    loadingDocks: integerValue(
      valueWithDetails(detail, providerDetail, search, providerSummary, "loading_docks", "loadingDocks", "loading_doors", "loadingDoors", "Loading Docks"),
    ),
    dockHighDoors: integerValue(
      valueWithDetails(detail, providerDetail, search, providerSummary, "dock_high_doors", "dockHighDoors", "dock_high_loading_doors", "Dock High Doors"),
    ),
    parkingExternalSpaces: integerValue(
      valueWithDetails(detail, providerDetail, search, providerSummary, "parking_external_spaces", "parkingExternalSpaces"),
    ),
    parkingInternalSpaces: integerValue(
      valueWithDetails(detail, providerDetail, search, providerSummary, "parking_internal_spaces", "parkingInternalSpaces"),
    ),
    parkingRatio: finiteNumber(
      valueWithDetails(detail, providerDetail, search, providerSummary, "parking_ratio", "parkingRatio"),
    ),
    parkingRatioPer: finiteNumber(
      valueWithDetails(detail, providerDetail, search, providerSummary, "parking_ratio_per", "parkingRatioPer"),
    ),
    saleDeadline: dateValue(
      valueFrom(detail, providerDetail, search, providerSummary,
        "offers_due_on", "offersDueOn", "sale_deadline", "saleDeadline", "sale_end_date", "saleEndDate", "offer_deadline", "offerDeadline"),
    ),
    auctionDeadline: dateValue(
      valueFrom(detail, providerDetail, search, providerSummary,
        "auction_deadline", "auctionDeadline", "auction_end_date", "auctionEndDate",
        "auction_ends_on", "auctionEndsOn", "bid_deadline", "bidDeadline", "auction_date", "auctionDate"),
    ),
    brokerNames,
    brokerageName,
    brokerageWebsite,
    brokerLicenses,
    ownership: textValue(
      valueWithDetails(detail, providerDetail, search, providerSummary, "ownership", "ownership_type", "ownershipType", "Ownership"),
    ),
    groundLease: textValue(
      valueWithDetails(detail, providerDetail, search, providerSummary, "ground_lease", "groundlease", "groundLease", "Ground Lease"),
    ),
    buildingClass: textValue(
      valueWithDetails(detail, providerDetail, search, providerSummary, "building_class", "buildingClass", "class", "building_type", "buildingType", "Class")
      ?? nestedValue(nestedSearch, "building_class", "buildingClass", "class", "building_type", "buildingType", "Class"),
    ),
    yearBuilt: integerValue(
      valueWithDetails(detail, providerDetail, search, providerSummary, "year_built", "yearBuilt", "Year Built"),
    ),
    yearRenovated: integerValue(
      valueWithDetails(detail, providerDetail, search, providerSummary, "year_renovated", "yearRenovated", "renovated_year", "renovatedYear", "Year Renovated"),
    ),
    documentFlags,
  };

  return result;
}