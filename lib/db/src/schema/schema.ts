import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, timestamp, pgEnum, jsonb, real, boolean, index, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

// Target towns in New Jersey
export const NJ_TOWNS = [
  "Short Hills",
  "Bernardsville",
  "Florham Park",
  "Chatham",
  "Morristown",
  "Lake Hopatcong",
  "Montville",
  "Madison",
  "Millburn",
  "Basking Ridge",
  "Mountain Lakes",
  "Kinnelon",
  "Harding",
  "Spring Lake",
] as const;

export type NJTown = typeof NJ_TOWNS[number];

// Primary keywords that strongly indicate investment opportunity
export const PRIMARY_KEYWORDS = [
  "contractor",
  "flip",
  "investment",
  "as is",
  "as-is",
  "teardown",
  "tear-down",
  "tear down",
] as const;

// Secondary keywords that suggest potential
export const SECONDARY_KEYWORDS = [
  "needs work",
  "great bones",
  "fixer",
  "renovation",
  "rehab",
  "bring your vision",
  "handyman special",
  "value-add",
  "priced to sell",
  "motivated seller",
  "estate sale",
  "bank owned",
  "foreclosure",
  "short sale",
  "cash only",
  "sold as-is",
] as const;

// Negative keywords - properties to exclude (recently renovated, move-in ready)
export const NEGATIVE_KEYWORDS = [
  "recently renovated",
  "newly renovated",
  "just renovated",
  "fully renovated",
  "completely renovated",
  "beautifully renovated",
  "tastefully renovated",
  "move-in ready",
  "move in ready",
  "turnkey",
  "turn-key",
  "updated throughout",
  "fully updated",
  "brand new",
] as const;

// Property types
export const PROPERTY_TYPES = ["single-family", "multi-family", "land", "apartment", "coop", "townhouse", "condo"] as const;
export type PropertyType = typeof PROPERTY_TYPES[number];

// Heating types
export const HEATING_TYPES = ["gas", "oil", "electric", "other", "unknown"] as const;
export type HeatingType = typeof HEATING_TYPES[number];

// Enums for database
export const signalStrengthEnum = pgEnum("signal_strength", ["high", "medium", "low"]);
export const listingStatusEnum = pgEnum("listing_status", ["new", "updated", "existing"]);

// Listings table
export const listings = pgTable("listings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  zillowId: text("zillow_id"),
  address: text("address").notNull(),
  town: text("town").notNull(),
  price: integer("price").notNull(),
  sqft: integer("sqft"),
  bedrooms: integer("bedrooms"),
  bathrooms: integer("bathrooms"),
  description: text("description").notNull(),
  imageUrl: text("image_url"),
  listingUrl: text("listing_url").notNull(),
  dateDetected: timestamp("date_detected").defaultNow().notNull(),
  lastUpdated: timestamp("last_updated"),
  status: text("status").notNull().default("new"),
  signalStrength: text("signal_strength").notNull().default("medium"),
  matchedKeywords: text("matched_keywords").notNull().default("[]"),
  opportunityReason: text("opportunity_reason").notNull(),
  pricePerSqft: integer("price_per_sqft"),
  townAvgPricePerSqft: integer("town_avg_price_per_sqft"),
  propertyType: text("property_type").notNull().default("single-family"),
  heatingType: text("heating_type").notNull().default("unknown"),
  hasWetlands: integer("has_wetlands").notNull().default(0),
  latitude: text("latitude"),
  longitude: text("longitude"),
  lotSize: text("lot_size"),
  lotSqft: integer("lot_sqft"),
  yearBuilt: integer("year_built"),
  daysOnMarket: integer("days_on_market"),
  investmentScore: integer("investment_score"),
});

// Comparable sales table
export const comparables = pgTable("comparables", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  listingId: varchar("listing_id").notNull(),
  address: text("address").notNull(),
  salePrice: integer("sale_price").notNull(),
  saleDate: text("sale_date"),
  distanceMiles: text("distance_miles"),
  sqft: integer("sqft"),
  lotSqft: integer("lot_sqft"),
  pricePerSqft: integer("price_per_sqft"),
  zillowUrl: text("zillow_url"),
});

