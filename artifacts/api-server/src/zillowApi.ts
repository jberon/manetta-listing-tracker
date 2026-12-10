import { type InsertListing, NJ_TOWNS, PRIMARY_KEYWORDS, SECONDARY_KEYWORDS } from "@workspace/db";

const RAPIDAPI_KEY = process.env.RAPIDAPI_KEY;
const RAPIDAPI_HOST = "realty-in-us.p.rapidapi.com";

// Town median prices per sqft (estimated from market data)
const TOWN_MEDIAN_PRICES: Record<string, number> = {
  "Short Hills": 550,
  "Bernardsville": 380,
  "Florham Park": 400,
  "Chatham": 480,
  "Morristown": 350,
  "Lake Hopatcong": 250,
  "Montville": 320,
  "Madison": 420,
  "Millburn": 520,
  "Basking Ridge": 410,
  "Mountain Lakes": 380,
  "Kinnelon": 300,
  "Harding": 500,
  "Spring Lake": 550,
};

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
      street_name?: string;
      street_number?: string;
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

function calculateInvestmentScore(property: PropertyResult, townMedian: number): number {
  let score = 0;
  const description = property.description?.text || "";
  
  // Factor 1: Price per sqft vs town median (max 40 points)
  if (property.list_price && property.description?.sqft && property.description.sqft > 0) {
    const pricePerSqft = property.list_price / property.description.sqft;
    const discount = ((townMedian - pricePerSqft) / townMedian) * 100;
    if (discount > 30) score += 40;
    else if (discount > 20) score += 30;
    else if (discount > 10) score += 20;
    else if (discount > 0) score += 10;
  }
  
  // Factor 2: Age of home - older = more likely teardown (max 25 points)
  const yearBuilt = property.description?.year_built;
  if (yearBuilt) {
    const age = new Date().getFullYear() - yearBuilt;
    if (age > 70) score += 25;
    else if (age > 50) score += 20;
    else if (age > 40) score += 15;
    else if (age > 30) score += 10;
  }
  
  // Factor 3: Lot size vs structure size ratio (max 20 points)
  const lotSqft = property.description?.lot_sqft;
  const sqft = property.description?.sqft;
  if (lotSqft && sqft && sqft > 0) {
    const ratio = lotSqft / sqft;
    if (ratio > 20) score += 20;
    else if (ratio > 10) score += 15;
    else if (ratio > 5) score += 10;
  }
  
  // Factor 4: Foreclosure/distressed (max 15 points)
  if (property.flags?.is_foreclosure || property.flags?.is_short_sale) {
    score += 15;
  }
  
  // Factor 5: Keyword matching (max 10 points)
  const lowerDesc = description.toLowerCase();
  const allKeywords = [...PRIMARY_KEYWORDS, ...SECONDARY_KEYWORDS];
  const matchedKeywords = allKeywords.filter(kw => lowerDesc.includes(kw.toLowerCase()));
  if (matchedKeywords.length > 0) {
    score += Math.min(matchedKeywords.length * 3, 10);
  }
  
  return Math.min(score, 100);
}

function getSignalStrength(score: number): "high" | "medium" | "low" {
  if (score >= 50) return "high";
  if (score >= 30) return "medium";
  return "low";
}

function generateOpportunityReason(property: PropertyResult, score: number, townMedian: number): string {
  const reasons: string[] = [];
  const city = property.location?.address?.city || "Unknown";
  
  if (property.flags?.is_foreclosure) {
    reasons.push("Foreclosure");
  }
  if (property.flags?.is_short_sale) {
    reasons.push("Short sale");
  }
  
  if (property.list_price && property.description?.sqft && property.description.sqft > 0) {
    const pricePerSqft = property.list_price / property.description.sqft;
    const discount = ((townMedian - pricePerSqft) / townMedian) * 100;
    if (discount > 20) {
      reasons.push(`${discount.toFixed(0)}% below market avg`);
    }
  }
  
  const yearBuilt = property.description?.year_built;
  if (yearBuilt && (new Date().getFullYear() - yearBuilt) > 50) {
    reasons.push(`Built in ${yearBuilt} - potential teardown`);
  }
  
  const lotSqft = property.description?.lot_sqft;
  const sqft = property.description?.sqft;
  if (lotSqft && sqft && lotSqft / sqft > 15) {
    reasons.push("Large lot relative to structure");
  }
  
  if (reasons.length === 0) {
    return `Investment opportunity in ${city} - Score: ${score}/100`;
  }
  
  return `${reasons.join("; ")} in ${city}`;
}

