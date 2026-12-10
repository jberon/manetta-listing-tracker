import { storage } from "./storage";
import { fetchAllNJListings, testApiConnection } from "./redfinApi";
import { buyerSearchService } from "./buyerSearchService";

function log(message: string) {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] [refresh-job] ${message}`);
}

async function runRefresh() {
  log("Starting scheduled data refresh...");

  const apiConnected = await testApiConnection();
  if (!apiConnected) {
    log("Residential API connection failed; continuing with buyer searches");
    process.exitCode = 1;
  } else {
    const newListings = await fetchAllNJListings();
    log(`Found ${newListings.length} opportunities from API`);

    let addedCount = 0;
    let updatedCount = 0;
    let failedCount = 0;

    for (const listing of newListings) {
      try {
        const result = await storage.upsertListingWithPriceTracking(listing);
        if (result.isNew) {
          addedCount++;
        } else {
          updatedCount++;
        }
      } catch (e) {
        failedCount++;
        const errorMsg = e instanceof Error ? e.message : String(e);
        log(`Failed to upsert ${listing.address}: ${errorMsg}`);
      }
    }

    log(`Residential refresh complete: Added ${addedCount}, updated ${updatedCount}, failed ${failedCount}`);

    if (failedCount > 0) {
      process.exitCode = 1;
    }
  }

  const buyerOutcomes = await buyerSearchService.executeActive();
  const buyerFailures = buyerOutcomes.filter(outcome => outcome.status === "failed");
  log(`Buyer search refresh complete: ${buyerOutcomes.length - buyerFailures.length} completed, ${buyerFailures.length} failed`);
  if (buyerFailures.length > 0) process.exitCode = 1;
  log(process.exitCode ? "STATUS: FAILED" : "STATUS: SUCCESS");
}

runRefresh()
  .then(() => {
    log("Refresh job finished");
    process.exit(process.exitCode ?? 0);
  })
  .catch((error) => {
    const errorMessage = error instanceof Error ? error.message : String(error);
    log(`Refresh job crashed: ${errorMessage}`);
    process.exit(1);
  });