// Saved properties table
export const savedProperties = pgTable("saved_properties", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  listingId: varchar("listing_id").notNull(),
  savedAt: timestamp("saved_at").defaultNow().notNull(),
  notes: text("notes"),
});

// Removal reasons for learning
export const REMOVAL_REASONS = [
  "already_renovated",
  "not_teardown",
  "wrong_location", 
  "too_expensive",
  "already_sold",
  "not_investment",
  "other",
] as const;

export type RemovalReason = typeof REMOVAL_REASONS[number];

// Removal feedback table - for learning from user dismissals
export const removalFeedback = pgTable("removal_feedback", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  listingId: varchar("listing_id").notNull(),
  reason: text("reason").notNull(),
  reasonDetails: text("reason_details"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertRemovalFeedbackSchema = createInsertSchema(removalFeedback).omit({
  id: true,
  createdAt: true,
});

export type InsertRemovalFeedback = z.infer<typeof insertRemovalFeedbackSchema>;
export type RemovalFeedback = typeof removalFeedback.$inferSelect;

// Search alerts table - customizable alerts for new listings and price changes
export const ALERT_TYPES = ["new_listing", "price_drop", "both"] as const;
export type AlertType = typeof ALERT_TYPES[number];

export const searchAlerts = pgTable("search_alerts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  alertType: text("alert_type").notNull().default("both"), // new_listing, price_drop, both
  isActive: integer("is_active").notNull().default(1),
  // Filter criteria (stored as JSON strings)
  towns: text("towns"), // JSON array of town names
  minPrice: integer("min_price"),
  maxPrice: integer("max_price"),
  minProfit: integer("min_profit"),
  minLotSqft: integer("min_lot_sqft"),
  signalStrength: text("signal_strength"), // high, medium, low, or null for all
  priceDropThreshold: integer("price_drop_threshold"), // minimum % drop to trigger alert
  createdAt: timestamp("created_at").defaultNow().notNull(),
  lastTriggered: timestamp("last_triggered"),
});

export const insertSearchAlertSchema = createInsertSchema(searchAlerts).omit({
  id: true,
  createdAt: true,
  lastTriggered: true,
});

export type InsertSearchAlert = z.infer<typeof insertSearchAlertSchema>;
export type SearchAlert = typeof searchAlerts.$inferSelect;

// Price history table - track price changes for alerts
export const priceHistory = pgTable("price_history", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  listingId: varchar("listing_id").notNull(),
  price: integer("price").notNull(),
  previousPrice: integer("previous_price"),
  changeAmount: integer("change_amount"), // positive = increase, negative = decrease
  changePercent: integer("change_percent"), // stored as whole number (e.g., -5 for 5% drop)
  recordedAt: timestamp("recorded_at").defaultNow().notNull(),
});

export type PriceHistory = typeof priceHistory.$inferSelect;

