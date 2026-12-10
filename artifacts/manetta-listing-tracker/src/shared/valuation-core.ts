export interface ValuationParams {
  purchasePrice: number;
  lotSqft?: number;
  existingSqft?: number;
  town?: string;
  townAvgPricePerSqft?: number;
  targetBuildSqftOverride?: number;
  constructionCostPerSqftOverride?: number;
  teardownCostOverride?: number;
  contingencyRateOverride?: number;
  softCostRateOverride?: number;
  newBuildPricePerSqftOverride?: number;
}

export interface ValuationResult {
  targetBuildSqft: number;
  newBuildSaleValue: number;
  constructionBudget: number;
  softCosts: number;
  totalProjectCost: number;
  profitPotential: number;
  profitMarginPct: number;
  breakdown: {
    constructionCostPerSqft: number;
    baseBuildCost: number;
    contingency: number;
    teardownCost: number;
    newBuildPricePerSqft: number;
    softCostRate: number;
    contingencyRate: number;
  };
}

export const VALUATION_DEFAULTS = {
  teardownCost: 45000,
  contingencyRate: 0.08,
  softCostRate: 0.15,
  newBuildPremium: 1.18,
  maxPpsfCap: 700,
  farRatio: 0.23,
  minBuildSqft: 3000,
  maxBuildSqft: 5200,
  fallbackMultiplier: 1.35,
  fallbackMinSqft: 3200,
  defaultNewBuildPpsf: 450,
};

export const CONSTRUCTION_COST_TIERS = [
  { maxSqft: 3200, costPerSqft: 225 },
  { maxSqft: 3800, costPerSqft: 235 },
  { maxSqft: 4500, costPerSqft: 245 },
  { maxSqft: Infinity, costPerSqft: 255 },
];

export const TOWN_NEW_BUILD_PPSF: Record<string, number> = {
  "Short Hills": 650, Millburn: 625, Chatham: 575, Bernardsville: 550,
  Madison: 525, "Mountain Lakes": 550, Harding: 600, "Basking Ridge": 500,
  "Florham Park": 500, "Spring Lake": 575, Morristown: 475, Montville: 450,
  Kinnelon: 475, "Lake Hopatcong": 400,
};

export function getConstructionCostPerSqft(sqft: number): number {
  return CONSTRUCTION_COST_TIERS.find((tier) => sqft <= tier.maxSqft)?.costPerSqft
    ?? CONSTRUCTION_COST_TIERS[CONSTRUCTION_COST_TIERS.length - 1].costPerSqft;
}

export function calculateTargetBuildSqft(lotSqft?: number, existingSqft?: number, override?: number): number {
  if (override && override > 0) return Math.round(override);
  const d = VALUATION_DEFAULTS;
  if (lotSqft && lotSqft > 0) return Math.round(Math.max(d.minBuildSqft, Math.min(d.maxBuildSqft, lotSqft * d.farRatio)));
  if (existingSqft && existingSqft > 0) return Math.round(Math.min(d.maxBuildSqft, Math.max(existingSqft * d.fallbackMultiplier, d.fallbackMinSqft)));
  return d.minBuildSqft;
}

export function getNewBuildPricePerSqft(town?: string, townAvgPricePerSqft?: number, override?: number): number {
  if (override && override > 0) return override;
  if (town && TOWN_NEW_BUILD_PPSF[town]) return TOWN_NEW_BUILD_PPSF[town];
  if (townAvgPricePerSqft && townAvgPricePerSqft > 0) {
    return Math.min(townAvgPricePerSqft * VALUATION_DEFAULTS.newBuildPremium, VALUATION_DEFAULTS.maxPpsfCap);
  }
  return VALUATION_DEFAULTS.defaultNewBuildPpsf;
}

export function calculateValuation(params: ValuationParams): ValuationResult | null {
  if (!params.purchasePrice || params.purchasePrice <= 0) return null;
  const targetBuildSqft = calculateTargetBuildSqft(params.lotSqft, params.existingSqft, params.targetBuildSqftOverride);
  const newBuildPricePerSqft = getNewBuildPricePerSqft(params.town, params.townAvgPricePerSqft, params.newBuildPricePerSqftOverride);
  const constructionCostPerSqft = params.constructionCostPerSqftOverride ?? getConstructionCostPerSqft(targetBuildSqft);
  const teardownCost = params.teardownCostOverride ?? VALUATION_DEFAULTS.teardownCost;
  const contingencyRate = params.contingencyRateOverride ?? VALUATION_DEFAULTS.contingencyRate;
  const softCostRate = params.softCostRateOverride ?? VALUATION_DEFAULTS.softCostRate;
  const newBuildSaleValue = Math.round(targetBuildSqft * newBuildPricePerSqft);
  const baseBuildCost = targetBuildSqft * constructionCostPerSqft;
  const contingency = Math.round(baseBuildCost * contingencyRate);
  const constructionBudget = Math.round(baseBuildCost + contingency + teardownCost);
  const softCosts = Math.round(constructionBudget * softCostRate);
  const totalProjectCost = Math.round(params.purchasePrice + constructionBudget + softCosts);
  const profitPotential = Math.round(newBuildSaleValue - totalProjectCost);
  const profitMarginPct = totalProjectCost > 0 ? Math.round((profitPotential / totalProjectCost) * 100) : 0;
  return {
    targetBuildSqft, newBuildSaleValue, constructionBudget, softCosts,
    totalProjectCost, profitPotential, profitMarginPct,
    breakdown: {
      constructionCostPerSqft, baseBuildCost: Math.round(baseBuildCost),
      contingency, teardownCost, newBuildPricePerSqft, softCostRate, contingencyRate,
    },
  };
}

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

export function formatPercent(value: number): string {
  return `${value}%`;
}