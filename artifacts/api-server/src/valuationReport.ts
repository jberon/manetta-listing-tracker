import type { ApiListing, ValuationReport } from "@workspace/db";
import { 
  calculateValuation, 
  TOWN_NEW_BUILD_PPSF, 
  VALUATION_DEFAULTS 
} from "./shared/valuation";
import { 
  fetchTownSalesHistory, 
  type TownSalesHistory, 
  type SalesHistoryMonth, 
  type SoldPropertyDetail 
} from "./redfinApi";

interface GenerateReportParams {
  listing: ApiListing;
  townSalesHistory?: TownSalesHistory;
}

function calculateMonthlyAppreciation(monthlyData: TownSalesHistory["monthlyData"]): number {
  if (monthlyData.length < 2) return 0;
  
  const sortedData = [...monthlyData].sort((a, b) => a.month.localeCompare(b.month));
  const oldestMonth = sortedData[0];
  const newestMonth = sortedData[sortedData.length - 1];
  
  if (oldestMonth.medianPrice <= 0) return 0;
  
  const monthsElapsed = sortedData.length;
  const totalChange = (newestMonth.medianPrice - oldestMonth.medianPrice) / oldestMonth.medianPrice;
  
  return (totalChange / monthsElapsed) * 100;
}

function determineMarketTrend(priceChange12Mo: number): "appreciating" | "stable" | "declining" {
  if (priceChange12Mo > 3) return "appreciating";
  if (priceChange12Mo < -3) return "declining";
  return "stable";
}

function calculateRiskFactors(
  listing: ApiListing, 
  townSalesHistory: TownSalesHistory,
  valuation: ReturnType<typeof calculateValuation>
): { factor: string; impact: "positive" | "neutral" | "negative"; description: string }[] {
  const factors: { factor: string; impact: "positive" | "neutral" | "negative"; description: string }[] = [];
  
  if (listing.daysOnMarket !== undefined) {
    if (listing.daysOnMarket > 90) {
      factors.push({
        factor: "Days on Market",
        impact: "positive",
        description: `Property has been listed for ${listing.daysOnMarket} days, indicating potential for negotiation`
      });
    } else if (listing.daysOnMarket < 14) {
      factors.push({
        factor: "Days on Market",
        impact: "negative",
        description: "New listing may have competing offers"
      });
    }
  }
  
  if (listing.yearBuilt && listing.yearBuilt < 1960) {
    factors.push({
      factor: "Property Age",
      impact: "positive",
      description: `Built in ${listing.yearBuilt}, ideal teardown candidate with potentially outdated systems`
    });
  }
  
  if (listing.lotSqft && listing.lotSqft >= 15000) {
    factors.push({
      factor: "Lot Size",
      impact: "positive",
      description: `Large ${(listing.lotSqft / 43560).toFixed(2)} acre lot allows for flexible development`
    });
  } else if (listing.lotSqft && listing.lotSqft < 8000) {
    factors.push({
      factor: "Lot Size",
      impact: "negative",
      description: "Smaller lot may limit build size and reduce profit potential"
    });
  }
  
  if (listing.hasWetlands) {
    factors.push({
      factor: "Wetlands",
      impact: "negative",
      description: "Property may have wetland restrictions affecting buildable area"
    });
  }
  
  if (townSalesHistory.summary.priceChange12Mo > 5) {
    factors.push({
      factor: "Market Appreciation",
      impact: "positive",
      description: `${listing.town} market up ${townSalesHistory.summary.priceChange12Mo}% YoY`
    });
  } else if (townSalesHistory.summary.priceChange12Mo < -5) {
    factors.push({
      factor: "Market Decline",
      impact: "negative",
      description: `${listing.town} market down ${Math.abs(townSalesHistory.summary.priceChange12Mo)}% YoY`
    });
  }
  
  if (valuation && valuation.profitMarginPct >= 25) {
    factors.push({
      factor: "Profit Margin",
      impact: "positive",
      description: `Strong ${valuation.profitMarginPct}% projected profit margin`
    });
  } else if (valuation && valuation.profitMarginPct < 10) {
    factors.push({
      factor: "Profit Margin",
      impact: "negative",
      description: `Thin ${valuation.profitMarginPct}% projected profit margin increases risk`
    });
  }
  
  if (townSalesHistory.summary.totalSales >= 20) {
    factors.push({
      factor: "Market Liquidity",
      impact: "positive",
      description: `${townSalesHistory.summary.totalSales} sales in last 12 months indicates active market`
    });
  } else if (townSalesHistory.summary.totalSales < 10) {
    factors.push({
      factor: "Market Liquidity",
      impact: "negative",
      description: `Only ${townSalesHistory.summary.totalSales} sales in last 12 months may extend sale timeline`
    });
  }
  
  const townPpsf = TOWN_NEW_BUILD_PPSF[listing.town];
  if (townPpsf && townPpsf >= 550) {
    factors.push({
      factor: "Premium Market",
      impact: "positive",
      description: `${listing.town} is a premium market with new builds averaging $${townPpsf}/sqft`
    });
  }
  
  return factors;
}