// Alert notifications - triggered alerts waiting to be shown
export const alertNotifications = pgTable("alert_notifications", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  alertId: varchar("alert_id").notNull(),
  listingId: varchar("listing_id").notNull(),
  notificationType: text("notification_type").notNull(), // new_listing, price_drop
  message: text("message").notNull(),
  priceChange: integer("price_change"), // for price drops
  isRead: integer("is_read").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type AlertNotification = typeof alertNotifications.$inferSelect;

// Users for notes (Dean and Rob)
export const NOTE_AUTHORS = ["Dean", "Rob"] as const;
export type NoteAuthor = typeof NOTE_AUTHORS[number];

// Listing notes table - notes added by Dean or Rob to listings
export const listingNotes = pgTable("listing_notes", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  listingId: varchar("listing_id").notNull(),
  author: text("author").notNull(), // "Dean" or "Rob"
  content: text("content").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertListingNoteSchema = createInsertSchema(listingNotes).omit({
  id: true,
  createdAt: true,
});

export type InsertListingNote = z.infer<typeof insertListingNoteSchema>;
export type ListingNote = typeof listingNotes.$inferSelect;

// Training samples table - user-submitted properties for algorithm learning
export const trainingSamples = pgTable("training_samples", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  url: text("url").notNull(),
  address: text("address"),
  town: text("town"),
  price: integer("price"),
  sqft: integer("sqft"),
  lotSqft: integer("lot_sqft"),
  yearBuilt: integer("year_built"),
  propertyType: text("property_type"),
  status: text("status").notNull().default("pending"),
  exclusionReasons: text("exclusion_reasons"),
  userFeedback: text("user_feedback"),
  similarProperties: text("similar_properties"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  resolvedAt: timestamp("resolved_at"),
});

export const insertListingSchema = createInsertSchema(listings).omit({
  id: true,
  dateDetected: true,
});

export type InsertListing = z.infer<typeof insertListingSchema>;
export type Listing = typeof listings.$inferSelect;

export const insertTrainingSampleSchema = createInsertSchema(trainingSamples).omit({
  id: true,
  createdAt: true,
});

export type InsertTrainingSample = z.infer<typeof insertTrainingSampleSchema>;
export type TrainingSample = typeof trainingSamples.$inferSelect;

// Signal strength levels
export type SignalStrength = "high" | "medium" | "low";

// Listing status
export type ListingStatus = "new" | "updated" | "existing";

// API Listing type with parsed matchedKeywords
export const apiListingSchema = z.object({
  id: z.string(),
  zillowId: z.string().optional(),
  address: z.string(),
  town: z.enum(NJ_TOWNS),
  price: z.number(),
  sqft: z.number().optional(),
  bedrooms: z.number().optional(),
  bathrooms: z.number().optional(),
  description: z.string(),
  imageUrl: z.string().optional(),
  listingUrl: z.string(),
  dateDetected: z.string(),
  lastUpdated: z.string().optional(),
  status: z.enum(["new", "updated", "existing"]),
  signalStrength: z.enum(["high", "medium", "low"]),
  matchedKeywords: z.array(z.string()),
  opportunityReason: z.string(),
  pricePerSqft: z.number().optional(),
  townAvgPricePerSqft: z.number().optional(),
  propertyType: z.enum(PROPERTY_TYPES),
  heatingType: z.enum(HEATING_TYPES),
  hasWetlands: z.boolean(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  lotSize: z.string().optional(),
  lotSqft: z.number().optional(),
  yearBuilt: z.number().optional(),
  daysOnMarket: z.number().optional(),
  investmentScore: z.number().optional(),
  isSaved: z.boolean().optional(),
  // Valuation fields - computed at query time
  targetBuildSqft: z.number().optional(),
  newBuildSaleValue: z.number().optional(),
  constructionBudget: z.number().optional(),
  softCosts: z.number().optional(),
  totalProjectCost: z.number().optional(),
  profitPotential: z.number().optional(),
  profitMarginPct: z.number().optional(),
});

// Comparable sale type
export const comparableSchema = z.object({
  id: z.string(),
  listingId: z.string(),
  address: z.string(),
  salePrice: z.number(),
  saleDate: z.string().optional(),
  distanceMiles: z.string().optional(),
  sqft: z.number().optional(),
  lotSqft: z.number().optional(),
  pricePerSqft: z.number().optional(),
  zillowUrl: z.string().optional(),
});

export type Comparable = z.infer<typeof comparableSchema>;

export type ApiListing = z.infer<typeof apiListingSchema>;

// Valuation Report with Predictive Analytics
export const valuationReportSchema = z.object({
  // Property identification
  listingId: z.string(),
  address: z.string(),
  town: z.string(),
  generatedAt: z.string(),
  
  // Current property data
  currentProperty: z.object({
    price: z.number(),
    sqft: z.number().optional(),
    lotSqft: z.number().optional(),
    yearBuilt: z.number().optional(),
    pricePerSqft: z.number().optional(),
    daysOnMarket: z.number().optional(),
  }),
  
  // Investment analysis
  investmentAnalysis: z.object({
    targetBuildSqft: z.number(),
    newBuildSaleValue: z.number(),
    constructionBudget: z.number(),
    softCosts: z.number(),
    totalProjectCost: z.number(),
    profitPotential: z.number(),
    profitMarginPct: z.number(),
    breakdown: z.object({
      constructionCostPerSqft: z.number(),
      baseBuildCost: z.number(),
      contingency: z.number(),
      teardownCost: z.number(),
      newBuildPricePerSqft: z.number(),
      softCostRate: z.number(),
      contingencyRate: z.number(),
    }),
  }),
  
  // Predictive analytics
  predictiveAnalytics: z.object({
    // Market trend predictions
    projectedSaleValue6Mo: z.number(),
    projectedSaleValue12Mo: z.number(),
    marketTrendDirection: z.enum(["appreciating", "stable", "declining"]),
    monthlyAppreciationRate: z.number(),
    annualizedAppreciationRate: z.number(),
    
    // Risk assessment
    riskScore: z.number(), // 1-10 scale
    riskLevel: z.enum(["low", "medium", "high"]),
    riskFactors: z.array(z.object({
      factor: z.string(),
      impact: z.enum(["positive", "neutral", "negative"]),
      description: z.string(),
    })),
    
    // Investment timing
    recommendedHoldPeriod: z.number(), // months
    optimalSaleWindow: z.object({
      start: z.string(),
      end: z.string(),
    }),
    
    // ROI scenarios
    scenarios: z.array(z.object({
      name: z.string(),
      description: z.string(),
      projectCost: z.number(),
      saleValue: z.number(),
      profit: z.number(),
      roi: z.number(),
      timeline: z.string(),
    })),
  }),
  
  // Market context
  marketContext: z.object({
    townAvgPrice: z.number(),
    townAvgPricePerSqft: z.number(),
    priceChange12Mo: z.number(),
    totalSalesLast12Mo: z.number(),
    medianDaysOnMarket: z.number().optional(),
    inventoryLevel: z.enum(["low", "moderate", "high"]).optional(),
    competitionLevel: z.enum(["low", "moderate", "high"]).optional(),
  }),
  
  // Comparable sales analysis
  comparables: z.array(z.object({
    address: z.string(),
    price: z.number(),
    sqft: z.number().optional(),
    pricePerSqft: z.number().optional(),
    soldDate: z.string(),
    url: z.string().optional(),
    similarity: z.enum(["high", "medium", "low"]),
  })),
  
  // Summary recommendation
  recommendation: z.object({
    action: z.enum(["strong_buy", "buy", "hold", "pass"]),
    confidence: z.number(), // 0-100
    summary: z.string(),
    keyPoints: z.array(z.string()),
  }),
});

export type ValuationReport = z.infer<typeof valuationReportSchema>;

// Saved property types
export const insertSavedPropertySchema = createInsertSchema(savedProperties).omit({
  id: true,
  savedAt: true,
});

export type InsertSavedProperty = z.infer<typeof insertSavedPropertySchema>;
export type SavedProperty = typeof savedProperties.$inferSelect;

// Filter schema for API queries
export const filterSchema = z.object({
  towns: z.array(z.enum(NJ_TOWNS)).optional(),
  minPrice: z.number().optional(),
  maxPrice: z.number().optional(),
  signalStrength: z.enum(["high", "medium", "low", "all"]).optional(),
  status: z.enum(["new", "updated", "all"]).optional(),
  sortBy: z.enum(["recommended", "newest", "price-asc", "price-desc", "price-sqft", "lot-size", "days-on-market", "profit"]).optional(),
  heatingType: z.enum(["gas", "oil", "all"]).optional(),
  wetlands: z.enum(["yes", "no", "all"]).optional(),
  minProfit: z.number().optional(),
  minProfitMargin: z.number().optional(),
  profitableOnly: z.boolean().optional(),
});

export type ListingFilter = z.infer<typeof filterSchema>;

// API response
export const listingsResponseSchema = z.object({
  listings: z.array(apiListingSchema),
  total: z.number(),
  lastRunTimestamp: z.string(),
  newCount: z.number(),
  updatedCount: z.number(),
});

export type ListingsResponse = z.infer<typeof listingsResponseSchema>;

// Town analytics schema
export const townAnalyticsSchema = z.object({
  town: z.enum(NJ_TOWNS),
  totalListings: z.number(),
  teardownOpportunities: z.number(),
  avgPrice: z.number(),
  avgPricePerSqft: z.number(),
  avgLotSize: z.number(),
  recentSales: z.array(z.object({
    address: z.string(),
    price: z.number(),
    soldDate: z.string(),
    sqft: z.number().optional(),
    url: z.string().optional(),
  })),
  priceRange: z.object({
    min: z.number(),
    max: z.number(),
  }),
  availableListings: z.number().optional(),
});

export type TownAnalytics = z.infer<typeof townAnalyticsSchema>;

export const townAnalyticsResponseSchema = z.object({
  towns: z.array(townAnalyticsSchema),
  lastUpdated: z.string(),
});

export type TownAnalyticsResponse = z.infer<typeof townAnalyticsResponseSchema>;

// Big Projects table - development projects and construction in target towns
export const PROJECT_CATEGORIES = [
  "residential",
  "commercial", 
  "retail",
  "mixed_use",
  "infrastructure",
  "public",
  "industrial",
] as const;

export type ProjectCategory = typeof PROJECT_CATEGORIES[number];

export const PROJECT_STATUS = [
  "proposed",
  "approved",
  "under_construction",
  "completed",
] as const;

export type ProjectStatus = typeof PROJECT_STATUS[number];

export const bigProjects = pgTable("big_projects", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  town: text("town").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  category: text("category").notNull().default("residential"),
  status: text("status").notNull().default("proposed"),
  estimatedValue: integer("estimated_value"),
  address: text("address"),
  sourceUrl: text("source_url"),
  sourcePublishedAt: timestamp("source_published_at"),
  permitNumber: text("permit_number"),
  developer: text("developer"),
  units: integer("units"),
  sqft: integer("sqft"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at"),
  // Additional NJ permit details
  county: text("county"),
  block: text("block"),
  lot: text("lot"),
  permitType: text("permit_type"),
  useGroup: text("use_group"),
  totalFees: integer("total_fees"),
  permitStatus: text("permit_status"),
  certDate: timestamp("cert_date"),
  municipality: text("municipality"),
});

export const insertBigProjectSchema = createInsertSchema(bigProjects).omit({
  id: true,
  createdAt: true,
});

export type InsertBigProject = z.infer<typeof insertBigProjectSchema>;
export type BigProject = typeof bigProjects.$inferSelect;

// Town AI analysis cache - stores generated investment insights
export const townAnalysisCache = pgTable("town_analysis_cache", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  town: text("town").notNull().unique(),
  analysis: text("analysis").notNull(),
  investmentRating: text("investment_rating").notNull(),
  keyFactors: text("key_factors").notNull(),
  generatedAt: timestamp("generated_at").defaultNow().notNull(),
});

export type TownAnalysisCache = typeof townAnalysisCache.$inferSelect;

// Keep existing user schema for compatibility
export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
});

