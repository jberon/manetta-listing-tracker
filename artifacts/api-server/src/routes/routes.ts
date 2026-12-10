import type { Express } from "express";
import { storage } from "../storage";
import { type ListingFilter, NJ_TOWNS, type NJTown, type TownAnalytics, REMOVAL_REASONS, insertRemovalFeedbackSchema, insertSearchAlertSchema, ALERT_TYPES, type ApiListing, insertBigProjectSchema } from "@workspace/db";
import { fetchAllNJListings, testApiConnection, fetchNearbyComparables, fetchRecentlyRenovatedSold, fetchTownStats, fetchTownSalesHistory } from "../redfinApi";
import { z } from "zod/v4";
import { tryAcquireRefreshLock, releaseRefreshLock, isRefreshInProgress, getLastRefreshCompletedAt } from "../refreshLock";
import { streamPropertyChat, generateMarketInsights } from "../propertyAiChat";
import { generateValuationReport } from "../valuationReport";
import { buyerSearchService } from "../buyerSearchService";
import { CREXI_SEARCH_SCOPE_VERSION, CREXI_SOURCE_VERSION } from "../commercialCrexi";
import { CBRE_SEARCH_SCOPE_VERSION, CBRE_SOURCE_VERSION } from "../commercialCbre";
import { projectCommercialAcquisitionDetails, type CommercialListingDetails } from "../commercialListingDetails";
import { buyerSearches, buyerSearchRuns, buyerResults, buyerCandidates, buyerEvidence, buyerDueDiligence, buyerNotifications } from "@workspace/db";
import { and, eq, desc, inArray } from "drizzle-orm";
import { db } from "../db";
import { criteriaSnapshotsMatch } from "../buyerRequirements";
import { syncBigProjectsForTown, generateTownInvestmentAnalysis, getAllTownsWithProjects, generateAllTownRatings } from "../bigProjectsService";

type BuyerCandidateRow = typeof buyerCandidates.$inferSelect;
type BuyerResultRow = typeof buyerResults.$inferSelect;
type ClientBuyerCandidate = Omit<BuyerCandidateRow, "raw"> & {
  transactionType?: "sale" | "lease";
  leaseRate?: number;
  leaseRateUnit?: string;
  leaseTerm?: string;
  acquisitionDetails: CommercialListingDetails;
};

function safeRouteError(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : "";
  // Drizzle includes SQL text and bound parameters in query errors. Keep
  // those implementation details in server logs, never in API responses.
  if (/\bfailed query\b|\bparams?:\s|(?:insert|select|update|delete)\s+into?\b/i.test(message)) {
    return fallback;
  }
  return message || fallback;
}

function providerEvidenceForClient(evidence: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!evidence) return null;
  // Provider evidence is intentionally curated before crossing the API
  // boundary. It contains marketing facts and availability warnings, never
  // the raw Parse response or credentials.
  const allowed = new Set([
    "provider", "operation", "sourceVersion", "scopeVersion", "transactionType",
    "detailStatus", "detailError", "factConflicts", "searchSummary", "detail", "sourceUrl",
    // Curated public/research leads are kept separate from provider payloads.
    // These fields may contain source links and diligence notes, but never raw
    // connector responses or credentials.
    "researchLead", "researchEvidence", "reviewedFacts", "sources", "sourceLinks", "sourceType", "sourceAuthority", "source",
    "coordinateProvenance",
    "researchStatus", "accessStatus", "unansweredDiligence", "lastResearchedAt",
  ]);
  return Object.fromEntries(Object.entries(evidence).filter(([key]) => allowed.has(key)));
}

function buyerCandidateForClient(candidate: BuyerCandidateRow): ClientBuyerCandidate {
  const { raw: _raw, ...safeCandidate } = candidate;
  const evidence = candidate.providerEvidence;
  const transactionType = evidence?.transactionType === "lease"
    ? "lease"
    : evidence?.transactionType === "sale"
      ? "sale"
      : undefined;
  return {
    ...safeCandidate,
    providerEvidence: providerEvidenceForClient(evidence),
    acquisitionDetails: projectCommercialAcquisitionDetails(candidate as unknown as Record<string, unknown>),
    ...(transactionType
      ? {
          transactionType,
          leaseRate: typeof evidence?.leaseRate === "number" ? evidence.leaseRate : undefined,
          leaseRateUnit: typeof evidence?.leaseRateUnit === "string" ? evidence.leaseRateUnit : undefined,
          leaseTerm: typeof evidence?.leaseTerm === "string" ? evidence.leaseTerm : undefined,
        }
      : {}),
  };
}

function buyerResultForClient(
  result: BuyerResultRow,
) {
  const {
    routeGeometry: _routeGeometry,
    candidateSnapshot: _candidateSnapshot,
    ...safeResult
  } = result;
  return safeResult;
}

