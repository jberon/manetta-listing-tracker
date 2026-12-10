import { 
  type User, 
  type InsertUser,
  type Listing,
  type InsertListing,
  type ApiListing,
  type ListingFilter,
  type NJTown,
  type SavedProperty,
  type InsertSavedProperty,
  type TrainingSample,
  type InsertTrainingSample,
  type RemovalFeedback,
  type InsertRemovalFeedback,
  type SearchAlert,
  type InsertSearchAlert,
  type PriceHistory,
  type AlertNotification,
  type BigProject,
  type InsertBigProject,
  type TownAnalysisCache,
  type ListingNote,
  type InsertListingNote,
  users,
  listings,
  savedProperties,
  trainingSamples,
  removalFeedback,
  searchAlerts,
  priceHistory,
  alertNotifications,
  bigProjects,
  townAnalysisCache,
  listingNotes,
  NJ_TOWNS,
} from "@workspace/db";
import { db } from "./db";
import { eq, and, gte, lte, or, sql, desc, asc } from "drizzle-orm";
import { enrichListingWithValuation, enrichListingsWithValuation } from "./valuation";

export interface IStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  
  // Listings
  getListings(filters: ListingFilter): Promise<ApiListing[]>;
  getListingById(id: string): Promise<ApiListing | undefined>;
  getListingsCount(): Promise<{ total: number; newCount: number; updatedCount: number }>;
  createListing(listing: InsertListing): Promise<Listing>;
  getListingByZillowId(zillowId: string): Promise<Listing | undefined>;
  upsertListingWithPriceTracking(listing: InsertListing): Promise<{ listing: Listing; isNew: boolean; priceChanged: boolean; oldPrice?: number }>;
  deleteListing(id: string): Promise<void>;
  seedListings(): Promise<void>;
  
  // Saved Properties
  getSavedProperties(): Promise<SavedProperty[]>;
  getSavedPropertyIds(): Promise<string[]>;
  saveProperty(listingId: string, notes?: string): Promise<SavedProperty>;
  unsaveProperty(listingId: string): Promise<void>;
  
  // Training Samples
  getTrainingSamples(): Promise<TrainingSample[]>;
  createTrainingSample(sample: InsertTrainingSample): Promise<TrainingSample>;
  updateTrainingSample(id: string, updates: Partial<InsertTrainingSample>): Promise<TrainingSample | undefined>;
  
  // Removal Feedback
  getRemovedListingIds(): Promise<string[]>;
  getRemovalFeedback(): Promise<RemovalFeedback[]>;
  createRemovalFeedback(feedback: InsertRemovalFeedback): Promise<RemovalFeedback>;
  deleteRemovalFeedback(listingId: string): Promise<void>;
  getRemovalStats(): Promise<{ reason: string; count: number }[]>;
  
  // Search Alerts
  getSearchAlerts(): Promise<SearchAlert[]>;
  getSearchAlertById(id: string): Promise<SearchAlert | undefined>;
  createSearchAlert(alert: InsertSearchAlert): Promise<SearchAlert>;
  updateSearchAlert(id: string, updates: Partial<InsertSearchAlert>): Promise<SearchAlert | undefined>;
  deleteSearchAlert(id: string): Promise<void>;
  
  // Price History
  recordPriceChange(listingId: string, newPrice: number, oldPrice: number): Promise<PriceHistory>;
  getPriceHistory(listingId: string): Promise<PriceHistory[]>;
  
  // Alert Notifications
  getAlertNotifications(unreadOnly?: boolean): Promise<AlertNotification[]>;
  createAlertNotification(alertId: string, listingId: string, type: string, message: string, priceChange?: number): Promise<AlertNotification>;
  markNotificationRead(id: string): Promise<void>;
  markAllNotificationsRead(): Promise<void>;
  getUnreadNotificationCount(): Promise<number>;
  
  // Big Projects
  getBigProjects(town?: string): Promise<BigProject[]>;
  createBigProject(project: InsertBigProject): Promise<BigProject>;
  
  // Town Analysis Cache
  getTownAnalysis(town: string): Promise<TownAnalysisCache | undefined>;
  saveTownAnalysis(town: string, analysis: string, rating: string, keyFactors: string[]): Promise<TownAnalysisCache>;
  
  // Listing Notes
  getNotesForListing(listingId: string): Promise<ListingNote[]>;
  createNote(note: InsertListingNote): Promise<ListingNote>;
  deleteNote(id: string): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.username, username));
    return user;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db.insert(users).values(insertUser).returning();
    return user;
  }

  async getListings(filters: ListingFilter): Promise<ApiListing[]> {
    let query = db.select().from(listings);
    
    const conditions: ReturnType<typeof eq>[] = [];
    
    // Exclude removed listings
    const removedIds = await this.getRemovedListingIds();
    if (removedIds.length > 0) {
      conditions.push(sql`${listings.id} NOT IN (${sql.join(removedIds.map(id => sql`${id}`), sql`, `)})`);
    }
    
    // Town filter
    if (filters.towns && filters.towns.length > 0) {
      const townConditions = filters.towns.map(town => eq(listings.town, town));
      conditions.push(or(...townConditions)!);
    }
    
    // Price filters
    if (filters.minPrice) {
      conditions.push(gte(listings.price, filters.minPrice));
    }
    if (filters.maxPrice) {
      conditions.push(lte(listings.price, filters.maxPrice));
    }
    
    // HARD CAP: Never show properties over $3M (luxury estates, not teardowns)
    conditions.push(lte(listings.price, 3000000));
    
    // Signal strength filter
    if (filters.signalStrength && filters.signalStrength !== "all") {
      conditions.push(eq(listings.signalStrength, filters.signalStrength));
    }
    
    // Status filter
    if (filters.status && filters.status !== "all") {
      conditions.push(eq(listings.status, filters.status));
    }
    
    // Heating type filter
    if (filters.heatingType && filters.heatingType !== "all") {
      conditions.push(eq(listings.heatingType, filters.heatingType));
    }
    
    // Wetlands filter
    if (filters.wetlands && filters.wetlands !== "all") {
      if (filters.wetlands === "yes") {
        conditions.push(eq(listings.hasWetlands, 1));
      } else {
        conditions.push(eq(listings.hasWetlands, 0));
      }
    }
    
    // Exclude apartments, co-ops, townhomes, condos, and multi-family - only single-family and land
    conditions.push(sql`${listings.propertyType} NOT IN ('apartment', 'coop', 'townhouse', 'condo', 'multi-family')`);
    
    // Apply conditions (no longer filtering by negative keywords - user can judge from descriptions)
    const allConditions = conditions.length > 0 
      ? and(...conditions) 
      : undefined;
    
    query = query.where(allConditions) as typeof query;
    
    // Sorting with secondary ordering for deterministic results
    const sortBy = filters.sortBy || "recommended";
    let results;
    
    switch (sortBy) {
      case "recommended":
        // Sort by investment score (highest first), then by newest
        results = await query.orderBy(
          desc(listings.investmentScore),
          desc(listings.dateDetected),
          desc(listings.id)
        );
        break;
      case "newest":
        results = await query.orderBy(desc(listings.dateDetected), desc(listings.id));
        break;
      case "price-asc":
        results = await query.orderBy(asc(listings.price), desc(listings.dateDetected));
        break;
      case "price-desc":
        results = await query.orderBy(desc(listings.price), desc(listings.dateDetected));
        break;
      case "price-sqft":
        // Sort by price per sqft (lowest first = best value)
        results = await query.orderBy(
          sql`COALESCE(${listings.pricePerSqft}, 999999)`,
          desc(listings.dateDetected)
        );
        break;
      case "lot-size":
        // Sort by lot size (largest first)
        results = await query.orderBy(
          sql`COALESCE(${listings.lotSqft}, 0) DESC`,
          desc(listings.dateDetected)
        );
        break;
      case "days-on-market":
        // Sort by days on market (newest listings first = lowest days)
        results = await query.orderBy(
          sql`COALESCE(${listings.daysOnMarket}, 999)`,
          desc(listings.dateDetected)
        );
        break;
      default:
        results = await query.orderBy(desc(listings.investmentScore), desc(listings.dateDetected), desc(listings.id));
    }
    
    // Get saved property IDs
    const savedIds = await this.getSavedPropertyIds();
    
    // Transform to API format
    const apiListings = results.map(listing => ({
      id: listing.id,
      zillowId: listing.zillowId || undefined,
      address: listing.address,
      town: listing.town as NJTown,
      price: listing.price,
      sqft: listing.sqft || undefined,
      bedrooms: listing.bedrooms || undefined,
      bathrooms: listing.bathrooms || undefined,
      description: listing.description,
      imageUrl: listing.imageUrl || undefined,
      listingUrl: listing.listingUrl,
      dateDetected: listing.dateDetected.toISOString(),
      lastUpdated: listing.lastUpdated?.toISOString(),
      status: listing.status as "new" | "updated" | "existing",
      signalStrength: listing.signalStrength as "high" | "medium" | "low",
      matchedKeywords: JSON.parse(listing.matchedKeywords),
      opportunityReason: listing.opportunityReason,
      pricePerSqft: listing.pricePerSqft || undefined,
      townAvgPricePerSqft: listing.townAvgPricePerSqft || undefined,
      propertyType: listing.propertyType as "single-family" | "multi-family" | "land" | "apartment" | "coop" | "townhouse",
      heatingType: listing.heatingType as "gas" | "oil" | "electric" | "other" | "unknown",
      hasWetlands: listing.hasWetlands === 1,
      latitude: listing.latitude ? parseFloat(listing.latitude) : undefined,
      longitude: listing.longitude ? parseFloat(listing.longitude) : undefined,
      lotSize: listing.lotSize || undefined,
      lotSqft: listing.lotSqft || undefined,
      yearBuilt: listing.yearBuilt || undefined,
      daysOnMarket: listing.daysOnMarket || undefined,
      investmentScore: listing.investmentScore || undefined,
      isSaved: savedIds.includes(listing.id),
    }));
    
    // Enrich with valuation data
    let enrichedListings = enrichListingsWithValuation(apiListings) as ApiListing[];
    
    // Filter by profit potential - only when explicitly requested
    // By default, show ALL listings and let user filter/sort by profitability
    if (filters.minProfit !== undefined || filters.minProfitMargin !== undefined) {
      const minProfit = filters.minProfit ?? -Infinity;
      const minProfitMargin = filters.minProfitMargin ?? -Infinity;
      
      enrichedListings = enrichedListings.filter(listing => {
        // Allow listings without valuation data to show (they'll be flagged in UI)
        if (listing.profitPotential === undefined || listing.profitMarginPct === undefined) {
          return true; // Show anyway, let user see them
        }
        return listing.profitPotential >= minProfit && listing.profitMarginPct >= minProfitMargin;
      });
    }
    
    // Filter by positive profit only
    if (filters.profitableOnly) {
      enrichedListings = enrichedListings.filter(listing => {
        return listing.profitPotential !== undefined && listing.profitPotential > 0;
      });
    }
    
    // Sort by profit potential only when explicitly requested (not for "recommended")
    if (sortBy === "profit") {
      enrichedListings.sort((a, b) => {
        const profitA = a.profitPotential ?? -Infinity;
        const profitB = b.profitPotential ?? -Infinity;
        if (profitB !== profitA) return profitB - profitA;
        // Secondary sort by margin
        const marginA = a.profitMarginPct ?? 0;
        const marginB = b.profitMarginPct ?? 0;
        return marginB - marginA;
      });
    }
    
    return enrichedListings;
  }

  async getListingById(id: string): Promise<ApiListing | undefined> {
    const [listing] = await db.select().from(listings).where(eq(listings.id, id));
    
    if (!listing) {
      return undefined;
    }
    
    const savedIds = await this.getSavedPropertyIds();
    
    const apiListing = {
      id: listing.id,
      zillowId: listing.zillowId || undefined,
      address: listing.address,
      town: listing.town as NJTown,
      price: listing.price,
      sqft: listing.sqft || undefined,
      bedrooms: listing.bedrooms || undefined,
      bathrooms: listing.bathrooms || undefined,
      description: listing.description,
      imageUrl: listing.imageUrl || undefined,
      listingUrl: listing.listingUrl,
      dateDetected: listing.dateDetected.toISOString(),
      lastUpdated: listing.lastUpdated?.toISOString(),
      status: listing.status as "new" | "updated" | "existing",
      signalStrength: listing.signalStrength as "high" | "medium" | "low",
      matchedKeywords: JSON.parse(listing.matchedKeywords),
      opportunityReason: listing.opportunityReason,
      pricePerSqft: listing.pricePerSqft || undefined,
      townAvgPricePerSqft: listing.townAvgPricePerSqft || undefined,
      propertyType: listing.propertyType as "single-family" | "multi-family" | "land" | "apartment" | "coop" | "townhouse",
      heatingType: listing.heatingType as "gas" | "oil" | "electric" | "other" | "unknown",
      hasWetlands: listing.hasWetlands === 1,
      latitude: listing.latitude ? parseFloat(listing.latitude) : undefined,
      longitude: listing.longitude ? parseFloat(listing.longitude) : undefined,
      lotSize: listing.lotSize || undefined,
      lotSqft: listing.lotSqft || undefined,
      yearBuilt: listing.yearBuilt || undefined,
      daysOnMarket: listing.daysOnMarket || undefined,
      investmentScore: listing.investmentScore || undefined,
      isSaved: savedIds.includes(listing.id),
    };
    
    // Enrich with valuation data
    return enrichListingWithValuation(apiListing) as ApiListing;
  }

  async getListingsCount(): Promise<{ total: number; newCount: number; updatedCount: number }> {
    const [totalResult] = await db.select({ count: sql<number>`count(*)` }).from(listings);
    const [newResult] = await db.select({ count: sql<number>`count(*)` }).from(listings).where(eq(listings.status, "new"));
    const [updatedResult] = await db.select({ count: sql<number>`count(*)` }).from(listings).where(eq(listings.status, "updated"));
    
    return {
      total: Number(totalResult.count),
      newCount: Number(newResult.count),
      updatedCount: Number(updatedResult.count),
    };
  }

  async createListing(listing: InsertListing): Promise<Listing> {
    const [newListing] = await db.insert(listings).values(listing).returning();
    return newListing;
  }

  async getListingByZillowId(zillowId: string): Promise<Listing | undefined> {
    const [existing] = await db.select().from(listings).where(eq(listings.zillowId, zillowId));
    return existing;
  }

  async upsertListingWithPriceTracking(listing: InsertListing): Promise<{ listing: Listing; isNew: boolean; priceChanged: boolean; oldPrice?: number }> {
    const zillowId = listing.zillowId || '';
    const existing = await this.getListingByZillowId(zillowId);
    
    if (existing) {
      // Check for price change
      const priceChanged = existing.price !== listing.price;
      const oldPrice = existing.price;
      
      // Update the listing
      const [updated] = await db.update(listings)
        .set({
          ...listing,
          status: priceChanged ? "updated" : listing.status,
        })
        .where(eq(listings.id, existing.id))
        .returning();
      
      // Record price change if applicable
      if (priceChanged && oldPrice) {
        await this.recordPriceChange(updated.id, listing.price, oldPrice);
      }
      
      return { listing: updated, isNew: false, priceChanged, oldPrice: priceChanged ? oldPrice : undefined };
    }
    
    // New listing
    const [newListing] = await db.insert(listings).values(listing).returning();
    return { listing: newListing, isNew: true, priceChanged: false };
  }

  async deleteListing(id: string): Promise<void> {
    await db.delete(listings).where(eq(listings.id, id));
  }

  async seedListings(): Promise<void> {
    // No longer seed example data - let the API auto-refresh populate real listings
    // This ensures production always shows real data, not examples
    return;
    
    // Legacy seed data removed - database starts empty and auto-refreshes from API
    const sampleListings: InsertListing[] = [
      {
        address: "45 Hobart Ave",
        town: "Short Hills",
        price: 875000,
        sqft: 2800,
        bedrooms: 4,
        bathrooms: 3,
        description: "Contractor special! Solid brick colonial with great bones. Needs cosmetic updates throughout. Estate sale - priced to sell quickly. Perfect for investor or buyer looking to add value.",
        imageUrl: "https://images.unsplash.com/photo-1568605114967-8130f3a36994?w=800",
        listingUrl: "https://www.redfin.com/NJ/short-hills/45-hobart-ave/home/sample1",
        status: "new",
        signalStrength: "high",
        matchedKeywords: JSON.stringify(["contractor", "great bones", "estate sale", "priced to sell"]),
        opportunityReason: "Listed as 'contractor special' with strong renovation potential in premium Short Hills location",
        pricePerSqft: 313,
        townAvgPricePerSqft: 425,
        propertyType: "single-family",
        heatingType: "gas",
        hasWetlands: 0,
      },
      {
        address: "123 Mountain Rd",
        town: "Bernardsville",
        price: 649000,
        sqft: 3200,
        bedrooms: 5,
        bathrooms: 2,
        description: "As-is sale. Former estate property on 2 acres. Needs significant renovation but structure is sound. Bring your vision and create your dream home in prestigious Bernardsville.",
        imageUrl: "https://images.unsplash.com/photo-1512917774080-9991f1c4c750?w=800",
        listingUrl: "https://www.redfin.com/NJ/bernardsville/123-mountain-rd/home/sample2",
        status: "new",
        signalStrength: "high",
        matchedKeywords: JSON.stringify(["as-is", "renovation", "bring your vision"]),
        opportunityReason: "As-is sale with 'bring your vision' language indicates major flip opportunity on large lot",
        pricePerSqft: 203,
        townAvgPricePerSqft: 380,
        propertyType: "single-family",
        heatingType: "oil",
        hasWetlands: 1,
      },
      {
        address: "78 Columbia Turnpike",
        town: "Florham Park",
        price: 525000,
        sqft: 1950,
        bedrooms: 3,
        bathrooms: 2,
        description: "Investment opportunity! Handyman special in great school district. Property needs work but offers tremendous upside. Cash buyers preferred.",
        imageUrl: "https://images.unsplash.com/photo-1449844908441-8829872d2607?w=800",
        listingUrl: "https://www.redfin.com/NJ/florham-park/78-columbia-turnpike/home/sample3",
        status: "new",
        signalStrength: "high",
        matchedKeywords: JSON.stringify(["investment", "handyman special", "needs work", "cash only"]),
        opportunityReason: "Explicitly listed as 'investment opportunity' and 'handyman special' - classic flip candidate",
        pricePerSqft: 269,
        townAvgPricePerSqft: 365,
        propertyType: "single-family",
        heatingType: "gas",
        hasWetlands: 0,
      },
      {
        address: "201 Main Street",
        town: "Chatham",
        price: 789000,
        sqft: 2400,
        bedrooms: 4,
        bathrooms: 2,
        description: "Motivated seller! This flip project awaits your finishing touches. Kitchen and baths need updating. Great location walking distance to train.",
        imageUrl: "https://images.unsplash.com/photo-1564013799919-ab600027ffc6?w=800",
        listingUrl: "https://www.redfin.com/NJ/chatham/201-main-street/home/sample4",
        status: "updated",
        signalStrength: "high",
        matchedKeywords: JSON.stringify(["flip", "motivated seller"]),
        opportunityReason: "Price reduced - seller explicitly mentions 'flip project' near commuter train",
        pricePerSqft: 329,
        townAvgPricePerSqft: 450,
        lastUpdated: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
        propertyType: "single-family",
        heatingType: "gas",
        hasWetlands: 0,
      },
      {
        address: "55 South St",
        town: "Morristown",
        price: 450000,
        sqft: 1800,
        bedrooms: 3,
        bathrooms: 1,
        description: "Fixer upper in downtown location. Property being sold as-is. Great potential for rehab. Close to restaurants and nightlife.",
        imageUrl: "https://images.unsplash.com/photo-1605276374104-dee2a0ed3cd6?w=800",
        listingUrl: "https://www.redfin.com/NJ/morristown/55-south-st/home/sample5",
        status: "new",
        signalStrength: "medium",
        matchedKeywords: JSON.stringify(["fixer", "as-is", "rehab"]),
        opportunityReason: "Downtown fixer being sold as-is with rehab potential mentioned",
        pricePerSqft: 250,
        townAvgPricePerSqft: 320,
        propertyType: "townhouse",
        heatingType: "gas",
        hasWetlands: 0,
      },
      {
        address: "892 Lakeside Dr",
        town: "Lake Hopatcong",
        price: 325000,
        sqft: 1600,
        bedrooms: 3,
        bathrooms: 2,
        description: "Lake views! Needs TLC but bones are solid. Great rental or flip opportunity. Priced well below market for quick sale.",
        imageUrl: "https://images.unsplash.com/photo-1598228723793-52759bba239c?w=800",
        listingUrl: "https://www.redfin.com/NJ/lake-hopatcong/892-lakeside-dr/home/sample6",
        status: "new",
        signalStrength: "medium",
        matchedKeywords: JSON.stringify(["great bones", "flip", "priced to sell"]),
        opportunityReason: "Waterfront property priced to sell with flip potential explicitly mentioned",
        pricePerSqft: 203,
        townAvgPricePerSqft: 275,
        propertyType: "single-family",
        heatingType: "oil",
        hasWetlands: 1,
      },
      {
        address: "340 Changebridge Rd",
        town: "Montville",
        price: 599000,
        sqft: 2600,
        bedrooms: 4,
        bathrooms: 3,
        description: "Value-add opportunity in top school district. Home needs cosmetic updates. Original owner relocating - must sell.",
        imageUrl: "https://images.unsplash.com/photo-1583608205776-bfd35f0d9f83?w=800",
        listingUrl: "https://www.redfin.com/NJ/montville/442-main-rd/home/sample7",
        status: "updated",
        signalStrength: "medium",
        matchedKeywords: JSON.stringify(["value-add", "motivated seller"]),
        opportunityReason: "Listed as 'value-add opportunity' with motivated seller in excellent school district",
        pricePerSqft: 230,
        townAvgPricePerSqft: 310,
        lastUpdated: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000),
        propertyType: "single-family",
        heatingType: "gas",
        hasWetlands: 0,
      },
      {
        address: "15 Prospect St",
        town: "Madison",
        price: 675000,
        sqft: 2200,
        bedrooms: 4,
        bathrooms: 2,
        description: "Estate sale. Property sold as-is, where-is. Needs updating throughout but excellent location near downtown.",
        imageUrl: "https://images.unsplash.com/photo-1570129477492-45c003edd2be?w=800",
        listingUrl: "https://www.redfin.com/NJ/madison/88-greenwood-ave/home/sample8",
        status: "new",
        signalStrength: "high",
        matchedKeywords: JSON.stringify(["estate sale", "as-is"]),
        opportunityReason: "Estate sale being sold as-is in walkable downtown Madison location",
        pricePerSqft: 307,
        townAvgPricePerSqft: 395,
        propertyType: "single-family",
        heatingType: "oil",
        hasWetlands: 0,
      },
      {
        address: "88 Millburn Ave",
        town: "Millburn",
        price: 925000,
        sqft: 3000,
        bedrooms: 5,
        bathrooms: 3,
        description: "Bring your contractor! Spacious colonial needs complete renovation. Rare opportunity in premier Millburn location.",
        imageUrl: "https://images.unsplash.com/photo-1576941089067-2de3c901e126?w=800",
        listingUrl: "https://www.redfin.com/NJ/millburn/156-myrtle-ave/home/sample9",
        status: "new",
        signalStrength: "high",
        matchedKeywords: JSON.stringify(["contractor", "renovation"]),
        opportunityReason: "Explicitly requests 'bring your contractor' for complete renovation in premium area",
        pricePerSqft: 308,
        townAvgPricePerSqft: 520,
        propertyType: "single-family",
        heatingType: "gas",
        hasWetlands: 0,
      },
      {
        address: "222 Stonehouse Rd",
        town: "Basking Ridge",
        price: 750000,
        sqft: 2850,
        bedrooms: 4,
        bathrooms: 3,
        description: "Bank owned property. Sold strictly as-is. Previous owners did not complete renovation. Great bones and layout.",
        imageUrl: "https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?w=800",
        listingUrl: "https://www.redfin.com/NJ/basking-ridge/23-valley-view-rd/home/sample10",
        status: "new",
        signalStrength: "high",
        matchedKeywords: JSON.stringify(["bank owned", "as-is", "renovation", "great bones"]),
        opportunityReason: "Bank owned property with incomplete renovation - significant value-add potential",
        pricePerSqft: 263,
        townAvgPricePerSqft: 410,
        propertyType: "single-family",
        heatingType: "oil",
        hasWetlands: 1,
      },
      {
        address: "45 Tower Hill Rd",
        town: "Mountain Lakes",
        price: 580000,
        sqft: 2100,
        bedrooms: 3,
        bathrooms: 2,
        description: "Charming lakefront cottage needs work. Sold as-is. Perfect for someone handy or as investment property.",
        imageUrl: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=800",
        listingUrl: "https://www.redfin.com/NJ/mountain-lakes/45-tower-hill-rd/home/sample11",
        status: "existing",
        signalStrength: "medium",
        matchedKeywords: JSON.stringify(["needs work", "as-is", "investment"]),
        opportunityReason: "Lakefront location being sold as-is with investment potential mentioned",
        pricePerSqft: 276,
        townAvgPricePerSqft: 365,
        propertyType: "single-family",
        heatingType: "oil",
        hasWetlands: 1,
      },
      {
        address: "167 Kinnelon Rd",
        town: "Kinnelon",
        price: 485000,
        sqft: 2300,
        bedrooms: 4,
        bathrooms: 2,
        description: "Short sale opportunity. Property needs TLC. Wooded lot with privacy. Priced for quick sale.",
        imageUrl: "https://images.unsplash.com/photo-1600047509807-ba8f99d2cdde?w=800",
        listingUrl: "https://www.redfin.com/NJ/kinnelon/167-kinnelon-rd/home/sample12",
        status: "updated",
        signalStrength: "medium",
        matchedKeywords: JSON.stringify(["short sale", "needs work", "priced to sell"]),
        opportunityReason: "Short sale on private wooded lot - priced for quick sale",
        pricePerSqft: 211,
        townAvgPricePerSqft: 290,
        lastUpdated: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
        propertyType: "single-family",
        heatingType: "oil",
        hasWetlands: 0,
      },
      {
        address: "33 Blue Mill Rd",
        town: "Harding",
        price: 1250000,
        sqft: 4500,
        bedrooms: 6,
        bathrooms: 4,
        description: "Once-in-a-lifetime opportunity. Historic property on 5 acres. Complete rehab needed. Sold as-is to settle estate.",
        imageUrl: "https://images.unsplash.com/photo-1600566753190-17f0baa2a6c3?w=800",
        listingUrl: "https://www.redfin.com/NJ/harding/33-blue-mill-rd/home/sample13",
        status: "new",
        signalStrength: "high",
        matchedKeywords: JSON.stringify(["rehab", "as-is", "estate sale"]),
        opportunityReason: "Historic estate property requiring complete rehab in ultra-premium Harding Township",
        pricePerSqft: 278,
        townAvgPricePerSqft: 550,
        propertyType: "single-family",
        heatingType: "oil",
        hasWetlands: 1,
      },
      {
        address: "501 Ocean Ave",
        town: "Spring Lake",
        price: 895000,
        sqft: 2700,
        bedrooms: 5,
        bathrooms: 3,
        description: "Investor alert! Victorian near beach needs restoration. Great bones, high ceilings. Cash buyers preferred.",
        imageUrl: "https://images.unsplash.com/photo-1600573472591-ee6981cf35b6?w=800",
        listingUrl: "https://www.redfin.com/NJ/spring-lake/501-ocean-ave/home/sample14",
        status: "new",
        signalStrength: "high",
        matchedKeywords: JSON.stringify(["investment", "great bones", "cash only"]),
        opportunityReason: "Beach-area Victorian with 'investor alert' and cash preferred - classic opportunity",
        pricePerSqft: 331,
        townAvgPricePerSqft: 480,
        propertyType: "single-family",
        heatingType: "gas",
        hasWetlands: 0,
      },
      {
        address: "77 Woodland Ave",
        town: "Short Hills",
        price: 725000,
        sqft: 2400,
        bedrooms: 4,
        bathrooms: 2,
        description: "Priced to sell! Original 1960s home needs full update. Property in need of renovation. Great opportunity for builder.",
        imageUrl: "https://images.unsplash.com/photo-1600585154363-67eb9e2e2099?w=800",
        listingUrl: "https://www.redfin.com/NJ/short-hills/77-woodland-ave/home/sample15",
        status: "existing",
        signalStrength: "medium",
        matchedKeywords: JSON.stringify(["priced to sell", "renovation"]),
        opportunityReason: "Below-market pricing for Short Hills with renovation explicitly mentioned",
        pricePerSqft: 302,
        townAvgPricePerSqft: 425,
        propertyType: "single-family",
        heatingType: "gas",
        hasWetlands: 0,
      },
      {
        address: "290 Mine Brook Rd",
        town: "Bernardsville",
        price: 545000,
        sqft: 2000,
        bedrooms: 3,
        bathrooms: 2,
        description: "Foreclosure sale. Property being sold as-is. Needs significant work. Below market value for area.",
        imageUrl: "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?w=800",
        listingUrl: "https://www.redfin.com/NJ/bernardsville/299-anderson-hill-rd/home/sample16",
        status: "new",
        signalStrength: "high",
        matchedKeywords: JSON.stringify(["foreclosure", "as-is", "needs work"]),
        opportunityReason: "Foreclosure at significant discount to market in prestigious Bernardsville",
        pricePerSqft: 273,
        townAvgPricePerSqft: 380,
        propertyType: "single-family",
        heatingType: "gas",
        hasWetlands: 0,
      },
      {
        address: "156 Old Short Hills Rd",
        town: "Millburn",
        price: 1450000,
        sqft: 1800,
        bedrooms: 3,
        bathrooms: 2,
        description: "Teardown opportunity on premium lot! Value is in the land. 0.8 acre property in sought-after Millburn neighborhood. Build your dream home.",
        imageUrl: "https://images.unsplash.com/photo-1600585154526-990dced4db0d?w=800",
        listingUrl: "https://www.redfin.com/NJ/chatham/65-fairmount-ave/home/sample17",
        status: "new",
        signalStrength: "high",
        matchedKeywords: JSON.stringify(["teardown"]),
        opportunityReason: "Explicit teardown opportunity on premium Millburn lot - land value play",
        pricePerSqft: 806,
        townAvgPricePerSqft: 520,
        propertyType: "land",
        heatingType: "unknown",
        hasWetlands: 0,
      },
      {
        address: "42 Ridgedale Ave",
        town: "Madison",
        price: 695000,
        sqft: 1400,
        bedrooms: 2,
        bathrooms: 1,
        description: "Tear-down or major renovation needed. Structure has issues. Excellent half-acre lot near downtown Madison. Cash only.",
        imageUrl: "https://images.unsplash.com/photo-1600047509358-9dc75507daeb?w=800",
        listingUrl: "https://www.redfin.com/NJ/spring-lake/221-warren-ave/home/sample18",
        status: "new",
        signalStrength: "high",
        matchedKeywords: JSON.stringify(["tear-down", "renovation", "cash only"]),
        opportunityReason: "Tear-down candidate on prime Madison lot near downtown - cash buyers only",
        pricePerSqft: 496,
        townAvgPricePerSqft: 395,
        propertyType: "single-family",
        heatingType: "oil",
        hasWetlands: 0,
      },
    ];

    // Insert sample listings with OLD dates (30+ days ago) so auto-refresh will replace them
    for (let i = 0; i < sampleListings.length; i++) {
      const listing = sampleListings[i];
      const daysAgo = 30 + Math.floor(i / 3); // Make seed data 30+ days old to trigger auto-refresh
      const dateDetected = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
      
      await db.insert(listings).values({
        ...listing,
        dateDetected,
      });
    }
  }

  // Saved Properties Methods
  async getSavedProperties(): Promise<SavedProperty[]> {
    return await db.select().from(savedProperties).orderBy(desc(savedProperties.savedAt));
  }

  async getSavedPropertyIds(): Promise<string[]> {
    const saved = await db.select({ listingId: savedProperties.listingId }).from(savedProperties);
    return saved.map(s => s.listingId);
  }

  async saveProperty(listingId: string, notes?: string): Promise<SavedProperty> {
    // Check if already saved
    const existing = await db.select().from(savedProperties).where(eq(savedProperties.listingId, listingId));
    if (existing.length > 0) {
      return existing[0];
    }
    
    const [saved] = await db.insert(savedProperties).values({
      listingId,
      notes: notes || null,
    }).returning();
    return saved;
  }

  async unsaveProperty(listingId: string): Promise<void> {
    await db.delete(savedProperties).where(eq(savedProperties.listingId, listingId));
  }

  // Training Samples Methods
  async getTrainingSamples(): Promise<TrainingSample[]> {
    return await db.select().from(trainingSamples).orderBy(desc(trainingSamples.createdAt));
  }

  async createTrainingSample(sample: InsertTrainingSample): Promise<TrainingSample> {
    const [created] = await db.insert(trainingSamples).values(sample).returning();
    return created;
  }

  async updateTrainingSample(id: string, updates: Partial<InsertTrainingSample>): Promise<TrainingSample | undefined> {
    const [updated] = await db.update(trainingSamples)
      .set(updates)
      .where(eq(trainingSamples.id, id))
      .returning();
    return updated;
  }

  // Removal Feedback methods
  async getRemovedListingIds(): Promise<string[]> {
    const results = await db.select({ listingId: removalFeedback.listingId })
      .from(removalFeedback);
    return results.map(r => r.listingId);
  }

  async getRemovalFeedback(): Promise<RemovalFeedback[]> {
    return db.select().from(removalFeedback).orderBy(desc(removalFeedback.createdAt));
  }

  async createRemovalFeedback(feedback: InsertRemovalFeedback): Promise<RemovalFeedback> {
    const [newFeedback] = await db.insert(removalFeedback).values(feedback).returning();
    return newFeedback;
  }

  async deleteRemovalFeedback(listingId: string): Promise<void> {
    await db.delete(removalFeedback).where(eq(removalFeedback.listingId, listingId));
  }

  async getRemovalStats(): Promise<{ reason: string; count: number }[]> {
    const results = await db.select({
      reason: removalFeedback.reason,
      count: sql<number>`count(*)`,
    })
      .from(removalFeedback)
      .groupBy(removalFeedback.reason);
    return results.map(r => ({ reason: r.reason, count: Number(r.count) }));
  }

  // Search Alerts Methods
  async getSearchAlerts(): Promise<SearchAlert[]> {
    return db.select().from(searchAlerts).orderBy(desc(searchAlerts.createdAt));
  }

  async getSearchAlertById(id: string): Promise<SearchAlert | undefined> {
    const [alert] = await db.select().from(searchAlerts).where(eq(searchAlerts.id, id));
    return alert;
  }

  async createSearchAlert(alert: InsertSearchAlert): Promise<SearchAlert> {
    const [created] = await db.insert(searchAlerts).values(alert).returning();
    return created;
  }

  async updateSearchAlert(id: string, updates: Partial<InsertSearchAlert>): Promise<SearchAlert | undefined> {
    const [updated] = await db.update(searchAlerts)
      .set(updates)
      .where(eq(searchAlerts.id, id))
      .returning();
    return updated;
  }

  async deleteSearchAlert(id: string): Promise<void> {
    // Also delete related notifications
    await db.delete(alertNotifications).where(eq(alertNotifications.alertId, id));
    await db.delete(searchAlerts).where(eq(searchAlerts.id, id));
  }

  // Price History Methods
  async recordPriceChange(listingId: string, newPrice: number, oldPrice: number): Promise<PriceHistory> {
    const changeAmount = newPrice - oldPrice;
    const changePercent = Math.round((changeAmount / oldPrice) * 100);
    
    const [record] = await db.insert(priceHistory).values({
      listingId,
      price: newPrice,
      previousPrice: oldPrice,
      changeAmount,
      changePercent,
    }).returning();
    return record;
  }

  async getPriceHistory(listingId: string): Promise<PriceHistory[]> {
    return db.select().from(priceHistory)
      .where(eq(priceHistory.listingId, listingId))
      .orderBy(desc(priceHistory.recordedAt));
  }

  // Alert Notifications Methods
  async getAlertNotifications(unreadOnly: boolean = false): Promise<AlertNotification[]> {
    if (unreadOnly) {
      return db.select().from(alertNotifications)
        .where(eq(alertNotifications.isRead, 0))
        .orderBy(desc(alertNotifications.createdAt));
    }
    return db.select().from(alertNotifications).orderBy(desc(alertNotifications.createdAt));
  }

  async createAlertNotification(
    alertId: string, 
    listingId: string, 
    notificationType: string, 
    message: string, 
    priceChange?: number
  ): Promise<AlertNotification> {
    const [notification] = await db.insert(alertNotifications).values({
      alertId,
      listingId,
      notificationType,
      message,
      priceChange: priceChange || null,
    }).returning();
    return notification;
  }

  async markNotificationRead(id: string): Promise<void> {
    await db.update(alertNotifications)
      .set({ isRead: 1 })
      .where(eq(alertNotifications.id, id));
  }

  async markAllNotificationsRead(): Promise<void> {
    await db.update(alertNotifications)
      .set({ isRead: 1 })
      .where(eq(alertNotifications.isRead, 0));
  }

  async getUnreadNotificationCount(): Promise<number> {
    const [result] = await db.select({ count: sql<number>`count(*)` })
      .from(alertNotifications)
      .where(eq(alertNotifications.isRead, 0));
    return Number(result?.count || 0);
  }

  // Big Projects Methods
  async getBigProjects(town?: string): Promise<BigProject[]> {
    if (town) {
      return db.select().from(bigProjects)
        .where(eq(bigProjects.town, town))
        .orderBy(desc(bigProjects.createdAt));
    }
    return db.select().from(bigProjects).orderBy(desc(bigProjects.createdAt));
  }

  async createBigProject(project: InsertBigProject): Promise<BigProject> {
    const [newProject] = await db.insert(bigProjects).values(project).returning();
    return newProject;
  }

  // Town Analysis Cache Methods
  async getTownAnalysis(town: string): Promise<TownAnalysisCache | undefined> {
    const [analysis] = await db.select().from(townAnalysisCache)
      .where(eq(townAnalysisCache.town, town));
    return analysis;
  }

  async saveTownAnalysis(town: string, analysis: string, rating: string, keyFactors: string[]): Promise<TownAnalysisCache> {
    // Upsert - delete existing and insert new
    await db.delete(townAnalysisCache).where(eq(townAnalysisCache.town, town));
    const [cached] = await db.insert(townAnalysisCache).values({
      town,
      analysis,
      investmentRating: rating,
      keyFactors: JSON.stringify(keyFactors),
    }).returning();
    return cached;
  }

  // Listing Notes Methods
  async getNotesForListing(listingId: string): Promise<ListingNote[]> {
    return db.select().from(listingNotes)
      .where(eq(listingNotes.listingId, listingId))
      .orderBy(desc(listingNotes.createdAt));
  }

  async createNote(note: InsertListingNote): Promise<ListingNote> {
    const [newNote] = await db.insert(listingNotes).values(note).returning();
    return newNote;
  }

  async deleteNote(id: string): Promise<void> {
    await db.delete(listingNotes).where(eq(listingNotes.id, id));
  }
}

export const storage = new DatabaseStorage();