export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  password: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;

// Re-export chat models
export * from "./models/chat";

// Commercial buyer requirements workspace (kept separate from residential listing filters).
export const COMMERCIAL_CLASSES = ["commercial", "industrial", "mixed-use", "multi-family", "land"] as const;
export const RADIUS_MODES = ["driving"] as const;
export const BUYER_SEARCH_STATUSES = ["active", "paused", "deleted"] as const;
export const RUN_STATUSES = ["running", "completed", "failed"] as const;
export const EVIDENCE_STATUSES = ["pass", "fail", "unknown"] as const;
export const EVALUATION_BUCKETS = ["strict", "near", "verification"] as const;

export const buyerSearchCriteriaSchema = z.object({
  anchorAddress: z.string().min(1).max(500),
  anchorLatitude: z.number().finite().optional(),
  anchorLongitude: z.number().finite().optional(),
  radiusMode: z.literal("driving"),
  maxDrivingMiles: z.number().positive().max(500),
  allowedClasses: z.array(z.enum(COMMERCIAL_CLASSES as unknown as [string, ...string[]])).min(1),
  existingBuildingMinSqft: z.number().int().nonnegative(),
  projectStrategy: z.enum(["new_construction", "conversion"]).default("conversion"),
  vacantLandRequiresVerifiedZoning: z.literal(true),
  vacantLandRequiresVerifiedBuildability: z.literal(true),
  siteCapacityMinVehicles: z.number().int().nonnegative(),
  maxAllInBudget: z.number().int().positive(),
  constructionAllowance: z.number().int().nonnegative(),
  newConstructionAllowance: z.number().int().nonnegative().default(300000),
  siteworkAllowance: z.number().int().nonnegative().optional(),
  demolitionAllowance: z.number().int().nonnegative().optional(),
  softCostAllowance: z.number().int().nonnegative().optional(),
  contingencyAllowance: z.number().int().nonnegative().optional(),
  activeAlerts: z.boolean(),
  multiUnitAllowed: z.boolean(),
  usePreference: z.enum(["broad", "industrial-first"]).default("broad"),
  includeResidentialFallbacks: z.boolean().default(true),
  includeResearchLeads: z.boolean().default(false),
  businessUseRequired: z.boolean().default(false),
  intendedBusinessUse: z.string().min(1).max(500).default("Electrical contractor operations with equipment and material storage, a warehouse-style building, and employee or fleet parking"),
  plannedBuildingSqft: z.number().int().positive().default(2000),
  parkingProgramSqft: z.number().int().positive().default(7000),
  siteConstraintReservePercent: z.number().min(0).max(80).default(35),
});
export type BuyerSearchCriteria = z.infer<typeof buyerSearchCriteriaSchema>;
export const DEFAULT_BUYER_SEARCH = {
  name: "Midland Park Electrical Company",
  criteria: {
    anchorAddress: "135 Greenwood Ave, Midland Park, NJ",
    radiusMode: "driving",
    maxDrivingMiles: 7,
    allowedClasses: ["commercial", "industrial", "mixed-use", "land"],
    existingBuildingMinSqft: 2000,
    projectStrategy: "new_construction",
    vacantLandRequiresVerifiedZoning: true,
    vacantLandRequiresVerifiedBuildability: true,
    siteCapacityMinVehicles: 20,
    maxAllInBudget: 1200000,
    constructionAllowance: 300000,
    newConstructionAllowance: 300000,
    activeAlerts: true,
    multiUnitAllowed: true,
    usePreference: "industrial-first",
    includeResidentialFallbacks: false,
    includeResearchLeads: true,
    businessUseRequired: true,
    intendedBusinessUse: "Electrical contractor operations with equipment and material storage, a single-story 2,000 sq ft warehouse-style building, and parking for at least 20 employee or fleet vehicles",
    plannedBuildingSqft: 2000,
    parkingProgramSqft: 7000,
    siteConstraintReservePercent: 35,
  },
} satisfies { name: string; criteria: BuyerSearchCriteria };