function getMatchedKeywords(property: PropertyResult): string[] {
  const keywords: string[] = [];
  
  if (property.flags?.is_foreclosure) keywords.push("foreclosure");
  if (property.flags?.is_short_sale) keywords.push("short sale");
  
  const description = (property.description?.text || "").toLowerCase();
  const allKeywords = [...PRIMARY_KEYWORDS, ...SECONDARY_KEYWORDS];
  const textMatches = allKeywords.filter(kw => description.includes(kw.toLowerCase()));
  
  const combined = [...keywords, ...textMatches];
  return combined.filter((kw, index) => combined.indexOf(kw) === index);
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
  const lower = type.toLowerCase();
  if (lower.includes("townhouse") || lower.includes("town")) return "townhouse";
  if (lower.includes("condo")) return "apartment";
  if (lower.includes("multi") || lower.includes("duplex")) return "multi-family";
  if (lower.includes("land") || lower.includes("lot")) return "land";
  if (lower.includes("coop")) return "coop";
  return "single-family";
}

function generateZillowUrl(property: PropertyResult): string {
  // Generate Zillow search URL from address
  const address = property.location?.address;
  if (address?.line && address?.city && address?.state_code && address?.postal_code) {
    const searchAddress = encodeURIComponent(`${address.line}, ${address.city}, ${address.state_code} ${address.postal_code}`);
    return `https://www.zillow.com/homes/${searchAddress}_rb/`;
  }
  // Fallback to Zillow home search for the city
  const city = property.location?.address?.city || "New Jersey";
  return `https://www.zillow.com/homes/${encodeURIComponent(city + ", NJ")}_rb/`;
}

function mapPropertyToListing(property: PropertyResult, town: string): InsertListing | null {
  if (!property.property_id || !property.list_price) return null;
  
  const townMedian = TOWN_MEDIAN_PRICES[town] || 400;
  const investmentScore = calculateInvestmentScore(property, townMedian);
  
  // Include properties with investment score >= 20 (lower threshold to get more results)
  if (investmentScore < 20) {
    return null;
  }
  
  const signalStrength = getSignalStrength(investmentScore);
  const matchedKeywords = getMatchedKeywords(property);
  
  // Generate Zillow URL instead of using Realtor URL
  const zillowUrl = generateZillowUrl(property);
  
  const sqft = property.description?.sqft || 0;
  const price = property.list_price;
  const pricePerSqft = sqft > 0 ? Math.round(price / sqft) : undefined;
  
  // Calculate days on market from list_date
  let daysOnMarket: number | undefined;
  if (property.list_date) {
    const listDate = new Date(property.list_date);
    daysOnMarket = Math.floor((Date.now() - listDate.getTime()) / (1000 * 60 * 60 * 24));
  }
  
  // Determine status based on days on market
  let status: "new" | "updated" | "existing" = "existing";
  if (daysOnMarket !== undefined) {
    if (daysOnMarket <= 7) status = "new";
    else if (daysOnMarket <= 14) status = "updated";
  }
  
  const photoUrl = property.primary_photo?.href || property.photos?.[0]?.href;
  
  const totalBaths = (property.description?.baths_full || 0) + 
                     ((property.description?.baths_half || 0) * 0.5) ||
                     property.description?.baths;
  
  return {
    zillowId: property.property_id,
    address: property.location?.address?.line || "Unknown Address",
    town: town,
    price: price,
    sqft: sqft || undefined,
    bedrooms: property.description?.beds,
    bathrooms: totalBaths,
    description: property.description?.text?.slice(0, 1000) || `Property listing in ${town}`,
    imageUrl: photoUrl,
    listingUrl: zillowUrl,
    status: status,
    signalStrength: signalStrength,
    matchedKeywords: JSON.stringify(matchedKeywords),
    opportunityReason: generateOpportunityReason(property, investmentScore, townMedian),
    pricePerSqft: pricePerSqft,
    townAvgPricePerSqft: townMedian,
    propertyType: mapPropertyType(property.description?.type),
    heatingType: "unknown",
    hasWetlands: 0,
    latitude: property.location?.address?.coordinate?.lat?.toString(),
    longitude: property.location?.address?.coordinate?.lon?.toString(),
    lotSize: formatLotSize(property.description?.lot_sqft),
    lotSqft: property.description?.lot_sqft,
    yearBuilt: property.description?.year_built,
    daysOnMarket: daysOnMarket,
    investmentScore: investmentScore,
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
        console.log(`Rate limited for ${town} - waiting 5 seconds`);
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
    await new Promise(resolve => setTimeout(resolve, 2000)); // 2 second delay between towns
    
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
      console.log(`API connection successful - found ${count} properties in Short Hills`);
      return true;
    } else if (response.status === 429) {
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
