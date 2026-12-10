import { type InsertListing, NJ_TOWNS, PRIMARY_KEYWORDS, SECONDARY_KEYWORDS } from "@workspace/db";

const RENTCAST_API_KEY = process.env.RENTCAST_API_KEY;
const RENTCAST_BASE_URL = "https://api.rentcast.io/v1";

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

interface RentCastListing {
  id: string;
  formattedAddress: string;
  addressLine1: string;
  addressLine2?: string | null;
  city: string;
  state: string;
  zipCode: string;
  county?: string;
  latitude?: number;
  longitude?: number;
  propertyType?: string;
  bedrooms?: number;
  bathrooms?: number;
  squareFootage?: number;
  lotSize?: number;
  yearBuilt?: number;
  status?: string;
  price?: number;
  listingType?: string;
  listedDate?: string;
  removedDate?: string | null;
  lastSeenDate?: string;
  daysOnMarket?: number;
  mlsName?: string;
  mlsNumber?: string;
  listingAgent?: {
    name?: string;
    phone?: string;
    email?: string;
  };
  listingOffice?: {
    name?: string;
    phone?: string;
  };
  description?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isRentCastListing(value: unknown): value is RentCastListing {
  return isRecord(value) && typeof value.id === "string";
}

function calculateInvestmentScore(listing: RentCastListing, townMedian: number): number {
  let score = 0;
  const description = listing.description || "";
  
  if (listing.price && listing.squareFootage && listing.squareFootage > 0) {
    const pricePerSqft = listing.price / listing.squareFootage;
    const discount = ((townMedian - pricePerSqft) / townMedian) * 100;
    if (discount > 30) score += 40;
    else if (discount > 20) score += 30;
    else if (discount > 10) score += 20;
    else if (discount > 0) score += 10;
  }
  
  const yearBuilt = listing.yearBuilt;
  if (yearBuilt) {
    const age = new Date().getFullYear() - yearBuilt;
    if (age > 70) score += 25;
    else if (age > 50) score += 20;
    else if (age > 40) score += 15;
    else if (age > 30) score += 10;
  }
  
  const lotSqft = listing.lotSize;
  const sqft = listing.squareFootage;
  if (lotSqft && sqft && sqft > 0) {
    const ratio = lotSqft / sqft;
    if (ratio > 20) score += 20;
    else if (ratio > 10) score += 15;
    else if (ratio > 5) score += 10;
  }
  
  const listingType = (listing.listingType || "").toLowerCase();
  if (listingType.includes("foreclosure") || listingType.includes("short sale") || 
      listingType.includes("bank owned") || listingType.includes("reo")) {
    score += 15;
  }
  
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

function generateOpportunityReason(listing: RentCastListing, score: number, townMedian: number): string {
  const reasons: string[] = [];
  const city = listing.city || "Unknown";
  
  const listingType = (listing.listingType || "").toLowerCase();
  if (listingType.includes("foreclosure")) {
    reasons.push("Foreclosure");
  }
  if (listingType.includes("short sale")) {
    reasons.push("Short sale");
  }
  
  if (listing.price && listing.squareFootage && listing.squareFootage > 0) {
    const pricePerSqft = listing.price / listing.squareFootage;
    const discount = ((townMedian - pricePerSqft) / townMedian) * 100;
    if (discount > 20) {
      reasons.push(`${discount.toFixed(0)}% below market avg`);
    }
  }
  
  const yearBuilt = listing.yearBuilt;
  if (yearBuilt && (new Date().getFullYear() - yearBuilt) > 50) {
    reasons.push(`Built in ${yearBuilt} - potential teardown`);
  }
  
  const lotSqft = listing.lotSize;
  const sqft = listing.squareFootage;
  if (lotSqft && sqft && lotSqft / sqft > 15) {
    reasons.push("Large lot relative to structure");
  }
  
  if (reasons.length === 0) {
    return `Investment opportunity in ${city} - Score: ${score}/100`;
  }
  
  return `${reasons.join("; ")} in ${city}`;
}

function getMatchedKeywords(listing: RentCastListing): string[] {
  const keywords: string[] = [];
  
  const listingType = (listing.listingType || "").toLowerCase();
  if (listingType.includes("foreclosure")) keywords.push("foreclosure");
  if (listingType.includes("short sale")) keywords.push("short sale");
  
  const description = (listing.description || "").toLowerCase();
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

function generateZillowUrl(listing: RentCastListing): string {
  const searchAddress = encodeURIComponent(`${listing.addressLine1}, ${listing.city}, ${listing.state} ${listing.zipCode}`);
  return `https://www.zillow.com/homes/${searchAddress}_rb/`;
}

function mapRentCastToListing(listing: RentCastListing, town: string): InsertListing | null {
  if (!listing.id || !listing.price) return null;
  
  const townMedian = TOWN_MEDIAN_PRICES[town] || 400;
  const investmentScore = calculateInvestmentScore(listing, townMedian);
  
  if (investmentScore < 20) {
    return null;
  }
  
  const signalStrength = getSignalStrength(investmentScore);
  const matchedKeywords = getMatchedKeywords(listing);
  const zillowUrl = generateZillowUrl(listing);
  
  const sqft = listing.squareFootage || 0;
  const price = listing.price;
  const pricePerSqft = sqft > 0 ? Math.round(price / sqft) : undefined;
  
  const daysOnMarket = listing.daysOnMarket;
  
  let status: "new" | "updated" | "existing" = "existing";
  if (daysOnMarket !== undefined) {
    if (daysOnMarket <= 7) status = "new";
    else if (daysOnMarket <= 14) status = "updated";
  }
  
  const totalBaths = listing.bathrooms;
  
  return {
    zillowId: listing.id,
    address: listing.addressLine1 || listing.formattedAddress || "Unknown Address",
    town: town,
    price: price,
    sqft: sqft || undefined,
    bedrooms: listing.bedrooms,
    bathrooms: totalBaths,
    description: listing.description?.slice(0, 1000) || `Property listing in ${town}`,
    imageUrl: undefined,
    listingUrl: zillowUrl,
    status: status,
    signalStrength: signalStrength,
    matchedKeywords: JSON.stringify(matchedKeywords),
    opportunityReason: generateOpportunityReason(listing, investmentScore, townMedian),
    pricePerSqft: pricePerSqft,
    townAvgPricePerSqft: townMedian,
    propertyType: mapPropertyType(listing.propertyType),
    heatingType: "unknown",
    hasWetlands: 0,
    latitude: listing.latitude?.toString(),
    longitude: listing.longitude?.toString(),
    lotSize: formatLotSize(listing.lotSize),
    lotSqft: listing.lotSize,
    yearBuilt: listing.yearBuilt,
    daysOnMarket: daysOnMarket,
    investmentScore: investmentScore,
  };
}

export async function searchPropertiesForTown(town: string): Promise<InsertListing[]> {
  if (!RENTCAST_API_KEY) {
    console.error("RENTCAST_API_KEY not configured");
    return [];
  }

  try {
    const params = new URLSearchParams({
      city: town,
      state: "NJ",
      status: "Active",
      limit: "50",
    });

    const response = await fetch(`${RENTCAST_BASE_URL}/listings/sale?${params}`, {
      method: "GET",
      headers: {
        "Accept": "application/json",
        "X-Api-Key": RENTCAST_API_KEY,
      },
    });

    if (!response.ok) {
      if (response.status === 429) {
        console.log(`Rate limited for ${town}`);
      } else if (response.status === 402) {
        console.log(`API quota exhausted for ${town}`);
      } else {
        console.error(`RentCast API error for ${town}: ${response.status} ${response.statusText}`);
      }
      return [];
    }

    const payload: unknown = await response.json();
    const listings = Array.isArray(payload) ? payload.filter(isRentCastListing) : [];
    
    console.log(`RentCast: Found ${listings.length} listings in ${town}`);
    
    const investmentListings: InsertListing[] = [];
    
    for (const listing of listings) {
      const mapped = mapRentCastToListing(listing, town);
      if (mapped) {
        investmentListings.push(mapped);
      }
    }
    
    console.log(`RentCast: Matched ${investmentListings.length} investment opportunities in ${town}`);
    return investmentListings;
  } catch (error) {
    console.error(`Error fetching RentCast properties for ${town}:`, error);
    return [];
  }
}

export async function fetchAllNJListings(): Promise<InsertListing[]> {
  const allListings: InsertListing[] = [];
  
  for (const town of NJ_TOWNS) {
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    const townListings = await searchPropertiesForTown(town);
    allListings.push(...townListings);
  }
  
  console.log(`RentCast: Total investment opportunities found: ${allListings.length}`);
  return allListings;
}

export async function testApiConnection(): Promise<boolean> {
  if (!RENTCAST_API_KEY) {
    console.error("RENTCAST_API_KEY not configured");
    return false;
  }

  try {
    const params = new URLSearchParams({
      city: "Short Hills",
      state: "NJ",
      status: "Active",
      limit: "1",
    });

    const response = await fetch(`${RENTCAST_BASE_URL}/listings/sale?${params}`, {
      method: "GET",
      headers: {
        "Accept": "application/json",
        "X-Api-Key": RENTCAST_API_KEY,
      },
    });

    if (response.ok) {
      const payload: unknown = await response.json();
      const listings = Array.isArray(payload) ? payload.filter(isRentCastListing) : [];
      console.log(`RentCast API connection successful - found ${listings.length} properties`);
      return true;
    } else if (response.status === 429 || response.status === 402) {
      console.log("RentCast API rate limited or quota exhausted");
      return false;
    } else {
      console.error(`RentCast API test failed: ${response.status}`);
      return false;
    }
  } catch (error) {
    console.error("RentCast API connection error:", error);
    return false;
  }
}