export const buyerSearches = pgTable("buyer_searches", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  criteria: jsonb("criteria").$type<BuyerSearchCriteria>().notNull(),
  status: text("status").notNull().default("active"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  lastRunAt: timestamp("last_run_at"),
}, (table) => ({ buyerSearchNameIdx: uniqueIndex("buyer_searches_name_idx").on(table.name) }));

export const buyerSearchRuns = pgTable("buyer_search_runs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  searchId: varchar("search_id").notNull().references(() => buyerSearches.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("running"),
  startedAt: timestamp("started_at").defaultNow().notNull(),
  heartbeatAt: timestamp("heartbeat_at").defaultNow().notNull(),
  leaseExpiresAt: timestamp("lease_expires_at"),
  completedAt: timestamp("completed_at"),
  criteriaSnapshot: jsonb("criteria_snapshot").$type<BuyerSearchCriteria>(),
  providerStatus: jsonb("provider_status").$type<Record<string, unknown>>(),
  error: text("error"),
}, (table) => ({
  oneRunningBuyerSearchIdx: uniqueIndex("buyer_search_runs_one_running_idx")
    .on(table.searchId)
    .where(sql`${table.status} = 'running'`),
}));

export const buyerCandidates = pgTable("buyer_candidates", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  source: text("source").notNull(),
  sourceId: text("source_id").notNull(),
  address: text("address").notNull(),
  latitude: real("latitude"),
  longitude: real("longitude"),
  rawPropertyType: text("raw_property_type"),
  normalizedClass: text("normalized_class"),
  askingPrice: integer("asking_price"),
  buildingSqft: integer("building_sqft"),
  lotSqft: integer("lot_sqft"),
  listingUrl: text("listing_url"),
  freshnessAt: timestamp("freshness_at"),
  unitCount: integer("unit_count"),
  parking: integer("parking"),
  parcelId: text("parcel_id"),
  zoning: text("zoning"),
  providerEvidence: jsonb("provider_evidence").$type<Record<string, unknown>>(),
  raw: jsonb("raw").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({ candidateSourceIdx: uniqueIndex("buyer_candidates_source_idx").on(table.source, table.sourceId) }));

