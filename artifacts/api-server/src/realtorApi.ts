import { type InsertListing, NJ_TOWNS } from "@workspace/db";

const RAPIDAPI_KEY = process.env.RAPIDAPI_KEY;
const RAPIDAPI_HOST = "realty-in-us.p.rapidapi.com";

const PRIMARY_KEYWORDS = ["contractor", "flip", "investment", "as is", "as-is", "investor", "teardown", "tear-down"];
const SECONDARY_KEYWORDS = [
  "needs work", "great bones", "fixer", "renovation", "rehab", 
  "bring your vision", "handyman special", "value-add", "priced to sell", 
  "motivated seller", "estate sale", "bank owned", "foreclosure", 
  "short sale", "cash only", "tlc", "potential", "opportunity"
];

interface PropertyResult {
  property_id: string;
  listing_id?: string;
  status?: string;
  list_price?: number;
  list_date?: string;
  last_update_date?: string;
  permalink?: string;
  href?: string;
  description?: {
    beds?: number;
    baths?: number;
    baths_full?: number;
    baths_half?: number;
    sqft?: number;
    lot_sqft?: number;
    text?: string;
    type?: string;
    year_built?: number;
    garage?: number;
  };
  location?: {
    address?: {
      line?: string;
      city?: string;
      state_code?: string;
      state?: string;
      postal_code?: string;
      coordinate?: {
        lat?: number;
        lon?: number;
      };
    };
  };
  photos?: Array<{ href?: string }>;
  primary_photo?: { href?: string };
  flags?: {
    is_foreclosure?: boolean;
    is_short_sale?: boolean;
    is_new_construction?: boolean;
    is_pending?: boolean;
    is_contingent?: boolean;
  };
  source?: {
    id?: string;
    agents?: Array<{ office_name?: string }>;
  };
}