export async function registerRoutes(
  app: Express
): Promise<void> {
  // Commercial buyer workspace API. This intentionally does not use residential filters.
  app.get("/api/buyer-searches", async (_req, res) => {
    try { await buyerSearchService.ensureDefault(); res.json(await buyerSearchService.list()); } catch (e) { res.status(500).json({ error: safeRouteError(e, "Failed to list searches") }); }
  });
  app.post("/api/buyer-searches", async (req, res) => {
    try { res.status(201).json(await buyerSearchService.create(req.body)); } catch (e) { res.status(400).json({ error: safeRouteError(e, "Invalid search") }); }
  });
  app.get("/api/buyer-searches/:id/changes", async (req, res) => {
    try {
      const limit = z.coerce.number().int().min(1).max(100).default(50).parse(req.query.limit);
      const search = await buyerSearchService.get(req.params.id);
      if (!search) return res.status(404).json({ error: "Buyer search not found" });
      return res.json(await buyerSearchService.changes(req.params.id, limit));
    } catch (e) {
      return res.status(400).json({ error: e instanceof Error ? e.message : "Invalid history request" });
    }
  });
  app.get("/api/buyer-searches/:id/results/:resultId/route", async (req, res) => {
    try {
      const search = await buyerSearchService.get(req.params.id);
      if (!search) return res.status(404).json({ error: "Buyer search not found" });
      const [route] = await db
        .select({ routeGeometry: buyerResults.routeGeometry })
        .from(buyerResults)
        .innerJoin(buyerSearchRuns, eq(buyerSearchRuns.id, buyerResults.runId))
        .where(and(
          eq(buyerResults.id, req.params.resultId),
          eq(buyerSearchRuns.searchId, search.id),
        ))
        .limit(1);
      if (!route) return res.status(404).json({ error: "Result route not found" });
      return res.json({ routeGeometry: route.routeGeometry });
    } catch (e) {
      return res.status(500).json({ error: safeRouteError(e, "Failed to load route") });
    }
  });
  app.get("/api/buyer-searches/:id", async (req, res) => {
    try {
      const search = await buyerSearchService.get(req.params.id); if (!search) return res.status(404).json({ error: "Buyer search not found" });
      const [latestRun] = await db.select().from(buyerSearchRuns).where(eq(buyerSearchRuns.searchId, search.id)).orderBy(desc(buyerSearchRuns.startedAt)).limit(1);
      const completedRuns = await db.select().from(buyerSearchRuns).where(and(
        eq(buyerSearchRuns.searchId, search.id),
        eq(buyerSearchRuns.status, "completed"),
      )).orderBy(desc(buyerSearchRuns.completedAt)).limit(30);
      const [lastCompletedRun] = completedRuns.filter(run => {
        const status = run.providerStatus;
        if (!status || typeof status !== "object") return false;
        const crexi = (status as Record<string, unknown>).crexi;
        const cbre = (status as Record<string, unknown>).cbre;
        const cbreCompatible = cbre === undefined || (
          cbre &&
          typeof cbre === "object" &&
          (cbre as Record<string, unknown>).sourceVersion === CBRE_SOURCE_VERSION &&
          (cbre as Record<string, unknown>).scopeVersion === CBRE_SEARCH_SCOPE_VERSION
        );
        return Boolean(
          crexi &&
          typeof crexi === "object" &&
          (crexi as Record<string, unknown>).sourceVersion === CREXI_SOURCE_VERSION &&
          (crexi as Record<string, unknown>).scopeVersion === CREXI_SEARCH_SCOPE_VERSION &&
          cbreCompatible,
        );
      });
      const results = lastCompletedRun ? await db.select({ result: buyerResults, candidate: buyerCandidates }).from(buyerResults).innerJoin(buyerCandidates, eq(buyerCandidates.id, buyerResults.candidateId)).where(eq(buyerResults.runId, lastCompletedRun.id)) : [];
      const candidateIds = results.map(row => row.candidate.id);
      const evidence = candidateIds.length
        ? await db.select().from(buyerEvidence).where(and(
            eq(buyerEvidence.searchId, search.id),
            inArray(buyerEvidence.candidateId, candidateIds),
          )).orderBy(desc(buyerEvidence.observedAt))
        : [];
      const dueDiligence = candidateIds.length
        ? await db.select().from(buyerDueDiligence).where(and(eq(buyerDueDiligence.searchId, search.id), inArray(buyerDueDiligence.candidateId, candidateIds)))
        : [];
      const evidenceByCandidate = new Map<string, typeof evidence>();
      for (const item of evidence) evidenceByCandidate.set(item.candidateId, [...(evidenceByCandidate.get(item.candidateId) || []), item]);
      const checklistByCandidate = new Map<string, typeof dueDiligence>();
      for (const item of dueDiligence) checklistByCandidate.set(item.candidateId, [...(checklistByCandidate.get(item.candidateId) || []), item]);
      const expanded = results.map(row => {
        const candidate = buyerCandidateForClient(
          (row.result.candidateSnapshot || row.candidate) as BuyerCandidateRow,
        );
        return {
          candidate,
          result: buyerResultForClient(row.result),
          evidence: evidenceByCandidate.get(row.candidate.id) || [],
          dueDiligence: checklistByCandidate.get(row.candidate.id) || [],
        };
      });
      const notifications = await db.select().from(buyerNotifications).where(eq(buyerNotifications.searchId, search.id)).orderBy(desc(buyerNotifications.createdAt));
      const bucketCounts = expanded.reduce((a, x) => { a[x.result.bucket] = (a[x.result.bucket] || 0) + 1; return a; }, {} as Record<string, number>);
      const resultsAreStale = Boolean(lastCompletedRun) &&
        !criteriaSnapshotsMatch(search.criteria, lastCompletedRun?.criteriaSnapshot);
      return res.json({ search, latestRun, results: expanded, resultsAreStale, providerStatus: latestRun?.providerStatus || null, notifications, bucketCounts });
    } catch (e) { return res.status(500).json({ error: safeRouteError(e, "Failed to load buyer search") }); }
  });
  app.patch("/api/buyer-searches/:id", async (req, res) => { try { const x = await buyerSearchService.update(req.params.id, req.body); return x ? res.json(x) : res.status(404).json({ error: "Buyer search not found" }); } catch (e) { return res.status(400).json({ error: safeRouteError(e, "Invalid search") }); } });
  app.delete("/api/buyer-searches/:id", async (req, res) => { try { const x = await buyerSearchService.setStatus(req.params.id, "deleted"); return x ? res.status(204).end() : res.status(404).json({ error: "Buyer search not found" }); } catch (e) { return res.status(500).json({ error: safeRouteError(e, "Failed to delete search") }); } });
  app.post("/api/buyer-searches/:id/duplicate", async (req, res) => { try { const x = await buyerSearchService.duplicate(req.params.id, z.string().min(1).parse(req.body?.name)); return x ? res.status(201).json(x) : res.status(404).json({ error: "Buyer search not found" }); } catch (e) { return res.status(400).json({ error: safeRouteError(e, "Invalid duplicate") }); } });
  app.post("/api/buyer-searches/:id/status", async (req, res) => { try { const status = z.enum(["active", "paused"]).parse(req.body?.status); const x = await buyerSearchService.setStatus(req.params.id, status); return x ? res.json(x) : res.status(404).json({ error: "Buyer search not found" }); } catch (e) { return res.status(400).json({ error: safeRouteError(e, "Invalid status") }); } });
  app.post("/api/buyer-searches/:id/run", async (req, res) => { try {
    const completed = await buyerSearchService.execute(req.params.id);
    return res.status(201).json({
      run: completed.run,
      providerStatus: completed.providerStatus,
      resultCount: completed.results.length,
    });
  } catch (e) { const code = (e as { statusCode?: number }).statusCode || 503; return res.status(code).json({ error: safeRouteError(e, "Search execution failed") }); } });
  app.post("/api/buyer-searches/:id/enrich-zoning", async (req, res) => { try {
    return res.json(await buyerSearchService.enrichOfficialZoning(req.params.id));
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode || 500;
    return res.status(code).json({ error: safeRouteError(e, "Official zoning enrichment failed") });
  } });
  app.patch("/api/buyer-searches/candidates/:candidateId/evidence", async (req, res) => { try { return res.status(201).json(await buyerSearchService.updateEvidence(req.params.candidateId, req.body)); } catch (e) { return res.status(400).json({ error: safeRouteError(e, "Invalid evidence") }); } });
  app.patch("/api/buyer-searches/candidates/:candidateId/checklist", async (req, res) => { try { return res.json(await buyerSearchService.updateChecklist(req.params.candidateId, req.body)); } catch (e) { return res.status((e as { statusCode?: number }).statusCode || 400).json({ error: safeRouteError(e, "Invalid checklist update") }); } });
  app.post("/api/buyer-searches/notifications/:id/read", async (req, res) => { try { const [x] = await db.update(buyerNotifications).set({ isRead: true }).where(eq(buyerNotifications.id, req.params.id)).returning(); return x ? res.json(x) : res.status(404).json({ error: "Notification not found" }); } catch (e) { return res.status(500).json({ error: "Failed to update notification" }); } });
  // Note: Using real API data only - no seed data

  // GET /api/listings - Get filtered listings
  app.get("/api/listings", async (req, res) => {
    try {
      // Parse query parameters into filters
      const filters: ListingFilter = {};

      // Parse towns (can be multiple) - accepts both "towns" and "towns[]"
      const townsParam = req.query.towns || req.query["towns[]"];
      if (townsParam) {
        const towns = Array.isArray(townsParam) 
          ? townsParam as string[]
          : [townsParam as string];
        
        const validTowns = towns.filter((t): t is NJTown => 
          NJ_TOWNS.includes(t as NJTown)
        );
        
        if (validTowns.length > 0) {
          filters.towns = validTowns;
        }
      }

      // Parse price range
      if (req.query.minPrice) {
        const minPrice = parseInt(req.query.minPrice as string, 10);
        if (!isNaN(minPrice)) {
          filters.minPrice = minPrice;
        }
      }
      if (req.query.maxPrice) {
        const maxPrice = parseInt(req.query.maxPrice as string, 10);
        if (!isNaN(maxPrice)) {
          filters.maxPrice = maxPrice;
        }
      }

      // Parse signal strength
      if (req.query.signalStrength) {
        const strength = req.query.signalStrength as string;
        if (["high", "medium", "low", "all"].includes(strength)) {
          filters.signalStrength = strength as ListingFilter["signalStrength"];
        }
      }

      // Parse status
      if (req.query.status) {
        const status = req.query.status as string;
        if (["new", "updated", "all"].includes(status)) {
          filters.status = status as ListingFilter["status"];
        }
      }

      // Parse sort
      if (req.query.sortBy) {
        const sortBy = req.query.sortBy as string;
        if (["recommended", "newest", "price-asc", "price-desc", "price-sqft", "lot-size", "days-on-market", "profit"].includes(sortBy)) {
          filters.sortBy = sortBy as ListingFilter["sortBy"];
        }
      }

      // Parse heating type
      if (req.query.heatingType) {
        const heatingType = req.query.heatingType as string;
        if (["gas", "oil", "all"].includes(heatingType)) {
          filters.heatingType = heatingType as ListingFilter["heatingType"];
        }
      }

      // Parse wetlands
      if (req.query.wetlands) {
        const wetlands = req.query.wetlands as string;
        if (["yes", "no", "all"].includes(wetlands)) {
          filters.wetlands = wetlands as ListingFilter["wetlands"];
        }
      }

      // Parse minimum profit
      if (req.query.minProfit) {
        const minProfit = parseInt(req.query.minProfit as string, 10);
        if (!isNaN(minProfit)) {
          filters.minProfit = minProfit;
        }
      }

      // Parse minimum profit margin
      if (req.query.minProfitMargin) {
        const minProfitMargin = parseInt(req.query.minProfitMargin as string, 10);
        if (!isNaN(minProfitMargin)) {
          filters.minProfitMargin = minProfitMargin;
        }
      }

      // Parse profitable only filter
      if (req.query.profitableOnly === "true") {
        filters.profitableOnly = true;
      }

      // Get listings and counts
      const [listings, counts] = await Promise.all([
        storage.getListings(filters),
        storage.getListingsCount(),
      ]);

      // Get the actual last refresh time from the most recently updated listing
      let lastRunTimestamp = new Date().toISOString();
      if (listings.length > 0) {
        // Find the most recent dateDetected or lastUpdated across all listings
        const timestamps = listings.map(l => {
          const detected = new Date(l.dateDetected).getTime();
          const updated = l.lastUpdated ? new Date(l.lastUpdated).getTime() : 0;
          return Math.max(detected, updated);
        });
        const mostRecent = Math.max(...timestamps);
        lastRunTimestamp = new Date(mostRecent).toISOString();
      }

      res.json({
        listings,
        total: listings.length, // Return filtered count, not total
        totalInDb: counts.total, // Also provide total in database for reference
        lastRunTimestamp,
        newCount: counts.newCount,
        updatedCount: counts.updatedCount,
      });
    } catch (error) {
      console.error("Error fetching listings:", error);
      res.status(500).json({ error: "Failed to fetch listings" });
    }
  });

  // GET /api/listings/:id - Get a single listing by ID
  app.get("/api/listings/:id", async (req, res) => {
    try {
      const { id } = req.params;
      const listing = await storage.getListingById(id);
      
      if (!listing) {
        return res.status(404).json({ error: "Listing not found" });
      }
      
      return res.json(listing);
    } catch (error) {
      console.error("Error fetching listing:", error);
      return res.status(500).json({ error: "Failed to fetch listing" });
    }
  });

  // GET /api/saved - Get saved property IDs
  app.get("/api/saved", async (_req, res) => {
    try {
      const saved = await storage.getSavedProperties();
      res.json(saved);
    } catch (error) {
      console.error("Error fetching saved properties:", error);
      res.status(500).json({ error: "Failed to fetch saved properties" });
    }
  });

  // POST /api/saved/:listingId - Save a property
  app.post("/api/saved/:listingId", async (req, res) => {
    try {
      const { listingId } = req.params;
      const { notes } = req.body || {};
      const saved = await storage.saveProperty(listingId, notes);
      res.json(saved);
    } catch (error) {
      console.error("Error saving property:", error);
      res.status(500).json({ error: "Failed to save property" });
    }
  });

  // DELETE /api/saved/:listingId - Unsave a property
  app.delete("/api/saved/:listingId", async (req, res) => {
    try {
      const { listingId } = req.params;
      await storage.unsaveProperty(listingId);
      res.json({ success: true });
    } catch (error) {
      console.error("Error unsaving property:", error);
      res.status(500).json({ error: "Failed to unsave property" });
    }
  });

  // GET /api/listings/:id/notes - Get notes for a listing
  app.get("/api/listings/:id/notes", async (req, res) => {
    try {
      const { id } = req.params;
      const notes = await storage.getNotesForListing(id);
      res.json(notes);
    } catch (error) {
      console.error("Error fetching notes:", error);
      res.status(500).json({ error: "Failed to fetch notes" });
    }
  });

  // POST /api/listings/:id/notes - Add a note to a listing
  app.post("/api/listings/:id/notes", async (req, res) => {
    try {
      const { id } = req.params;
      const { author, content } = req.body;
      
      if (!author || !content) {
        return res.status(400).json({ error: "Author and content are required" });
      }
      
      if (!["Dean", "Rob"].includes(author)) {
        return res.status(400).json({ error: "Author must be Dean or Rob" });
      }
      
      const note = await storage.createNote({
        listingId: id,
        author,
        content,
      });
      return res.json(note);
    } catch (error) {
      console.error("Error creating note:", error);
      return res.status(500).json({ error: "Failed to create note" });
    }
  });

  // DELETE /api/notes/:id - Delete a note
  app.delete("/api/notes/:id", async (req, res) => {
    try {
      const { id } = req.params;
      await storage.deleteNote(id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting note:", error);
      res.status(500).json({ error: "Failed to delete note" });
    }
  });

  // GET /api/listings/:id/comparables - Get nearby sold properties
  app.get("/api/listings/:id/comparables", async (req, res) => {
    try {
      const { id } = req.params;
      const listing = await storage.getListingById(id);
      
      if (!listing) {
        return res.status(404).json({ error: "Listing not found" });
      }
      
      if (!listing.latitude || !listing.longitude) {
        return res.json({ comparables: [], message: "No location data for this listing" });
      }
      
      const lat = typeof listing.latitude === 'string' ? parseFloat(listing.latitude) : listing.latitude;
      const lng = typeof listing.longitude === 'string' ? parseFloat(listing.longitude) : listing.longitude;
      
      const comps = await fetchNearbyComparables(lat, lng, 0.5);
      return res.json({ comparables: comps });
    } catch (error) {
      console.error("Error fetching comparables:", error);
      return res.status(500).json({ error: "Failed to fetch comparables" });
    }
  });

  // GET /api/listings/:id/renovated-sold - Get recently sold renovated homes nearby
  app.get("/api/listings/:id/renovated-sold", async (req, res) => {
    try {
      const { id } = req.params;
      const listing = await storage.getListingById(id);
      
      if (!listing) {
        return res.status(404).json({ error: "Listing not found" });
      }
      
      if (!listing.latitude || !listing.longitude) {
        return res.json({ renovatedSold: [], message: "No location data for this listing" });
      }
      
      const lat = typeof listing.latitude === 'string' ? parseFloat(listing.latitude) : listing.latitude;
      const lng = typeof listing.longitude === 'string' ? parseFloat(listing.longitude) : listing.longitude;
      
      const renovated = await fetchRecentlyRenovatedSold(lat, lng, 1.0);
      return res.json({ renovatedSold: renovated });
    } catch (error) {
      console.error("Error fetching renovated sold homes:", error);
      return res.status(500).json({ error: "Failed to fetch renovated sold homes" });
    }
  });

  // GET /api/refresh/status - Whether a refresh (manual or scheduled) is currently running
  app.get("/api/refresh/status", (_req, res) => {
    res.json({
      refreshing: isRefreshInProgress(),
      lastCompletedAt: getLastRefreshCompletedAt(),
    });
  });

  // POST /api/refresh - Refresh listings from Realtor API
  app.post("/api/refresh", async (_req, res) => {
    if (!tryAcquireRefreshLock()) {
      return res.status(409).json({
        error: "A refresh is already running. Please wait for it to finish.",
      });
    }
    try {
      const apiConnected = await testApiConnection();
      if (!apiConnected) {
        return res.status(503).json({ error: "API connection failed. Redfin may be temporarily unavailable." });
      }

      console.log("Starting to fetch real listings from Redfin...");
      const newListings = await fetchAllNJListings();
      
      if (newListings.length === 0) {
        return res.json({ 
          success: true, 
          message: "No new investment opportunities found matching investor keywords",
          count: 0,
          added: 0,
          updated: 0,
          priceChanges: 0,
          failed: 0
        });
      }

      let addedCount = 0;
      let updatedCount = 0;
      let priceChangeCount = 0;
      let failedCount = 0;
      const errors: string[] = [];
      const priceChanges: { address: string; oldPrice: number; newPrice: number }[] = [];
      
      for (const listing of newListings) {
        try {
          const result = await storage.upsertListingWithPriceTracking(listing);
          
          if (result.isNew) {
            // New listing added
            addedCount++;
          } else {
            // Existing listing updated
            updatedCount++;
            if (result.priceChanged && result.oldPrice) {
              priceChangeCount++;
              priceChanges.push({
                address: listing.address,
                oldPrice: result.oldPrice,
                newPrice: listing.price,
              });
            }
          }
        } catch (error) {
          failedCount++;
          const errorMsg = error instanceof Error ? error.message : "Unknown error";
          if (errors.length < 5) {
            errors.push(`${listing.address}: ${errorMsg}`);
          }
          console.error("Error upserting listing:", listing.address, error);
        }
      }

      const successRate = Math.round(((addedCount + updatedCount) / newListings.length) * 100);
      
      return res.json({
        success: addedCount > 0 || updatedCount > 0,
        message: `Found ${newListings.length} opportunities. Added ${addedCount} new, updated ${updatedCount} (${priceChangeCount} price changes). ${successRate}% success.`,
        count: newListings.length,
        added: addedCount,
        updated: updatedCount,
        priceChanges: priceChangeCount,
        priceChangeDetails: priceChanges.slice(0, 5),
        failed: failedCount,
        errors: errors.length > 0 ? errors : undefined
      });
    } catch (error) {
      console.error("Error refreshing listings:", error);
      return res.status(500).json({ error: "Failed to refresh listings" });
    } finally {
      releaseRefreshLock();
    }
  });

  // GET /api/test-api - Test API connection
  app.get("/api/test-api", async (_req, res) => {
    try {
      const connected = await testApiConnection();
      res.json({ connected });
    } catch (error) {
      console.error("Error testing API:", error);
      res.status(500).json({ connected: false, error: "Test failed" });
    }
  });

  // GET /api/analytics/towns - Get per-town analytics
  app.get("/api/analytics/towns", async (_req, res) => {
    try {
      const townsAnalytics: (TownAnalytics & { availableListings?: number })[] = [];
      
      for (const town of NJ_TOWNS) {
        const stats = await fetchTownStats(town);
        if (stats) {
          // Also get actual count from database for this town
          const dbListings = await storage.getListings({ towns: [town as NJTown] });
          townsAnalytics.push({
            ...stats,
            availableListings: dbListings.length,
          });
        }
      }
      
      res.json({
        towns: townsAnalytics,
        lastUpdated: new Date().toISOString(),
      });
    } catch (error) {
      console.error("Error fetching town analytics:", error);
      res.status(500).json({ error: "Failed to fetch town analytics" });
    }
  });

  // GET /api/analytics/sold - Get sold-only analytics for all towns
  app.get("/api/analytics/sold", async (_req, res) => {
    try {
      const { fetchTownSoldOnly } = await import("../redfinApi");
      const soldAnalytics: any[] = [];
      
      for (const town of NJ_TOWNS) {
        const stats = await fetchTownSoldOnly(town);
        if (stats) {
          soldAnalytics.push(stats);
        }
      }
      
      res.json({
        towns: soldAnalytics,
        lastUpdated: new Date().toISOString(),
      });
    } catch (error) {
      console.error("Error fetching sold analytics:", error);
      res.status(500).json({ error: "Failed to fetch sold analytics" });
    }
  });

  // Training Samples API
  
  // GET /api/training - Get all training samples
  app.get("/api/training", async (_req, res) => {
    try {
      const samples = await storage.getTrainingSamples();
      res.json({ samples });
    } catch (error) {
      console.error("Error fetching training samples:", error);
      res.status(500).json({ error: "Failed to fetch training samples" });
    }
  });

  // POST /api/training - Submit a new training sample (property URL)
  app.post("/api/training", async (req, res) => {
    try {
      const { url, userFeedback } = req.body;
      
      if (!url || typeof url !== "string") {
        return res.status(400).json({ error: "URL is required" });
      }
      
      // Validate URL format (Redfin or general property URL)
      const urlPattern = /^https?:\/\/.+/i;
      if (!urlPattern.test(url)) {
        return res.status(400).json({ error: "Invalid URL format" });
      }
      
      // Create the training sample
      const sample = await storage.createTrainingSample({
        url,
        userFeedback: userFeedback || null,
        status: "pending",
      });
      
      return res.json({
        success: true, 
        sample,
        message: "Property submitted for analysis. We'll review why it was excluded or include similar properties."
      });
    } catch (error) {
      console.error("Error creating training sample:", error);
      return res.status(500).json({ error: "Failed to submit training sample" });
    }
  });

  // PATCH /api/training/:id - Update training sample (add analysis results)
  app.patch("/api/training/:id", async (req, res) => {
    try {
      const { id } = req.params;
      const updates = req.body;
      
      const sample = await storage.updateTrainingSample(id, updates);
      
      if (!sample) {
        return res.status(404).json({ error: "Training sample not found" });
      }
      
      return res.json({ success: true, sample });
    } catch (error) {
      console.error("Error updating training sample:", error);
      return res.status(500).json({ error: "Failed to update training sample" });
    }
  });

  // POST /api/listings/:id/remove - Remove a listing with feedback
  app.post("/api/listings/:id/remove", async (req, res) => {
    try {
      const { id } = req.params;
      
      // Validate using Zod schema
      const removalSchema = z.object({
        reason: z.enum(REMOVAL_REASONS as readonly [string, ...string[]]),
        reasonDetails: z.string().max(500).nullish(),
      });
      
      const parsed = removalSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid input", details: parsed.error.issues });
      }
      
      const { reason, reasonDetails } = parsed.data;
      
      const feedback = await storage.createRemovalFeedback({
        listingId: id,
        reason,
        reasonDetails: reasonDetails || null,
      });
      
      return res.json({ success: true, feedback });
    } catch (error) {
      console.error("Error removing listing:", error);
      return res.status(500).json({ error: "Failed to remove listing" });
    }
  });

  // DELETE /api/listings/:id/remove - Undo removal (restore listing)
  app.delete("/api/listings/:id/remove", async (req, res) => {
    try {
      const { id } = req.params;
      await storage.deleteRemovalFeedback(id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error restoring listing:", error);
      res.status(500).json({ error: "Failed to restore listing" });
    }
  });

  // GET /api/removal-feedback - Get all removal feedback
  app.get("/api/removal-feedback", async (_req, res) => {
    try {
      const feedback = await storage.getRemovalFeedback();
      res.json({ feedback });
    } catch (error) {
      console.error("Error fetching removal feedback:", error);
      res.status(500).json({ error: "Failed to fetch removal feedback" });
    }
  });

  // GET /api/removal-feedback/stats - Get removal statistics for learning
  app.get("/api/removal-feedback/stats", async (_req, res) => {
    try {
      const stats = await storage.getRemovalStats();
      res.json({ stats });
    } catch (error) {
      console.error("Error fetching removal stats:", error);
      res.status(500).json({ error: "Failed to fetch removal stats" });
    }
  });

  // -------------------- SEARCH ALERTS API --------------------

  // GET /api/alerts - Get all search alerts
  app.get("/api/alerts", async (_req, res) => {
    try {
      const alerts = await storage.getSearchAlerts();
      res.json({ alerts });
    } catch (error) {
      console.error("Error fetching alerts:", error);
      res.status(500).json({ error: "Failed to fetch alerts" });
    }
  });

  // GET /api/alerts/:id - Get a specific alert
  app.get("/api/alerts/:id", async (req, res) => {
    try {
      const alert = await storage.getSearchAlertById(req.params.id);
      if (!alert) {
        return res.status(404).json({ error: "Alert not found" });
      }
      return res.json({ alert });
    } catch (error) {
      console.error("Error fetching alert:", error);
      return res.status(500).json({ error: "Failed to fetch alert" });
    }
  });

  // POST /api/alerts - Create a new search alert
  app.post("/api/alerts", async (req, res) => {
    try {
      const alertSchema = z.object({
        name: z.string().min(1).max(100),
        alertType: z.enum(ALERT_TYPES as readonly [string, ...string[]]).default("both"),
        isActive: z.number().min(0).max(1).default(1),
        towns: z.string().nullish(), // JSON array of towns
        minPrice: z.number().nullish(),
        maxPrice: z.number().nullish(),
        minProfit: z.number().nullish(),
        minLotSqft: z.number().nullish(),
        signalStrength: z.string().nullish(),
        priceDropThreshold: z.number().min(1).max(100).nullish(),
      });

      const parsed = alertSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid input", details: parsed.error.issues });
      }

      const alert = await storage.createSearchAlert(parsed.data);
      return res.status(201).json({ alert });
    } catch (error) {
      console.error("Error creating alert:", error);
      return res.status(500).json({ error: "Failed to create alert" });
    }
  });

  // PATCH /api/alerts/:id - Update an alert
  app.patch("/api/alerts/:id", async (req, res) => {
    try {
      const alertSchema = z.object({
        name: z.string().min(1).max(100).optional(),
        alertType: z.enum(ALERT_TYPES as readonly [string, ...string[]]).optional(),
        isActive: z.number().min(0).max(1).optional(),
        towns: z.string().nullish(),
        minPrice: z.number().nullish(),
        maxPrice: z.number().nullish(),
        minProfit: z.number().nullish(),
        minLotSqft: z.number().nullish(),
        signalStrength: z.string().nullish(),
        priceDropThreshold: z.number().min(1).max(100).nullish(),
      });

      const parsed = alertSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid input", details: parsed.error.issues });
      }

      const alert = await storage.updateSearchAlert(req.params.id, parsed.data);
      if (!alert) {
        return res.status(404).json({ error: "Alert not found" });
      }
      return res.json({ alert });
    } catch (error) {
      console.error("Error updating alert:", error);
      return res.status(500).json({ error: "Failed to update alert" });
    }
  });

  // DELETE /api/alerts/:id - Delete an alert
  app.delete("/api/alerts/:id", async (req, res) => {
    try {
      await storage.deleteSearchAlert(req.params.id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting alert:", error);
      res.status(500).json({ error: "Failed to delete alert" });
    }
  });

  // -------------------- ALERT NOTIFICATIONS API --------------------

  // GET /api/notifications - Get alert notifications
  app.get("/api/notifications", async (req, res) => {
    try {
      const unreadOnly = req.query.unreadOnly === "true";
      const notifications = await storage.getAlertNotifications(unreadOnly);
      const unreadCount = await storage.getUnreadNotificationCount();
      res.json({ notifications, unreadCount });
    } catch (error) {
      console.error("Error fetching notifications:", error);
      res.status(500).json({ error: "Failed to fetch notifications" });
    }
  });

  // POST /api/notifications/:id/read - Mark a notification as read
  app.post("/api/notifications/:id/read", async (req, res) => {
    try {
      await storage.markNotificationRead(req.params.id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error marking notification read:", error);
      res.status(500).json({ error: "Failed to mark notification read" });
    }
  });

  // POST /api/notifications/read-all - Mark all notifications as read
  app.post("/api/notifications/read-all", async (_req, res) => {
    try {
      await storage.markAllNotificationsRead();
      res.json({ success: true });
    } catch (error) {
      console.error("Error marking all notifications read:", error);
      res.status(500).json({ error: "Failed to mark all notifications read" });
    }
  });

  // GET /api/listings/:id/price-history - Get price history for a listing
  app.get("/api/listings/:id/price-history", async (req, res) => {
    try {
      const history = await storage.getPriceHistory(req.params.id);
      res.json({ history });
    } catch (error) {
      console.error("Error fetching price history:", error);
      res.status(500).json({ error: "Failed to fetch price history" });
    }
  });

  // POST /api/ai/chat - AI chat with property context (streaming)
  app.post("/api/ai/chat", async (req, res) => {
    try {
      const { messages } = req.body;
      
      if (!messages || !Array.isArray(messages)) {
        return res.status(400).json({ error: "Messages array is required" });
      }

      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");

      await streamPropertyChat(
        messages,
        (content) => {
          res.write(`data: ${JSON.stringify({ content })}\n\n`);
        },
        () => {
          res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
          res.end();
        }
      );
      return;
    } catch (error) {
      console.error("Error in AI chat:", error);
      if (res.headersSent) {
        res.write(`data: ${JSON.stringify({ error: "Failed to process chat" })}\n\n`);
        res.end();
        return;
      } else {
        return res.status(500).json({ error: "Failed to process chat" });
      }
    }
  });

  // GET /api/ai/market-insights - Get AI-generated market insights
  app.get("/api/ai/market-insights", async (_req, res) => {
    try {
      const insights = await generateMarketInsights();
      res.json(insights);
    } catch (error) {
      console.error("Error generating market insights:", error);
      res.status(500).json({ error: "Failed to generate market insights" });
    }
  });

  // GET /api/towns/:name/sales-history - Get town sales history for the last 12 months
  app.get("/api/towns/:name/sales-history", async (req, res) => {
    try {
      const townName = req.params.name;
      if (!NJ_TOWNS.includes(townName as NJTown)) {
        return res.status(400).json({ error: "Invalid town name" });
      }
      
      const salesHistory = await fetchTownSalesHistory(townName);
      return res.json(salesHistory);
    } catch (error) {
      console.error("Error fetching town sales history:", error);
      return res.status(500).json({ error: "Failed to fetch town sales history" });
    }
  });

  // GET /api/listings/:id/valuation-report - Generate comprehensive valuation report with predictive analytics
  app.get("/api/listings/:id/valuation-report", async (req, res) => {
    try {
      const listingId = req.params.id;
      const listing = await storage.getListingById(listingId);
      
      if (!listing) {
        return res.status(404).json({ error: "Listing not found" });
      }
      
      const report = await generateValuationReport({ listing });
      
      if (!report) {
        return res.status(500).json({ error: "Failed to generate valuation report" });
      }
      
      return res.json(report);
    } catch (error) {
      console.error("Error generating valuation report:", error);
      return res.status(500).json({ error: "Failed to generate valuation report" });
    }
  });

  // -------------------- BIG PROJECTS API --------------------

  // GET /api/projects - Get all big projects (optionally filtered by town)
  app.get("/api/projects", async (req, res) => {
    try {
      const town = req.query.town as string | undefined;
      if (town && !NJ_TOWNS.includes(town as NJTown)) {
        return res.status(400).json({ error: "Invalid town name" });
      }
      
      const projects = await storage.getBigProjects(town);
      return res.json({ projects });
    } catch (error) {
      console.error("Error fetching projects:", error);
      return res.status(500).json({ error: "Failed to fetch projects" });
    }
  });

  // POST /api/projects - Create a new big project manually
  app.post("/api/projects", async (req, res) => {
    try {
      const parsed = insertBigProjectSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid input", details: parsed.error.issues });
      }
      
      const project = await storage.createBigProject(parsed.data);
      return res.status(201).json({ project });
    } catch (error) {
      console.error("Error creating project:", error);
      return res.status(500).json({ error: "Failed to create project" });
    }
  });

  // POST /api/projects/sync/:town - Sync big projects from NJ permit data
  app.post("/api/projects/sync/:town", async (req, res) => {
    try {
      const townName = req.params.town;
      if (!NJ_TOWNS.includes(townName as NJTown)) {
        return res.status(400).json({ error: "Invalid town name" });
      }
      
      const projects = await syncBigProjectsForTown(townName);
      return res.json({ projects, synced: true });
    } catch (error) {
      console.error("Error syncing projects:", error);
      return res.status(500).json({ error: "Failed to sync projects" });
    }
  });

  // GET /api/projects/summary - Get summary of projects by town
  app.get("/api/projects/summary", async (_req, res) => {
    try {
      const summary = await getAllTownsWithProjects();
      res.json({ summary });
    } catch (error) {
      console.error("Error fetching projects summary:", error);
      res.status(500).json({ error: "Failed to fetch projects summary" });
    }
  });

  // GET /api/towns/:name/investment-analysis - Get AI investment analysis for a town
  app.get("/api/towns/:name/investment-analysis", async (req, res) => {
    try {
      const townName = req.params.name;
      if (!NJ_TOWNS.includes(townName as NJTown)) {
        return res.status(400).json({ error: "Invalid town name" });
      }
      
      const analysis = await generateTownInvestmentAnalysis(townName);
      return res.json(analysis);
    } catch (error) {
      console.error("Error generating investment analysis:", error);
      return res.status(500).json({ error: "Failed to generate investment analysis" });
    }
  });

  // POST /api/towns/generate-all-ratings - Generate ratings for all towns
  app.post("/api/towns/generate-all-ratings", async (_req, res) => {
    try {
      res.json({ message: "Generating ratings in background" });
      generateAllTownRatings();
    } catch (error) {
      console.error("Error starting rating generation:", error);
      res.status(500).json({ error: "Failed to start rating generation" });
    }
  });

  // GET /api/projects/export - Export all projects as CSV
  app.get("/api/projects/export", async (req, res) => {
    try {
      const town = req.query.town as string | undefined;
      const projects = await storage.getBigProjects(town);
      
      const headers = ["Town", "Title", "Category", "Status", "Est. Value", "Block", "Lot", "Permit #", "Permit Type", "Use Group", "Fees", "Permit Status", "Municipality", "County", "Permit Date"];
      const rows = projects.map(p => [
        p.town,
        p.title,
        p.category,
        p.status,
        p.estimatedValue || "",
        p.block || "",
        p.lot || "",
        p.permitNumber || "",
        p.permitType || "",
        p.useGroup || "",
        p.totalFees || "",
        p.permitStatus || "",
        p.municipality || "",
        p.county || "",
        p.sourcePublishedAt ? new Date(p.sourcePublishedAt).toLocaleDateString() : "",
      ]);
      
      const csv = [headers.join(","), ...rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(","))].join("\n");
      
      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", `attachment; filename=development-projects${town ? `-${town}` : ""}.csv`);
      res.send(csv);
    } catch (error) {
      console.error("Error exporting projects:", error);
      res.status(500).json({ error: "Failed to export projects" });
    }
  });

}