function calculateRiskScore(
  factors: { factor: string; impact: "positive" | "neutral" | "negative"; description: string }[]
): { score: number; level: "low" | "medium" | "high" } {
  let score = 5;
  
  for (const factor of factors) {
    if (factor.impact === "positive") score -= 0.5;
    if (factor.impact === "negative") score += 0.5;
  }
  
  score = Math.max(1, Math.min(10, score));
  
  let level: "low" | "medium" | "high";
  if (score <= 3) level = "low";
  else if (score <= 6) level = "medium";
  else level = "high";
  
  return { score: Math.round(score), level };
}

function generateScenarios(
  listing: ApiListing,
  valuation: NonNullable<ReturnType<typeof calculateValuation>>,
  monthlyAppreciation: number
): ValuationReport["predictiveAnalytics"]["scenarios"] {
  const scenarios: ValuationReport["predictiveAnalytics"]["scenarios"] = [];
  
  scenarios.push({
    name: "Base Case",
    description: "Standard teardown and new construction at market rates",
    projectCost: valuation.totalProjectCost,
    saleValue: valuation.newBuildSaleValue,
    profit: valuation.profitPotential,
    roi: valuation.profitMarginPct,
    timeline: "12-18 months"
  });
  
  const conservativeMultiplier = 0.92;
  const conservativeSaleValue = Math.round(valuation.newBuildSaleValue * conservativeMultiplier);
  const conservativeProfit = conservativeSaleValue - valuation.totalProjectCost;
  scenarios.push({
    name: "Conservative",
    description: "8% below expected sale price, accounting for market softening",
    projectCost: valuation.totalProjectCost,
    saleValue: conservativeSaleValue,
    profit: conservativeProfit,
    roi: Math.round((conservativeProfit / valuation.totalProjectCost) * 100),
    timeline: "15-20 months"
  });
  
  const optimisticMultiplier = 1 + (monthlyAppreciation * 12) / 100;
  const optimisticSaleValue = Math.round(valuation.newBuildSaleValue * Math.max(optimisticMultiplier, 1.05));
  const optimisticProfit = optimisticSaleValue - valuation.totalProjectCost;
  scenarios.push({
    name: "Optimistic",
    description: "Market continues appreciating at current rate through sale",
    projectCost: valuation.totalProjectCost,
    saleValue: optimisticSaleValue,
    profit: optimisticProfit,
    roi: Math.round((optimisticProfit / valuation.totalProjectCost) * 100),
    timeline: "10-14 months"
  });
  
  const quickFlipCost = Math.round(listing.price * 1.15);
  const quickFlipValue = Math.round(listing.price * 1.35);
  const quickFlipProfit = quickFlipValue - quickFlipCost;
  scenarios.push({
    name: "Quick Flip (No Build)",
    description: "Sell land to another developer without construction",
    projectCost: quickFlipCost,
    saleValue: quickFlipValue,
    profit: quickFlipProfit,
    roi: Math.round((quickFlipProfit / quickFlipCost) * 100),
    timeline: "2-4 months"
  });
  
  return scenarios;
}

