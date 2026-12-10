import { storage } from "./storage";
import { fetchAllNJListings, testApiConnection } from "./redfinApi";
import { tryAcquireRefreshLock, releaseRefreshLock } from "./refreshLock";
import { buyerSearchService } from "./buyerSearchService";
import {
  currentDailyWindowStart,
  nextDailyRunAt,
  runIndependentDailyWorkloads,
  startPeriodicWork,
} from "./dailySchedule";
import { logger } from "./lib/logger";

let dailyTimer: NodeJS.Timeout | null = null;
let buyerCatchupTimer: NodeJS.Timeout | null = null;

async function performResidentialRefresh() {
  if (!tryAcquireRefreshLock()) return;
  try {
    if (!(await testApiConnection())) {
      logger.warn("Residential API connection failed; refresh skipped");
      return;
    }
    const incoming = await fetchAllNJListings();
    let added = 0;
    let updated = 0;
    let failed = 0;
    for (const listing of incoming) {
      try {
        const result = await storage.upsertListingWithPriceTracking(listing);
        result.isNew ? added++ : updated++;
      } catch (err) {
        failed++;
        logger.warn({ err, address: listing.address }, "Listing refresh item failed");
      }
    }
    logger.info({ found: incoming.length, added, updated, failed }, "Residential refresh complete");
  } finally {
    releaseRefreshLock();
  }
}

async function refreshResidentialIfDue() {
  const counts = await storage.getListingsCount();
  const listings = counts.total
    ? await storage.getListings({ sortBy: "newest" })
    : [];
  const newest = listings.reduce((time, listing) => {
    const detected = listing.dateDetected ? new Date(listing.dateDetected).getTime() : 0;
    const updated = listing.lastUpdated ? new Date(listing.lastUpdated).getTime() : 0;
    return Math.max(time, detected, updated);
  }, 0);
  if (!newest || newest < currentDailyWindowStart()) {
    await performResidentialRefresh();
  }
}

async function performBuyerCatchup() {
  const outcomes = await buyerSearchService.executeActiveDueSince(currentDailyWindowStart());
  const failures = outcomes.filter((outcome) => outcome.status === "failed").length;
  logger.info({ completed: outcomes.length - failures, failures }, "Buyer search catch-up complete");
}

function scheduleNextDailyRun() {
  if (dailyTimer) clearTimeout(dailyTimer);
  dailyTimer = setTimeout(async () => {
    await runIndependentDailyWorkloads(performResidentialRefresh, performBuyerCatchup);
    scheduleNextDailyRun();
  }, Math.max(1_000, nextDailyRunAt() - Date.now()));
  dailyTimer.unref();
}

export function startScheduledRefreshes() {
  setTimeout(() => {
    void runIndependentDailyWorkloads(refreshResidentialIfDue, performBuyerCatchup);
  }, 5_000).unref();
  scheduleNextDailyRun();
  buyerCatchupTimer = startPeriodicWork(performBuyerCatchup, 5 * 60 * 1000);
}

export function stopScheduledRefreshes() {
  if (dailyTimer) clearTimeout(dailyTimer);
  if (buyerCatchupTimer) clearInterval(buyerCatchupTimer);
  dailyTimer = null;
  buyerCatchupTimer = null;
}