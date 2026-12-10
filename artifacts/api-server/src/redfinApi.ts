import { type InsertListing, NJ_TOWNS, PRIMARY_KEYWORDS, SECONDARY_KEYWORDS, type TownAnalytics, type NJTown } from "@workspace/db";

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

// Redfin region IDs - extracted from Redfin URLs (city/borough IDs)
// Format: https://www.redfin.com/city/{region_id}/NJ/{town-name}
// Some use minorcivildivision instead of city: https://www.redfin.com/minorcivildivision/{id}/NJ/{township}
const TOWN_TO_REGION_ID: Record<string, string> = {
  "Short Hills": "34746",      // https://www.redfin.com/city/34746/NJ/Short-Hills
  "Bernardsville": "1489",     // https://www.redfin.com/city/1489/NJ/Bernardsville
  "Florham Park": "6151",      // https://www.redfin.com/city/6151/NJ/Florham-Park
  "Chatham": "3129",           // https://www.redfin.com/city/3129/NJ/Chatham
  "Morristown": "12345",       // https://www.redfin.com/city/12345/NJ/Morristown
  "Lake Hopatcong": "37827",   // https://www.redfin.com/city/37827/NJ/Lake-Hopatcong
  "Montville": "35825",        // https://www.redfin.com/city/35825/NJ/Montville
  "Madison": "10822",          // https://www.redfin.com/city/10822/NJ/Madison
  "Millburn": "34746",         // Use Short Hills ID - Short Hills is part of Millburn Township
  "Basking Ridge": "37791",    // https://www.redfin.com/city/37791/NJ/Basking-Ridge
  "Mountain Lakes": "12394",   // https://www.redfin.com/city/12394/NJ/Mountain-Lakes
  "Kinnelon": "9434",          // https://www.redfin.com/city/9434/NJ/Kinnelon
  "Harding": "37574",          // https://www.redfin.com/city/37574/NJ/New-Vernon (Harding Twp uses New Vernon)
  "Spring Lake": "17915",      // https://www.redfin.com/city/17915/NJ/Spring-Lake
};

// Only the most definitive negative keywords - let profit filtering handle edge cases
const NEGATIVE_KEYWORDS = [
  // Clear full renovation signals
  "fully renovated", "complete renovation", "total renovation",
  "completely remodeled", "fully remodeled", "gut renovation",
  
  // Move-in ready signals
  "move-in ready", "turnkey", "turn-key", "nothing to do",
  
  // Mint condition
  "mint condition", "pristine condition", "perfect condition",
  
  // New construction
  "new construction", "newly built", "brand new", "new build",
  "custom built 20", "recently built", "built in 202"
];

const TEARDOWN_KEYWORDS = [
  "tear down", "teardown", "tear-down", "scrape",
  "land value", "land only", "value in the land",
  "build your dream", "builder's delight", "builders delight",
  "subdividable", "subdivide", "subdivision potential",
  "knockdown", "knock down", "knock-down",
  "bring your architect", "bring your builder", "bring your plans",
  "development opportunity", "development potential",
  "lot value", "land opportunity", "estate lot"
];

interface RedfinProperty {
  propertyId?: number;
  listingId?: number;
  soldDate?: string;
  mlsId?: {
    value?: string;
  };
  price?: {
    value?: number;
  };
  beds?: number;
  baths?: number;
  sqFt?: {
    value?: number;
  };
  lotSize?: {
    value?: number;
  };
  yearBuilt?: {
    value?: number;
  };
  dom?: {
    value?: number;
  };
  streetLine?: {
    value?: string;
  };
  city?: string;
  state?: string;
  zip?: string;
  postalCode?: {
    value?: string;
  };
  url?: string;
  latLong?: {
    value?: {
      latitude?: number;
      longitude?: number;
    };
  };
  propertyType?: number;
  listingRemarks?: string;
  publicRecordsInfo?: {
    yearBuilt?: number;
    lotSize?: number;
    sqFt?: number;
  };
  photos?: string;
}

interface RedfinSearchResponse {
  payload?: {
    homes?: RedfinProperty[];
  };
}