interface ApiResponse {
  data?: {
    home_search?: {
      count?: number;
      total?: number;
      results?: PropertyResult[];
    };
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isPropertyResult(value: unknown): value is PropertyResult {
  return isRecord(value) && typeof value.property_id === "string";
}

function isApiResponse(value: unknown): value is ApiResponse {
  if (!isRecord(value)) return false;
  const data = value.data;
  if (data === undefined) return true;
  if (!isRecord(data)) return false;
  const homeSearch = data.home_search;
  if (homeSearch === undefined) return true;
  if (!isRecord(homeSearch)) return false;
  const results = homeSearch.results;
  return results === undefined || (Array.isArray(results) && results.every(isPropertyResult));
}

function calculateSignalStrength(description: string, flags?: PropertyResult["flags"]): "high" | "medium" | "low" {
  const lowerDesc = description.toLowerCase();
  
  // Foreclosures and short sales are always high signal
  if (flags?.is_foreclosure || flags?.is_short_sale) return "high";
  
  const primaryMatches = PRIMARY_KEYWORDS.filter(kw => lowerDesc.includes(kw.toLowerCase()));
  if (primaryMatches.length > 0) return "high";
  
  const secondaryMatches = SECONDARY_KEYWORDS.filter(kw => lowerDesc.includes(kw.toLowerCase()));
  if (secondaryMatches.length >= 2) return "high";
  if (secondaryMatches.length === 1) return "medium";
  
  return "low";
}

function getMatchedKeywords(description: string, flags?: PropertyResult["flags"]): string[] {
  const lowerDesc = description.toLowerCase();
  const keywords: string[] = [];
  
  // Add flag-based keywords
  if (flags?.is_foreclosure) keywords.push("foreclosure");
  if (flags?.is_short_sale) keywords.push("short sale");
  
  // Add text-based keywords
  const allKeywords = [...PRIMARY_KEYWORDS, ...SECONDARY_KEYWORDS];
  const textMatches = allKeywords.filter(kw => lowerDesc.includes(kw.toLowerCase()));
  
  const combined = [...keywords, ...textMatches];
  return combined.filter((kw, index) => combined.indexOf(kw) === index);
}

function generateOpportunityReason(property: PropertyResult, matchedKeywords: string[]): string {
  const city = property.location?.address?.city || "Unknown";
  const flags = property.flags;
  
  if (flags?.is_foreclosure) {
    return `Foreclosure property in ${city} - potential below-market opportunity`;
  }
  if (flags?.is_short_sale) {
    return `Short sale in ${city} - motivated seller situation`;
  }
  if (matchedKeywords.includes("contractor") || matchedKeywords.includes("handyman special")) {
    return `Listed as contractor/handyman special in ${city}`;
  }
  if (matchedKeywords.includes("as is") || matchedKeywords.includes("as-is")) {
    return `Sold as-is in ${city} - renovation opportunity`;
  }
  if (matchedKeywords.includes("teardown") || matchedKeywords.includes("tear-down")) {
    return `Teardown opportunity in ${city} - land value play`;
  }
  if (matchedKeywords.includes("flip") || matchedKeywords.includes("investment")) {
    return `Explicitly marketed for investors/flippers in ${city}`;
  }
  if (matchedKeywords.length > 0) {
    return `Investment signals detected: ${matchedKeywords.slice(0, 3).join(", ")} in ${city}`;
  }
  return `Active listing in ${city}`;
}

function formatLotSize(lotSqft: number | undefined): string | undefined {
  if (!lotSqft) return undefined;
  if (lotSqft >= 43560) {
    const acres = (lotSqft / 43560).toFixed(2);
    return `${acres} acres`;
  }
  return `${lotSqft.toLocaleString()} sqft`;
}

function mapPropertyType(type: string | undefined): "single-family" | "townhouse" | "multi-family" | "land" | "apartment" | "coop" {
  if (!type) return "single-family";
  const lowerType = type.toLowerCase();
  if (lowerType.includes("townhouse") || lowerType.includes("town_house") || lowerType.includes("townhome")) return "townhouse";
  if (lowerType.includes("condo")) return "apartment";
  if (lowerType.includes("coop") || lowerType.includes("co-op")) return "coop";
  if (lowerType.includes("apartment") || lowerType.includes("apt")) return "apartment";
  if (lowerType.includes("multi") || lowerType.includes("duplex") || lowerType.includes("triplex")) return "multi-family";
  if (lowerType.includes("land") || lowerType.includes("lot")) return "land";
  return "single-family";
}

function mapPropertyToListing(property: PropertyResult, town: string): InsertListing | null {
  const description = property.description?.text || "";
  const flags = property.flags;
  const signalStrength = calculateSignalStrength(description, flags);
  const matchedKeywords = getMatchedKeywords(description, flags);
  
  // Include foreclosures/short sales always, and other properties with investment signals
  // For properties without keywords, still include them but with low signal to show potential opportunities
  // User can filter by signal strength if they want only high-signal properties
  
  const photoUrl = property.primary_photo?.href || property.photos?.[0]?.href;
  
  const listingUrl = property.href || 
    property.permalink ||
    `https://www.realtor.com/realestateandhomes-detail/${property.property_id}`;
  
  const listDate = property.list_date ? new Date(property.list_date) : new Date();
  const lastUpdate = property.last_update_date ? new Date(property.last_update_date) : undefined;
  
  let status: "new" | "updated" | "existing" = "existing";
  const daysSinceListed = (Date.now() - listDate.getTime()) / (1000 * 60 * 60 * 24);
  if (daysSinceListed <= 7) {
    status = "new";
  } else if (lastUpdate && (Date.now() - lastUpdate.getTime()) / (1000 * 60 * 60 * 24) <= 3) {
    status = "updated";
  }
  
  const sqft = property.description?.sqft || 2000;
  const price = property.list_price || 500000;
  const pricePerSqft = sqft > 0 ? Math.round(price / sqft) : undefined;
  
  const townAvgPrices: Record<string, number> = {
    "Short Hills": 425, "Bernardsville": 380, "Florham Park": 365,
    "Chatham": 450, "Morristown": 320, "Lake Hopatcong": 275,
    "Montville": 310, "Madison": 395, "Millburn": 520,
    "Basking Ridge": 410, "Mountain Lakes": 365, "Kinnelon": 290,
    "Harding": 550, "Spring Lake": 480
  };
  
  const totalBaths = (property.description?.baths_full || 0) + 
                     ((property.description?.baths_half || 0) * 0.5) ||
                     property.description?.baths;
  
  return {
    address: property.location?.address?.line || "Unknown Address",
    town: town,
    price: price,
    sqft: sqft || undefined,
    bedrooms: property.description?.beds || undefined,
    bathrooms: totalBaths || undefined,
    description: description.slice(0, 1000) || `Active listing in ${town}`,
    imageUrl: photoUrl,
    listingUrl: listingUrl,
    lastUpdated: lastUpdate,
    status: status,
    signalStrength: signalStrength,
    matchedKeywords: JSON.stringify(matchedKeywords),
    opportunityReason: generateOpportunityReason(property, matchedKeywords),
    pricePerSqft: pricePerSqft,
    townAvgPricePerSqft: townAvgPrices[town] || 350,
    propertyType: mapPropertyType(property.description?.type),
    heatingType: "unknown",
    hasWetlands: 0,
    latitude: property.location?.address?.coordinate?.lat?.toString(),
    longitude: property.location?.address?.coordinate?.lon?.toString(),
    lotSize: formatLotSize(property.description?.lot_sqft),
  };
}

export async function searchPropertiesForTown(town: string): Promise<InsertListing[]> {
  if (!RAPIDAPI_KEY) {
    console.error("RAPIDAPI_KEY not configured");
    return [];
  }

  try {
    const requestBody = {
      limit: 100,
      offset: 0,
      city: town,
      state_code: "NJ",
      status: ["for_sale"],
      type: ["single_family", "land", "multi_family"],
      sort: {
        direction: "desc",
        field: "list_date"
      }
    };

    const response = await fetch(`https://${RAPIDAPI_HOST}/properties/v3/list`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-rapidapi-key": RAPIDAPI_KEY,
        "x-rapidapi-host": RAPIDAPI_HOST,
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      if (response.status === 429) {
        console.log(`Rate limited for ${town} - waiting 5 seconds and skipping`);
        await new Promise(resolve => setTimeout(resolve, 5000));
      } else {
        console.error(`API error for ${town}: ${response.status} ${response.statusText}`);
      }
      return [];
    }

    const payload: unknown = await response.json();
    const data: ApiResponse = isApiResponse(payload) ? payload : {};
    const results = data?.data?.home_search?.results || [];
    
    console.log(`Found ${results.length} listings in ${town}`);
    
    const listings: InsertListing[] = [];
    
    for (const property of results) {
      const listing = mapPropertyToListing(property, town);
      if (listing) {
        listings.push(listing);
      }
    }
    
    console.log(`Matched ${listings.length} investment opportunities in ${town}`);
    return listings;
  } catch (error) {
    console.error(`Error fetching properties for ${town}:`, error);
    return [];
  }
}

export async function fetchAllNJListings(): Promise<InsertListing[]> {
  const allListings: InsertListing[] = [];
  
  for (const town of NJ_TOWNS) {
    await new Promise(resolve => setTimeout(resolve, 1000)); // Rate limiting between towns (1 second)
    
    const townListings = await searchPropertiesForTown(town);
    allListings.push(...townListings);
  }
  
  console.log(`Total investment opportunities found: ${allListings.length}`);
  return allListings;
}

export async function testApiConnection(): Promise<boolean> {
  if (!RAPIDAPI_KEY) {
    console.error("RAPIDAPI_KEY not configured");
    return false;
  }

  try {
    const requestBody = {
      limit: 5,
      offset: 0,
      city: "Short Hills",
      state_code: "NJ",
      status: ["for_sale"]
    };

    const response = await fetch(`https://${RAPIDAPI_HOST}/properties/v3/list`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-rapidapi-key": RAPIDAPI_KEY,
        "x-rapidapi-host": RAPIDAPI_HOST,
      },
      body: JSON.stringify(requestBody),
    });

    if (response.ok) {
      const payload: unknown = await response.json();
      const data: ApiResponse = isApiResponse(payload) ? payload : {};
      const count = data?.data?.home_search?.count || 0;
      console.log(`RapidAPI connection successful - found ${count} properties in Short Hills`);
      return true;
    } else if (response.status === 429) {
      // Rate limited but API key is valid - return true to allow operation
      console.log("API rate limited (429) - key is valid but need to wait");
      return true;
    } else {
      console.error(`API test failed: ${response.status}`);
      return false;
    }
  } catch (error) {
    console.error("API connection error:", error);
    return false;
  }
}