function generateRecommendation(
  valuation: NonNullable<ReturnType<typeof calculateValuation>>,
  riskLevel: "low" | "medium" | "high",
  priceChange12Mo: number,
  factors: { factor: string; impact: "positive" | "neutral" | "negative"; description: string }[]
): ValuationReport["recommendation"] {
  let action: "strong_buy" | "buy" | "hold" | "pass";
  let confidence: number;
  const keyPoints: string[] = [];
  
  const positiveFactors = factors.filter(f => f.impact === "positive").length;
  const negativeFactors = factors.filter(f => f.impact === "negative").length;
  
  if (valuation.profitMarginPct >= 25 && riskLevel === "low") {
    action = "strong_buy";
    confidence = 85;
    keyPoints.push("Exceptional profit margin with low risk profile");
  } else if (valuation.profitMarginPct >= 20 && riskLevel !== "high") {
    action = "strong_buy";
    confidence = 75;
    keyPoints.push("Strong profit potential with acceptable risk");
  } else if (valuation.profitMarginPct >= 15 && riskLevel !== "high") {
    action = "buy";
    confidence = 65;
    keyPoints.push("Good profit margin justifies investment");
  } else if (valuation.profitMarginPct >= 10) {
    action = "hold";
    confidence = 50;
    keyPoints.push("Marginal profit - consider negotiating price down");
  } else {
    action = "pass";
    confidence = 40;
    keyPoints.push("Insufficient profit margin for risk level");
  }
  
  if (priceChange12Mo > 5) {
    keyPoints.push(`Market appreciating ${priceChange12Mo}% annually`);
    confidence = Math.min(95, confidence + 5);
  } else if (priceChange12Mo < -5) {
    keyPoints.push(`Caution: Market declining ${Math.abs(priceChange12Mo)}% annually`);
    confidence = Math.max(20, confidence - 10);
    if (action === "strong_buy") action = "buy";
    else if (action === "buy") action = "hold";
  }
  
  if (positiveFactors > negativeFactors + 2) {
    keyPoints.push("Multiple positive factors support investment");
  } else if (negativeFactors > positiveFactors + 2) {
    keyPoints.push("Several risk factors require careful consideration");
    if (action === "strong_buy") action = "buy";
  }
  
  const actionDescriptions = {
    strong_buy: "Strong investment opportunity with favorable risk/reward profile",
    buy: "Good investment with reasonable profit potential",
    hold: "Consider only if price can be negotiated significantly lower",
    pass: "Does not meet investment criteria at current price"
  };
  
  return {
    action,
    confidence,
    summary: actionDescriptions[action],
    keyPoints
  };
}