export const buyerResults = pgTable("buyer_results", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  runId: varchar("run_id").notNull().references(() => buyerSearchRuns.id, { onDelete: "cascade" }),
  candidateId: varchar("candidate_id").notNull().references(() => buyerCandidates.id),
  candidateSnapshot: jsonb("candidate_snapshot").$type<Record<string, unknown>>().notNull(),
  drivingMiles: real("driving_miles"),
  routeGeometry: jsonb("route_geometry").$type<Array<[number, number]>>(),
  bucket: text("bucket").notNull(),
  overall: text("overall").notNull(),
  evaluations: jsonb("evaluations").$type<Record<string, unknown>>().notNull(),
  evaluatedAt: timestamp("evaluated_at").defaultNow().notNull(),
}, (table) => ({ runCandidateIdx: uniqueIndex("buyer_results_run_candidate_idx").on(table.runId, table.candidateId) }));

export const buyerEvidence = pgTable("buyer_evidence", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  searchId: varchar("search_id").notNull().references(() => buyerSearches.id, { onDelete: "cascade" }),
  candidateId: varchar("candidate_id").notNull().references(() => buyerCandidates.id),
  field: text("field").notNull(),
  status: text("status").notNull(),
  value: jsonb("value"),
  source: text("source"),
  note: text("note"),
  observedAt: timestamp("observed_at").defaultNow().notNull(),
}, (table) => ({
  searchCandidateEvidenceIdx: index("buyer_evidence_search_candidate_idx").on(table.searchId, table.candidateId),
}));