function calculateInvestmentScore(property: RedfinProperty, townMedian: number): number {
  let score = 0;
  const description = property.listingRemarks || "";
  const lowerDesc = description.toLowerCase();
  const price = property.price?.value || 0;
  const sqft = property.sqFt?.value || property.publicRecordsInfo?.sqFt || 0;
  const lotSqft = property.lotSize?.value || property.publicRecordsInfo?.lotSize || 0;
  const yearBuilt = property.yearBuilt?.value || property.publicRecordsInfo?.yearBuilt;
  const lotAcres = lotSqft / 43560;
  
  // HARD DISQUALIFIERS - immediately reject "nice" homes
  const matchedNegative = NEGATIVE_KEYWORDS.filter(kw => lowerDesc.includes(kw.toLowerCase()));
  if (matchedNegative.length > 0) {
    return 0;
  }
  
  // Reject properties over $3M - these are luxury estates, not teardowns
  if (price > 3000000) {
    return 0;
  }
  
  // Reject newer construction (post-2000 is too new for teardown)
  // Properties from 1990-2000 may still be teardown candidates in premium towns
  if (yearBuilt && yearBuilt >= 2000) {
    return 0;
  }
  
  // Price per sqft check removed - profit filtering will catch overpriced properties
  // Premium towns naturally have higher price/sqft and shouldn't be auto-rejected
  
  // Check for teardown keywords (these override some restrictions)
  const matchedTeardown = TEARDOWN_KEYWORDS.filter(kw => lowerDesc.includes(kw.toLowerCase()));
  const hasTeardownKeywords = matchedTeardown.length > 0;
  
  // REQUIREMENTS for properties WITHOUT explicit teardown keywords
  if (!hasTeardownKeywords) {
    // Must be built before 1985 OR have decent lot (0.3+ acres)
    if (yearBuilt && yearBuilt > 1985 && lotAcres < 0.3) {
      return 0;
    }
    // Premium towns often have smaller lots - minimum 0.1 acres (4,350 sqft)
    if (lotAcres > 0 && lotAcres < 0.1) {
      return 0;
    }
  }
  
  // SCORING - prioritize teardown indicators
  if (hasTeardownKeywords) {
    score += 50 + (matchedTeardown.length * 10);
  }
  
  // Large lot bonus (critical for land value investment)
  if (lotAcres >= 2.0) score += 35;
  else if (lotAcres >= 1.0) score += 30;
  else if (lotAcres >= 0.5) score += 25;
  else if (lotAcres >= 0.25) score += 15;
  
  // Land-to-structure ratio (high ratio = land is the value)
  if (lotSqft && sqft && sqft > 0) {
    const landToStructureRatio = lotSqft / sqft;
    if (landToStructureRatio > 40) score += 30;
    else if (landToStructureRatio > 30) score += 25;
    else if (landToStructureRatio > 20) score += 20;
    else if (landToStructureRatio > 10) score += 15;
  }
  
  // Age bonus (older = more likely teardown)
  if (yearBuilt) {
    const age = new Date().getFullYear() - yearBuilt;
    if (age > 100) score += 35;
    else if (age > 80) score += 30;
    else if (age > 60) score += 25;
    else if (age > 50) score += 20;
  }
  
  // Price discount from market (significant discount = distressed)
  if (price > 0 && sqft > 0) {
    const pricePerSqft = price / sqft;
    const discount = ((townMedian - pricePerSqft) / townMedian) * 100;
    if (discount > 50) score += 30;
    else if (discount > 40) score += 25;
    else if (discount > 30) score += 20;
    else if (discount > 20) score += 15;
  }
  
  // Penalize large, well-built homes (not teardown candidates)
  if (sqft > 4000) score -= 25;
  else if (sqft > 3000) score -= 15;
  
  // Bonus for investment-related keywords
  const allKeywords = [...PRIMARY_KEYWORDS, ...SECONDARY_KEYWORDS];
  const matchedKeywords = allKeywords.filter(kw => lowerDesc.includes(kw.toLowerCase()));
  if (matchedKeywords.length > 0) {
    score += Math.min(matchedKeywords.length * 5, 20);
  }
  
  return Math.max(0, Math.min(score, 100));
}

function getSignalStrength(score: number): "high" | "medium" | "low" {
  if (score >= 50) return "high";
  if (score >= 30) return "medium";
  return "low";
}

function getMatchedKeywords(property: RedfinProperty): string[] {
  const description = (property.listingRemarks || "").toLowerCase();
  const allKeywords = [...TEARDOWN_KEYWORDS, ...PRIMARY_KEYWORDS, ...SECONDARY_KEYWORDS];
  const textMatches = allKeywords.filter(kw => description.includes(kw.toLowerCase()));
  return textMatches.filter((kw, index) => textMatches.indexOf(kw) === index);
}

function formatLotSize(lotSqft: number | undefined): string | undefined {
  if (!lotSqft) return undefined;
  if (lotSqft >= 43560) {
    const acres = (lotSqft / 43560).toFixed(2);
    return `${acres} acres`;
  }
  return `${lotSqft.toLocaleString()} sqft`;
}

function mapPropertyType(type: number | string | undefined): "single-family" | "townhouse" | "multi-family" | "land" | "apartment" | "coop" {
  if (type === undefined || type === null) return "single-family";
  
  if (typeof type === "number") {
    switch (type) {
      case 1: return "single-family";
      case 2: return "apartment";
      case 3: return "townhouse";
      case 4: return "multi-family";
      case 5: return "single-family";
      case 6: return "land";
      case 7: return "multi-family";
      case 8: return "coop";
      default: return "single-family";
    }
  }
  
  const lower = String(type).toLowerCase();
  if (lower.includes("townhouse") || lower.includes("town")) return "townhouse";
  if (lower.includes("condo")) return "apartment";
  if (lower.includes("multi") || lower.includes("duplex")) return "multi-family";
  if (lower.includes("land") || lower.includes("lot")) return "land";
  if (lower.includes("coop")) return "coop";
  return "single-family";
}