export async function generateValuationReport(params: GenerateReportParams): Promise<ValuationReport | null> {
  const { listing } = params;
  
  const townSalesHistory = params.townSalesHistory || await fetchTownSalesHistory(listing.town);
  
  const valuation = calculateValuation({
    purchasePrice: listing.price,
    lotSqft: listing.lotSqft,
    existingSqft: listing.sqft,
    town: listing.town,
    townAvgPricePerSqft: listing.townAvgPricePerSqft
  });
  
  if (!valuation) {
    return null;
  }
  
  const monthlyAppreciation = calculateMonthlyAppreciation(townSalesHistory.monthlyData);
  const annualizedAppreciation = monthlyAppreciation * 12;
  const marketTrend = determineMarketTrend(townSalesHistory.summary.priceChange12Mo);
  
  const projectedSaleValue6Mo = Math.round(valuation.newBuildSaleValue * (1 + (monthlyAppreciation * 6) / 100));
  const projectedSaleValue12Mo = Math.round(valuation.newBuildSaleValue * (1 + annualizedAppreciation / 100));
  
  const riskFactors = calculateRiskFactors(listing, townSalesHistory, valuation);
  const { score: riskScore, level: riskLevel } = calculateRiskScore(riskFactors);
  
  const scenarios = generateScenarios(listing, valuation, monthlyAppreciation);
  
  const comparables = townSalesHistory.monthlyData
    .flatMap((m: SalesHistoryMonth) => m.properties || [])
    .sort((a: SoldPropertyDetail, b: SoldPropertyDetail) => b.price - a.price)
    .slice(0, 5)
    .map((comp: SoldPropertyDetail) => ({
      address: comp.address,
      price: comp.price,
      sqft: comp.sqft,
      pricePerSqft: comp.pricePerSqft,
      soldDate: comp.soldDate,
      url: comp.url,
      similarity: (comp.pricePerSqft && listing.pricePerSqft && 
        Math.abs(comp.pricePerSqft - listing.pricePerSqft) < 100) 
        ? "high" as const 
        : (comp.pricePerSqft && listing.pricePerSqft && 
           Math.abs(comp.pricePerSqft - listing.pricePerSqft) < 200) 
          ? "medium" as const 
          : "low" as const
    }));
  
  const recommendation = generateRecommendation(valuation, riskLevel, townSalesHistory.summary.priceChange12Mo, riskFactors);
  
  const now = new Date();
  const optimalStart = new Date(now);
  optimalStart.setMonth(optimalStart.getMonth() + 3);
  const optimalEnd = new Date(now);
  optimalEnd.setMonth(optimalEnd.getMonth() + 6);
  
  let inventoryLevel: "low" | "moderate" | "high" = "moderate";
  if (townSalesHistory.summary.totalSales >= 30) inventoryLevel = "high";
  else if (townSalesHistory.summary.totalSales <= 10) inventoryLevel = "low";
  
  return {
    listingId: listing.id,
    address: listing.address,
    town: listing.town,
    generatedAt: new Date().toISOString(),
    
    currentProperty: {
      price: listing.price,
      sqft: listing.sqft,
      lotSqft: listing.lotSqft,
      yearBuilt: listing.yearBuilt,
      pricePerSqft: listing.pricePerSqft,
      daysOnMarket: listing.daysOnMarket
    },
    
    investmentAnalysis: {
      targetBuildSqft: valuation.targetBuildSqft,
      newBuildSaleValue: valuation.newBuildSaleValue,
      constructionBudget: valuation.constructionBudget,
      softCosts: valuation.softCosts,
      totalProjectCost: valuation.totalProjectCost,
      profitPotential: valuation.profitPotential,
      profitMarginPct: valuation.profitMarginPct,
      breakdown: valuation.breakdown
    },
    
    predictiveAnalytics: {
      projectedSaleValue6Mo,
      projectedSaleValue12Mo,
      marketTrendDirection: marketTrend,
      monthlyAppreciationRate: Math.round(monthlyAppreciation * 100) / 100,
      annualizedAppreciationRate: Math.round(annualizedAppreciation * 100) / 100,
      
      riskScore,
      riskLevel,
      riskFactors,
      
      recommendedHoldPeriod: riskLevel === "low" ? 12 : riskLevel === "medium" ? 15 : 18,
      optimalSaleWindow: {
        start: optimalStart.toISOString().split('T')[0],
        end: optimalEnd.toISOString().split('T')[0]
      },
      
      scenarios
    },
    
    marketContext: {
      townAvgPrice: townSalesHistory.summary.avgPrice,
      townAvgPricePerSqft: townSalesHistory.summary.avgPricePerSqft,
      priceChange12Mo: townSalesHistory.summary.priceChange12Mo,
      totalSalesLast12Mo: townSalesHistory.summary.totalSales,
      inventoryLevel,
      competitionLevel: inventoryLevel
    },
    
    comparables,
    
    recommendation
  };
}