export const buyerDueDiligence = pgTable("buyer_due_diligence", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  searchId: varchar("search_id").notNull().references(() => buyerSearches.id, { onDelete: "cascade" }),
  candidateId: varchar("candidate_id").notNull().references(() => buyerCandidates.id),
  item: text("item").notNull(),
  status: text("status").notNull().default("open"),
  note: text("note"),
  version: integer("version").notNull().default(1),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({ candidateItemIdx: uniqueIndex("buyer_due_diligence_search_candidate_item_idx").on(table.searchId, table.candidateId, table.item) }));

export const buyerNotifications = pgTable("buyer_notifications", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  searchId: varchar("search_id").notNull().references(() => buyerSearches.id, { onDelete: "cascade" }),
  candidateId: varchar("candidate_id").notNull().references(() => buyerCandidates.id),
  runId: varchar("run_id").notNull().references(() => buyerSearchRuns.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  fingerprint: text("fingerprint").notNull(),
  message: text("message").notNull(),
  isRead: boolean("is_read").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({ notificationFingerprintIdx: uniqueIndex("buyer_notifications_fingerprint_idx").on(table.searchId, table.fingerprint) }));

export const buyerSearchChanges = pgTable("buyer_search_changes", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  searchId: varchar("search_id").notNull().references(() => buyerSearches.id, { onDelete: "cascade" }),
  action: text("action").notNull(),
  before: jsonb("before"),
  after: jsonb("after"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertBuyerSearchSchema = z.object({
  name: z.string().min(1).max(200),
  criteria: buyerSearchCriteriaSchema,
  status: z.enum(BUYER_SEARCH_STATUSES as unknown as [string, ...string[]]).optional(),
});
export const updateBuyerSearchSchema = insertBuyerSearchSchema.partial();
export type BuyerSearch = typeof buyerSearches.$inferSelect;
export type BuyerSearchRun = typeof buyerSearchRuns.$inferSelect;
export type BuyerCandidate = typeof buyerCandidates.$inferSelect;
export type BuyerResult = typeof buyerResults.$inferSelect;
export type BuyerEvidence = typeof buyerEvidence.$inferSelect;
export type BuyerDueDiligence = typeof buyerDueDiligence.$inferSelect;
export type BuyerNotification = typeof buyerNotifications.$inferSelect;
export type BuyerSearchChange = typeof buyerSearchChanges.$inferSelect;