function generateOpportunityReason(property: RedfinProperty, score: number, townMedian: number): string {
  const reasons: string[] = [];
  const city = property.city || "Unknown";
  const price = property.price?.value || 0;
  const sqft = property.sqFt?.value || property.publicRecordsInfo?.sqFt || 0;
  const yearBuilt = property.yearBuilt?.value || property.publicRecordsInfo?.yearBuilt;
  const lotSqft = property.lotSize?.value || property.publicRecordsInfo?.lotSize || 0;
  const description = (property.listingRemarks || "").toLowerCase();
  
  const matchedTeardown = TEARDOWN_KEYWORDS.filter(kw => description.includes(kw.toLowerCase()));
  if (matchedTeardown.length > 0) {
    reasons.push("TEARDOWN CANDIDATE");
  }
  
  const lotAcres = lotSqft / 43560;
  if (lotAcres >= 0.5) {
    reasons.push(`${lotAcres.toFixed(2)} acre lot`);
  }
  
  if (lotSqft && sqft && lotSqft / sqft > 20) {
    reasons.push("Land value exceeds structure");
  }
  
  if (yearBuilt && (new Date().getFullYear() - yearBuilt) > 60) {
    reasons.push(`Built ${yearBuilt} - dated structure`);
  }
  
  if (price > 0 && sqft > 0) {
    const pricePerSqft = price / sqft;
    const discount = ((townMedian - pricePerSqft) / townMedian) * 100;
    if (discount > 25) {
      reasons.push(`${discount.toFixed(0)}% below market`);
    }
  }
  
  if (reasons.length === 0) {
    return `Investment opportunity in ${city} - Score: ${score}/100`;
  }
  
  return `${reasons.join(" | ")} in ${city}`;
}

function generateRedfinUrl(property: RedfinProperty): string {
  const address = property.streetLine?.value || "";
  const city = property.city || "";
  const state = property.state || "NJ";
  const zip = property.zip || property.postalCode?.value || "";
  
  const slug = address.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  const citySlug = city.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  
  return `https://www.redfin.com/${state}/${citySlug}/${slug}/home/${property.propertyId || 0}`;
}

