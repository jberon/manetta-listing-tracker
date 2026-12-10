import type { ApiListing } from "@workspace/db";
import { 
  calculateValuation as sharedCalculateValuation, 
  type ValuationResult as SharedValuationResult 
} from "./shared/valuation";

interface ValuationResult {
  targetBuildSqft: number;
  newBuildSaleValue: number;
  constructionBudget: number;
  softCosts: number;
  totalProjectCost: number;
  profitPotential: number;
  profitMarginPct: number;
}

export function calculateValuation(listing: Partial<ApiListing>): ValuationResult | null {
  const result = sharedCalculateValuation({
    purchasePrice: listing.price || 0,
    lotSqft: listing.lotSqft,
    existingSqft: listing.sqft,
    town: listing.town,
    townAvgPricePerSqft: listing.townAvgPricePerSqft,
  });

  if (!result) {
    return null;
  }

  return {
    targetBuildSqft: result.targetBuildSqft,
    newBuildSaleValue: result.newBuildSaleValue,
    constructionBudget: result.constructionBudget,
    softCosts: result.softCosts,
    totalProjectCost: result.totalProjectCost,
    profitPotential: result.profitPotential,
    profitMarginPct: result.profitMarginPct,
  };
}

export function enrichListingWithValuation<T extends Partial<ApiListing>>(listing: T): T {
  const valuation = calculateValuation(listing);
  
  if (!valuation) {
    return listing;
  }
  
  return {
    ...listing,
    ...valuation,
  };
}

export function enrichListingsWithValuation<T extends Partial<ApiListing>>(listings: T[]): T[] {
  return listings.map(enrichListingWithValuation);
}