function mapRedfinToListing(property: RedfinProperty, town: string): InsertListing | null {
  const price = property.price?.value;
  if (!price) return null;
  
  // HARD FILTER: Reject properties over $3M - these are luxury estates, not teardowns
  if (price > 3000000) {
    return null;
  }
  
  if (property.state && property.state !== "NJ") {
    return null;
  }
  
  const townMedian = TOWN_MEDIAN_PRICES[town] || 400;
  const investmentScore = calculateInvestmentScore(property, townMedian);
  
  // Lower threshold to 15 to capture more opportunities across all towns
  // Profit filtering at display time will handle the final quality check
  if (investmentScore < 15) {
    return null;
  }
  
  const signalStrength = getSignalStrength(investmentScore);
  const matchedKeywords = getMatchedKeywords(property);
  const redfinUrl = generateRedfinUrl(property);
  
  const sqft = property.sqFt?.value || property.publicRecordsInfo?.sqFt || 0;
  const pricePerSqft = sqft > 0 ? Math.round(price / sqft) : undefined;
  const daysOnMarket = property.dom?.value;
  const lotSqft = property.lotSize?.value || property.publicRecordsInfo?.lotSize;
  const yearBuilt = property.yearBuilt?.value || property.publicRecordsInfo?.yearBuilt;
  
  let status: "new" | "updated" | "existing" = "existing";
  if (daysOnMarket !== undefined) {
    if (daysOnMarket <= 7) status = "new";
    else if (daysOnMarket <= 14) status = "updated";
  }
  
  const propertyId = String(property.propertyId || property.mlsId?.value || `${town}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const photoUrl = undefined;
  
  return {
    zillowId: propertyId,
    address: property.streetLine?.value || "Unknown Address",
    town: town,
    price: price,
    sqft: sqft || undefined,
    bedrooms: property.beds,
    bathrooms: property.baths ? Math.floor(property.baths) : undefined,
    description: property.listingRemarks?.slice(0, 1000) || `Property listing in ${town}`,
    imageUrl: photoUrl,
    listingUrl: redfinUrl,
    status: status,
    signalStrength: signalStrength,
    matchedKeywords: JSON.stringify(matchedKeywords),
    opportunityReason: generateOpportunityReason(property, investmentScore, townMedian),
    pricePerSqft: pricePerSqft,
    townAvgPricePerSqft: townMedian,
    propertyType: mapPropertyType(property.propertyType),
    heatingType: "unknown",
    hasWetlands: 0,
    latitude: property.latLong?.value?.latitude?.toString(),
    longitude: property.latLong?.value?.longitude?.toString(),
    lotSize: formatLotSize(lotSqft),
    lotSqft: lotSqft,
    yearBuilt: yearBuilt,
    daysOnMarket: daysOnMarket,
    investmentScore: investmentScore,
  };
}

export async function searchPropertiesForTown(town: string): Promise<InsertListing[]> {
  const regionId = TOWN_TO_REGION_ID[town];
  if (!regionId) {
    console.log(`No region ID for ${town}, skipping`);
    return [];
  }

  try {
    const searchUrl = `https://www.redfin.com/stingray/api/gis?al=1&include_nearby_homes=true&num_homes=200&ord=redfin-recommended-asc&page_number=1&region_id=${regionId}&region_type=6&sf=1,2,3,5,6,7&status=1&uipt=1,2,3,4,5,6,7,8&v=8`;
    
    const response = await fetch(searchUrl, {
      headers: {
        "Accept": "*/*",
        "Accept-Language": "en-US,en;q=0.9",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
    });

    if (!response.ok) {
      console.error(`Redfin API error for ${town}: ${response.status}`);
      return [];
    }

    const text = await response.text();
    const jsonStr = text.replace(/^\{\}&&/, '');
    
    let data: RedfinSearchResponse;
    try {
      data = JSON.parse(jsonStr);
    } catch (e) {
      console.error(`Failed to parse Redfin response for ${town}:`, e);
      return [];
    }
    
    const homes = data?.payload?.homes || [];
    console.log(`Redfin: Found ${homes.length} listings in ${town}`);
    
    const investmentListings: InsertListing[] = [];
    
    for (const property of homes) {
      const mapped = mapRedfinToListing(property, town);
      if (mapped) {
        investmentListings.push(mapped);
      }
    }
    
    console.log(`Redfin: Matched ${investmentListings.length} investment opportunities in ${town}`);
    return investmentListings;
  } catch (error) {
    console.error(`Error fetching Redfin properties for ${town}:`, error);
    return [];
  }
}

export async function fetchAllNJListings(): Promise<InsertListing[]> {
  const allListings: InsertListing[] = [];
  
  for (const town of NJ_TOWNS) {
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    const townListings = await searchPropertiesForTown(town);
    allListings.push(...townListings);
  }
  
  console.log(`Redfin: Total investment opportunities found: ${allListings.length}`);
  return allListings;
}

export interface SoldProperty {
  address: string;
  price: number;
  soldDate: string;
  sqft: number;
  pricePerSqft: number;
  beds: number;
  baths: number;
  distance: string;
  url?: string;
}

export async function fetchNearbyComparables(lat: number, lng: number, radius: number = 0.5): Promise<SoldProperty[]> {
  try {
    const minLat = lat - (radius / 69);
    const maxLat = lat + (radius / 69);
    const minLng = lng - (radius / (69 * Math.cos(lat * Math.PI / 180)));
    const maxLng = lng + (radius / (69 * Math.cos(lat * Math.PI / 180)));
    
    const searchUrl = `https://www.redfin.com/stingray/api/gis?al=1&num_homes=20&ord=days-on-redfin-asc&sf=1,2,3,5,6,7&status=9&sold_within_days=180&uipt=1,2,3,4,5,6,7,8&v=8&lat_min=${minLat}&lat_max=${maxLat}&lng_min=${minLng}&lng_max=${maxLng}`;
    
    const response = await fetch(searchUrl, {
      headers: {
        "Accept": "*/*",
        "Accept-Language": "en-US,en;q=0.9",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
    });

    if (!response.ok) {
      console.error(`Redfin sold search error: ${response.status}`);
      return [];
    }

    const text = await response.text();
    const jsonStr = text.replace(/^\{\}&&/, '');
    
    let data: RedfinSearchResponse;
    try {
      data = JSON.parse(jsonStr);
    } catch (e) {
      console.error("Failed to parse Redfin sold response:", e);
      return [];
    }
    
    const homes = data?.payload?.homes || [];
    const comps: SoldProperty[] = [];
    
    for (const home of homes) {
      // Skip properties without a valid sold date
      if (!home.soldDate || home.soldDate === "") {
        continue;
      }
      
      const price = home.price?.value || 0;
      const sqft = home.sqFt?.value || home.publicRecordsInfo?.sqFt || 0;
      const homeLat = home.latLong?.value?.latitude || 0;
      const homeLng = home.latLong?.value?.longitude || 0;
      
      const distanceMiles = Math.sqrt(
        Math.pow((homeLat - lat) * 69, 2) + 
        Math.pow((homeLng - lng) * 69 * Math.cos(lat * Math.PI / 180), 2)
      );
      
      // Construct URL if available
      let url: string | undefined;
      if (home.url) {
        url = `https://www.redfin.com${home.url}`;
      } else if (home.listingId) {
        const addressSlug = (home.streetLine?.value || 'property').toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
        url = `https://www.redfin.com/NJ/${addressSlug}/home/${home.listingId}`;
      }
      
      comps.push({
        address: home.streetLine?.value || "Unknown",
        price: price,
        soldDate: home.soldDate,
        sqft: sqft,
        pricePerSqft: sqft > 0 ? Math.round(price / sqft) : 0,
        beds: home.beds || 0,
        baths: home.baths || 0,
        distance: `${distanceMiles.toFixed(2)} mi`,
        url,
      });
      
      // Only take up to 10 valid sales
      if (comps.length >= 10) break;
    }
    
    return comps.sort((a, b) => parseFloat(a.distance) - parseFloat(b.distance));
  } catch (error) {
    console.error("Error fetching comparables:", error);
    return [];
  }
}

export interface RenovatedSoldProperty {
  address: string;
  price: number;
  soldDate: string;
  sqft: number;
  pricePerSqft: number;
  beds: number;
  baths: number;
  yearBuilt?: number;
  distance: string;
  isNewConstruction: boolean;
}

// Fetch recently sold renovated/new construction homes for market comparison
export async function fetchRecentlyRenovatedSold(lat: number, lng: number, radius: number = 1.0): Promise<RenovatedSoldProperty[]> {
  try {
    const minLat = lat - (radius / 69);
    const maxLat = lat + (radius / 69);
    const minLng = lng - (radius / (69 * Math.cos(lat * Math.PI / 180)));
    const maxLng = lng + (radius / (69 * Math.cos(lat * Math.PI / 180)));
    
    // Search for recently sold homes in the area - we'll filter for renovated/new builds
    const searchUrl = `https://www.redfin.com/stingray/api/gis?al=1&num_homes=50&ord=days-on-redfin-asc&sf=1,2,3,5,6,7&status=9&sold_within_days=365&uipt=1,2,3,4,5,6,7,8&v=8&lat_min=${minLat}&lat_max=${maxLat}&lng_min=${minLng}&lng_max=${maxLng}`;
    
    const response = await fetch(searchUrl, {
      headers: {
        "Accept": "*/*",
        "Accept-Language": "en-US,en;q=0.9",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
    });

    if (!response.ok) {
      console.error(`Redfin renovated sold search error: ${response.status}`);
      return [];
    }

    const text = await response.text();
    const jsonStr = text.replace(/^\{\}&&/, '');
    
    let data: RedfinSearchResponse;
    try {
      data = JSON.parse(jsonStr);
    } catch (e) {
      console.error("Failed to parse Redfin renovated sold response:", e);
      return [];
    }
    
    const homes = data?.payload?.homes || [];
    const renovated: RenovatedSoldProperty[] = [];
    const currentYear = new Date().getFullYear();
    
    for (const home of homes) {
      // Skip properties without a valid sold date
      if (!home.soldDate || home.soldDate === "") {
        continue;
      }
      
      const price = home.price?.value || 0;
      const sqft = home.sqFt?.value || home.publicRecordsInfo?.sqFt || 0;
      const yearBuilt = home.yearBuilt?.value || home.publicRecordsInfo?.yearBuilt;
      const homeLat = home.latLong?.value?.latitude || 0;
      const homeLng = home.latLong?.value?.longitude || 0;
      const description = home.listingRemarks?.toLowerCase() || "";
      
      // Filter for renovated or new construction homes
      const isNewConstruction = yearBuilt && (currentYear - yearBuilt <= 3);
      const isRenovated = description.includes("renovated") || 
                          description.includes("remodeled") || 
                          description.includes("updated") ||
                          description.includes("new kitchen") ||
                          description.includes("new construction") ||
                          description.includes("custom built") ||
                          description.includes("recently built");
      
      // Only include if it's new construction or renovated, and has high price per sqft
      const pricePerSqft = sqft > 0 ? Math.round(price / sqft) : 0;
      if ((isNewConstruction || isRenovated) && pricePerSqft > 300 && price > 500000) {
        const distanceMiles = Math.sqrt(
          Math.pow((homeLat - lat) * 69, 2) + 
          Math.pow((homeLng - lng) * 69 * Math.cos(lat * Math.PI / 180), 2)
        );
        
        renovated.push({
          address: home.streetLine?.value || "Unknown",
          price: price,
          soldDate: home.soldDate,
          sqft: sqft,
          pricePerSqft: pricePerSqft,
          beds: home.beds || 0,
          baths: home.baths || 0,
          yearBuilt: yearBuilt,
          distance: `${distanceMiles.toFixed(2)} mi`,
          isNewConstruction: !!isNewConstruction,
        });
      }
    }
    
    // Sort by price per sqft (highest first) to show premium renovations
    return renovated.sort((a, b) => b.pricePerSqft - a.pricePerSqft).slice(0, 10);
  } catch (error) {
    console.error("Error fetching renovated sold homes:", error);
    return [];
  }
}

export async function testApiConnection(): Promise<boolean> {
  try {
    const searchUrl = `https://www.redfin.com/stingray/api/gis?al=1&num_homes=1&region_id=51975&region_type=6&sf=1,2,3,5,6,7&status=1&uipt=1,2,3,4,5,6,7,8&v=8`;
    
    const response = await fetch(searchUrl, {
      headers: {
        "Accept": "*/*",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
    });

    if (response.ok) {
      console.log("Redfin API connection successful");
      return true;
    } else {
      console.error(`Redfin API test failed: ${response.status}`);
      return false;
    }
  } catch (error) {
    console.error("Redfin API connection error:", error);
    return false;
  }
}

export async function fetchTownStats(town: string): Promise<TownAnalytics | null> {
  const regionId = TOWN_TO_REGION_ID[town];
  if (!regionId) return null;

  try {
    // Fetch active listings
    const activeUrl = `https://www.redfin.com/stingray/api/gis?al=1&num_homes=100&region_id=${regionId}&region_type=6&sf=1,2,3,5,6,7&status=1&uipt=1,2,3,4,5,6,7,8&v=8`;
    const activeRes = await fetch(activeUrl, {
      headers: {
        "Accept": "*/*",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
    });

    let totalListings = 0;
    let teardownCount = 0;
    let totalPrice = 0;
    let totalPricePerSqft = 0;
    let totalLotSize = 0;
    let priceCount = 0;
    let sqftCount = 0;
    let lotCount = 0;
    let minPrice = Infinity;
    let maxPrice = 0;

    if (activeRes.ok) {
      const text = await activeRes.text();
      const jsonStr = text.replace(/^\{\}&&/, '');
      const data = JSON.parse(jsonStr);
      const homes = data?.payload?.homes || [];
      
      totalListings = homes.length;
      const townMedian = TOWN_MEDIAN_PRICES[town] || 400;

      for (const home of homes) {
        const price = home.price?.value || 0;
        const sqft = home.sqFt?.value || 0;
        const lotSqft = home.lotSize?.value || 0;

        if (price > 0) {
          totalPrice += price;
          priceCount++;
          if (price < minPrice) minPrice = price;
          if (price > maxPrice) maxPrice = price;
        }
        if (price > 0 && sqft > 0) {
          totalPricePerSqft += price / sqft;
          sqftCount++;
        }
        if (lotSqft > 0) {
          totalLotSize += lotSqft / 43560; // Convert to acres
          lotCount++;
        }

        // Check if it qualifies as teardown
        const score = calculateInvestmentScore(home, townMedian);
        if (score >= 40) {
          teardownCount++;
        }
      }
    }

    // Fetch recent sales
    const soldUrl = `https://www.redfin.com/stingray/api/gis?al=1&num_homes=10&region_id=${regionId}&region_type=6&sf=1,2,3,5,6,7&status=9&sold_within_days=180&uipt=1,2,3,4,5,6,7,8&v=8`;
    const soldRes = await fetch(soldUrl, {
      headers: {
        "Accept": "*/*",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
    });

    const recentSales: { address: string; price: number; soldDate: string; sqft?: number; url?: string }[] = [];

    if (soldRes.ok) {
      const text = await soldRes.text();
      const jsonStr = text.replace(/^\{\}&&/, '');
      const data = JSON.parse(jsonStr);
      const homes = data?.payload?.homes || [];

      for (const home of homes) {
        // Skip properties without a valid sold date (they're not actually sold)
        if (!home.soldDate || home.soldDate === "" || home.soldDate === "Recent") {
          continue;
        }
        
        // Construct Redfin URL from home data
        let url: string | undefined;
        if (home.url) {
          url = `https://www.redfin.com${home.url}`;
        } else if (home.listingId) {
          url = `https://www.redfin.com/NJ/${town.toLowerCase().replace(/\s+/g, '-')}/${home.streetLine?.value?.toLowerCase().replace(/\s+/g, '-') || 'property'}/home/${home.listingId}`;
        }
        
        recentSales.push({
          address: home.streetLine?.value || "Unknown",
          price: home.price?.value || 0,
          soldDate: home.soldDate,
          sqft: home.sqFt?.value,
          url,
        });
        
        // Only take up to 5 valid sales
        if (recentSales.length >= 5) break;
      }
    }

    return {
      town: town as NJTown,
      totalListings,
      teardownOpportunities: teardownCount,
      avgPrice: priceCount > 0 ? Math.round(totalPrice / priceCount) : 0,
      avgPricePerSqft: sqftCount > 0 ? Math.round(totalPricePerSqft / sqftCount) : 0,
      avgLotSize: lotCount > 0 ? parseFloat((totalLotSize / lotCount).toFixed(2)) : 0,
      recentSales,
      priceRange: {
        min: minPrice === Infinity ? 0 : minPrice,
        max: maxPrice,
      },
    };
  } catch (error) {
    console.error(`Error fetching stats for ${town}:`, error);
    return null;
  }
}

// Fetch sold-only analytics for a town (used by "Recently Sold" toggle)
export interface TownSoldAnalytics {
  town: string;
  totalSold: number;
  avgPrice: number;
  avgPricePerSqft: number;
  avgLotSize: number;
  recentSales: { address: string; price: number; soldDate: string; sqft?: number; url?: string }[];
}

// Helper function to parse CSV line with proper handling of quoted fields
function parseCSVLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;
  
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  fields.push(current.trim());
  
  return fields;
}

export async function fetchTownSoldOnly(town: string): Promise<TownSoldAnalytics | null> {
  const regionId = TOWN_TO_REGION_ID[town];
  if (!regionId) return null;

  try {
    // Use CSV endpoint which clearly distinguishes "PAST SALE" (sold) from "MLS Listing" (active)
    const soldUrl = `https://www.redfin.com/stingray/api/gis-csv?al=1&num_homes=100&region_id=${regionId}&region_type=6&sf=1,2,3,5,6,7&sold_within_days=180&uipt=1,2,3,4,5,6,7,8&v=8`;
    const soldRes = await fetch(soldUrl, {
      headers: {
        "Accept": "*/*",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
    });

    if (!soldRes.ok) {
      console.error(`Sold API error for ${town}: ${soldRes.status}`);
      return null;
    }

    const csvText = await soldRes.text();
    const lines = csvText.split('\n');
    
    // Skip header row and disclaimer row
    const dataLines = lines.slice(1).filter(line => line.trim() && !line.includes('In accordance with local MLS rules'));

    let totalPrice = 0;
    let totalPricePerSqft = 0;
    let totalLotSize = 0;
    let priceCount = 0;
    let sqftCount = 0;
    let lotCount = 0;

    const recentSales: { address: string; price: number; soldDate: string; sqft?: number; url?: string }[] = [];

    for (const line of dataLines) {
      // Parse CSV line (handle quoted fields)
      const fields = parseCSVLine(line);
      if (fields.length < 20) continue;
      
      const saleType = fields[0]; // SALE TYPE
      const soldDate = fields[1]; // SOLD DATE
      const address = fields[3]; // ADDRESS
      const price = parseInt(fields[7], 10); // PRICE
      const sqft = parseInt(fields[11], 10); // SQUARE FEET
      const lotSize = parseInt(fields[12], 10); // LOT SIZE
      const status = fields[17]; // STATUS
      const url = fields[20]; // URL
      
      // Only include PAST SALE with Sold status - these are actually sold properties
      if (saleType !== 'PAST SALE' || status !== 'Sold') {
        continue;
      }
      
      // Skip if no valid sold date
      if (!soldDate || soldDate.trim() === '') {
        continue;
      }

      if (price > 0) {
        totalPrice += price;
        priceCount++;
      }
      if (price > 0 && sqft > 0) {
        totalPricePerSqft += price / sqft;
        sqftCount++;
      }
      if (lotSize > 0) {
        totalLotSize += lotSize / 43560; // Convert to acres
        lotCount++;
      }

      recentSales.push({
        address: address || "Unknown",
        price: price,
        soldDate: soldDate, // Already formatted like "August-25-2025"
        sqft: sqft > 0 ? sqft : undefined,
        url: url || undefined,
      });
    }

    return {
      town,
      totalSold: recentSales.length,
      avgPrice: priceCount > 0 ? Math.round(totalPrice / priceCount) : 0,
      avgPricePerSqft: sqftCount > 0 ? Math.round(totalPricePerSqft / sqftCount) : 0,
      avgLotSize: lotCount > 0 ? parseFloat((totalLotSize / lotCount).toFixed(2)) : 0,
      recentSales: recentSales.slice(0, 5), // Return top 5 for display
    };
  } catch (error) {
    console.error(`Error fetching sold data for ${town}:`, error);
    return null;
  }
}

export interface SoldPropertyDetail {
  address: string;
  price: number;
  sqft?: number;
  pricePerSqft?: number;
  soldDate: string;
  url: string;
}

export interface SalesHistoryMonth {
  month: string;
  sales: number;
  medianPrice: number;
  avgPricePerSqft: number;
  totalVolume: number;
  properties: SoldPropertyDetail[];
}

export interface TownSalesHistory {
  town: string;
  monthlyData: SalesHistoryMonth[];
  summary: {
    totalSales: number;
    avgPrice: number;
    avgPricePerSqft: number;
    priceChange12Mo: number;
  };
}

export async function fetchTownSalesHistory(town: string): Promise<TownSalesHistory> {
  const regionId = TOWN_TO_REGION_ID[town];
  if (!regionId) {
    return {
      town,
      monthlyData: [],
      summary: {
        totalSales: 0,
        avgPrice: 0,
        avgPricePerSqft: 0,
        priceChange12Mo: 0,
      },
    };
  }

  try {
    // Use CSV endpoint which is more reliable for sold listings
    const soldUrl = `https://www.redfin.com/stingray/api/gis-csv?al=1&num_homes=350&region_id=${regionId}&region_type=6&status=9&sold_within_days=365&v=8`;
    
    // Also fetch currently active listings to filter out relisted properties
    const activeUrl = `https://www.redfin.com/stingray/api/gis?al=1&num_homes=200&region_id=${regionId}&region_type=6&sf=1,2,3,5,6,7&status=1&uipt=1,2,3,4,5,6,7,8&v=8`;
    
    const [soldRes, activeRes] = await Promise.all([
      fetch(soldUrl, {
        headers: {
          "Accept": "*/*",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        },
      }),
      fetch(activeUrl, {
        headers: {
          "Accept": "*/*",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        },
      }),
    ]);

    if (!soldRes.ok) {
      console.error(`Failed to fetch sales history for ${town}: ${soldRes.status}`);
      return {
        town,
        monthlyData: [],
        summary: {
          totalSales: 0,
          avgPrice: 0,
          avgPricePerSqft: 0,
          priceChange12Mo: 0,
        },
      };
    }

    // Parse CSV response
    const csvText = await soldRes.text();
    const lines = csvText.split('\n');
    
    // Find header line (skip disclaimer lines)
    let headerIndex = 0;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].startsWith('SALE TYPE') || lines[i].includes('SOLD DATE')) {
        headerIndex = i;
        break;
      }
    }
    
    const headers = lines[headerIndex].split(',').map(h => h.replace(/"/g, '').trim());
    const dataLines = lines.slice(headerIndex + 1).filter(line => line.trim() && !line.startsWith('"In accordance'));
    
    // Parse sold homes from CSV
    interface CsvHome {
      address: string;
      city: string;
      price: number;
      sqft: number;
      soldDate: string;
      url: string;
      pricePerSqft: number;
    }
    
    const soldHomes: CsvHome[] = [];
    
    for (const line of dataLines) {
      // Parse CSV line handling quoted values
      const values: string[] = [];
      let current = '';
      let inQuotes = false;
      
      for (const char of line) {
        if (char === '"') {
          inQuotes = !inQuotes;
        } else if (char === ',' && !inQuotes) {
          values.push(current.trim());
          current = '';
        } else {
          current += char;
        }
      }
      values.push(current.trim());
      
      const record: Record<string, string> = {};
      headers.forEach((h, i) => {
        record[h] = values[i] || '';
      });
      
      const address = record['ADDRESS'] || '';
      const price = parseInt(record['PRICE']?.replace(/[^0-9]/g, '') || '0', 10);
      const sqft = parseInt(record['SQUARE FEET']?.replace(/[^0-9]/g, '') || '0', 10);
      const soldDateStr = record['SOLD DATE'] || '';
      const url = record['URL (SEE https://www.redfin.com/buy-a-home/comparative-market-analysis FOR INFO ON PRICING)'] || '';
      const pricePerSqft = parseInt(record['$/SQUARE FEET']?.replace(/[^0-9]/g, '') || '0', 10);
      
      if (address && price > 0 && soldDateStr) {
        soldHomes.push({
          address,
          city: record['CITY'] || town,
          price,
          sqft,
          soldDate: soldDateStr,
          url,
          pricePerSqft: pricePerSqft || (sqft > 0 ? Math.round(price / sqft) : 0),
        });
      }
    }
    
    // Build a set of currently active listing addresses to filter out
    const activeAddresses = new Set<string>();
    if (activeRes.ok) {
      try {
        const activeText = await activeRes.text();
        const activeJsonStr = activeText.replace(/^\{\}&&/, '');
        const activeData = JSON.parse(activeJsonStr);
        const activeHomes = activeData?.payload?.homes || [];
        
        for (const home of activeHomes) {
          const address = (home.streetLine?.value || home.streetAddress || '').toLowerCase().trim();
          if (address) {
            activeAddresses.add(address);
          }
        }
      } catch (e) {
        console.error('Error parsing active listings:', e);
      }
    }
    
    // Filter sold homes to exclude any that are currently for sale again
    const homes = soldHomes.filter((home) => {
      const address = home.address.toLowerCase().trim();
      return !activeAddresses.has(address);
    });

    // Group by month
    const monthlyGroups: Record<string, { prices: number[]; pricePerSqft: number[]; properties: SoldPropertyDetail[] }> = {};
    
    for (const home of homes) {
      // Parse sold date (format: "June-20-2025" or similar)
      const soldDateParts = home.soldDate.match(/(\w+)-(\d+)-(\d+)/);
      if (!soldDateParts) continue;
      
      const monthNames: Record<string, number> = {
        'January': 1, 'February': 2, 'March': 3, 'April': 4, 'May': 5, 'June': 6,
        'July': 7, 'August': 8, 'September': 9, 'October': 10, 'November': 11, 'December': 12
      };
      
      const monthNum = monthNames[soldDateParts[1]] || 1;
      const year = parseInt(soldDateParts[3], 10);
      const monthKey = `${year}-${String(monthNum).padStart(2, '0')}`;

      if (!monthlyGroups[monthKey]) {
        monthlyGroups[monthKey] = { prices: [], pricePerSqft: [], properties: [] };
      }
      monthlyGroups[monthKey].prices.push(home.price);
      if (home.pricePerSqft > 0) {
        monthlyGroups[monthKey].pricePerSqft.push(home.pricePerSqft);
      }
      
      monthlyGroups[monthKey].properties.push({
        address: home.address,
        price: home.price,
        sqft: home.sqft > 0 ? home.sqft : undefined,
        pricePerSqft: home.pricePerSqft > 0 ? home.pricePerSqft : undefined,
        soldDate: home.soldDate,
        url: home.url,
      });
    }

    // Convert to array and sort
    const monthlyData: SalesHistoryMonth[] = Object.entries(monthlyGroups)
      .map(([month, data]) => {
        const sortedPrices = [...data.prices].sort((a, b) => a - b);
        const medianIdx = Math.floor(sortedPrices.length / 2);
        const medianPrice = sortedPrices.length % 2 === 0
          ? (sortedPrices[medianIdx - 1] + sortedPrices[medianIdx]) / 2
          : sortedPrices[medianIdx];

        return {
          month,
          sales: data.prices.length,
          medianPrice: Math.round(medianPrice),
          avgPricePerSqft: data.pricePerSqft.length > 0
            ? Math.round(data.pricePerSqft.reduce((a, b) => a + b, 0) / data.pricePerSqft.length)
            : 0,
          totalVolume: data.prices.reduce((a, b) => a + b, 0),
          properties: data.properties.sort((a, b) => b.price - a.price),
        };
      })
      .sort((a, b) => a.month.localeCompare(b.month));

    // Calculate summary from CSV homes
    const allPrices = homes.filter((h) => h.price > 0).map((h) => h.price);
    const allPricePerSqft = homes
      .filter((h) => h.pricePerSqft > 0)
      .map((h) => h.pricePerSqft);

    // Calculate 12-month price change
    let priceChange12Mo = 0;
    if (monthlyData.length >= 2) {
      const firstMonth = monthlyData[0];
      const lastMonth = monthlyData[monthlyData.length - 1];
      if (firstMonth.medianPrice > 0) {
        priceChange12Mo = Math.round(((lastMonth.medianPrice - firstMonth.medianPrice) / firstMonth.medianPrice) * 100);
      }
    }

    return {
      town,
      monthlyData,
      summary: {
        totalSales: allPrices.length,
        avgPrice: allPrices.length > 0 ? Math.round(allPrices.reduce((a: number, b: number) => a + b, 0) / allPrices.length) : 0,
        avgPricePerSqft: allPricePerSqft.length > 0 ? Math.round(allPricePerSqft.reduce((a: number, b: number) => a + b, 0) / allPricePerSqft.length) : 0,
        priceChange12Mo,
      },
    };
  } catch (error) {
    console.error(`Error fetching sales history for ${town}:`, error);
    return {
      town,
      monthlyData: [],
      summary: {
        totalSales: 0,
        avgPrice: 0,
        avgPricePerSqft: 0,
        priceChange12Mo: 0,
      },
    };
  }
}
