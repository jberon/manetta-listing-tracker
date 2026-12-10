import OpenAI from "openai";
import { storage } from "./storage";
import { type BigProject, type InsertBigProject, NJ_TOWNS, type NJTown } from "@workspace/db";

const openai = new OpenAI({
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
});

const NJ_PERMITS_API_URL = "https://data.nj.gov/resource/w9se-dmra.json";

const TOWN_TO_MUNICIPALITY: Record<string, string[]> = {
  "Short Hills": ["MILLBURN"],
  "Millburn": ["MILLBURN"],
  "Bernardsville": ["BERNARDSVILLE"],
  "Florham Park": ["FLORHAM PARK"],
  "Chatham": ["CHATHAM BORO", "CHATHAM TWP"],
  "Morristown": ["MORRISTOWN"],
  "Lake Hopatcong": ["HOPATCONG", "JEFFERSON", "MOUNT ARLINGTON"],
  "Montville": ["MONTVILLE"],
  "Madison": ["MADISON"],
  "Basking Ridge": ["BERNARDS"],
  "Mountain Lakes": ["MOUNTAIN LAKES"],
  "Kinnelon": ["KINNELON"],
  "Harding": ["HARDING"],
  "Spring Lake": ["SPRING LAKE BORO"],
};

interface NJPermitData {
  muniname?: string;
  permitdate?: string;
  permittypedesc?: string;
  usegroupdesc?: string;
  constcost?: string;
  squarefeet?: string;
  salegained?: string;
  rentgained?: string;
  censusdesc?: string;
  permitno?: string;
  pk?: string;
  block?: string;
  lot?: string;
  county?: string;
  totalfee?: string;
  permitstatusdesc?: string;
  certdate?: string;
  permittype?: string;
  buildfee?: string;
  plumbfee?: string;
  electfee?: string;
  firefee?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNJPermitData(value: unknown): value is NJPermitData {
  return isRecord(value);
}

async function fetchNJPermitData(town: string): Promise<NJPermitData[]> {
  try {
    const municipalities = TOWN_TO_MUNICIPALITY[town] || [];
    if (municipalities.length === 0) return [];
    
    const oneYearAgo = new Date();
    oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
    const dateStr = oneYearAgo.toISOString().split('T')[0];
    
    const whereClause = municipalities.map(m => `muniname='${m}'`).join(' OR ');
    const params = new URLSearchParams({
      "$limit": "100",
      "$where": `(${whereClause}) AND permitdate >= '${dateStr}'`,
      "$order": "permitdate DESC"
    });
    
    const response = await fetch(`${NJ_PERMITS_API_URL}?${params.toString()}`);
    if (!response.ok) {
      console.error(`NJ API responded with status ${response.status}`);
      return [];
    }
    
    const data: unknown = await response.json();
    return Array.isArray(data) ? data.filter(isNJPermitData) : [];
  } catch (error) {
    console.error(`Error fetching NJ permit data for ${town}:`, error);
    return [];
  }
}

function categorizePermit(permit: NJPermitData): { category: string; status: string } {
  const useGroup = (permit.usegroupdesc || "").toLowerCase();
  const permitType = (permit.permittypedesc || "").toLowerCase();
  const estimatedCost = parseInt(permit.constcost || "0") || 0;
  
  let category = "residential";
  if (useGroup.includes("business") || useGroup.includes("mercantile")) {
    category = "commercial";
  } else if (useGroup.includes("assembly")) {
    category = "public";
  } else if (useGroup.includes("storage") || useGroup.includes("factory") || useGroup.includes("industrial")) {
    category = "industrial";
  }
  
  let status = "approved";
  if (permitType.includes("new") || permitType.includes("construction")) {
    status = "under_construction";
  }
  
  return { category, status };
}

function formatPermitAsProject(permit: NJPermitData, town: string): InsertBigProject {
  const { category, status } = categorizePermit(permit);
  const estimatedCost = parseInt(permit.constcost || "0") || undefined;
  const sqft = parseInt(permit.squarefeet || "0") || undefined;
  const units = parseInt(permit.salegained || "0") || parseInt(permit.rentgained || "0") || undefined;
  const totalFees = parseInt(permit.totalfee || "0") || undefined;
  
  let title = "Development Project";
  const permitType = permit.permittypedesc || "Construction";
  
  if (units && units > 1) {
    title = `${units}-Unit ${category.charAt(0).toUpperCase() + category.slice(1)} Development`;
  } else if (estimatedCost && estimatedCost >= 1000000) {
    title = `Major ${category.charAt(0).toUpperCase() + category.slice(1)} Project - ${permitType}`;
  } else if (estimatedCost && estimatedCost >= 500000) {
    title = `${category.charAt(0).toUpperCase() + category.slice(1)} ${permitType} Project`;
  } else {
    title = `${permitType} - ${permit.usegroupdesc || "General"}`;
  }
  
  const permitNumber = permit.permitno || permit.pk || undefined;
  
  const blockLot = permit.block && permit.lot ? `Block ${permit.block}, Lot ${permit.lot}` : "";
  const costInfo = estimatedCost ? `Est. value: $${estimatedCost.toLocaleString()}` : "";
  const sqftInfo = sqft ? `${sqft.toLocaleString()} sqft` : "";
  const descParts = [permitType, permit.usegroupdesc || "General use", costInfo, sqftInfo, blockLot].filter(Boolean);
  
  return {
    town,
    title,
    description: descParts.join(" - "),
    category,
    status,
    estimatedValue: estimatedCost,
    units: units && units > 0 ? units : undefined,
    sqft,
    permitNumber,
    sourcePublishedAt: permit.permitdate ? new Date(permit.permitdate) : undefined,
    county: permit.county || undefined,
    block: permit.block || undefined,
    lot: permit.lot || undefined,
    permitType: permit.permittypedesc || undefined,
    useGroup: permit.usegroupdesc || undefined,
    totalFees,
    permitStatus: permit.permitstatusdesc || undefined,
    certDate: permit.certdate ? new Date(permit.certdate) : undefined,
    municipality: permit.muniname || undefined,
  };
}

export async function syncBigProjectsForTown(town: string): Promise<BigProject[]> {
  console.log(`Syncing projects for ${town}...`);
  const permits = await fetchNJPermitData(town);
  console.log(`Fetched ${permits.length} permits for ${town}`);
  
  const significantPermits = permits.filter(p => {
    const cost = parseInt(p.constcost || "0") || 0;
    const units = parseInt(p.salegained || "0") || parseInt(p.rentgained || "0") || 0;
    return cost >= 25000 || units >= 1;
  });
  
  console.log(`Found ${significantPermits.length} significant permits`);
  
  const existingProjects = await storage.getBigProjects(town);
  const existingTitles = new Set(existingProjects.map(p => p.title));
  
  const newProjects: BigProject[] = [];
  for (const permit of significantPermits.slice(0, 15)) {
    const projectData = formatPermitAsProject(permit, town);
    if (!existingTitles.has(projectData.title)) {
      const project = await storage.createBigProject(projectData);
      newProjects.push(project);
      existingTitles.add(projectData.title);
    }
  }
  
  console.log(`Created ${newProjects.length} new projects`);
  return [...existingProjects, ...newProjects];
}

export async function generateTownInvestmentAnalysis(town: string): Promise<{
  analysis: string;
  investmentRating: string;
  keyFactors: string[];
}> {
  const cached = await storage.getTownAnalysis(town);
  if (cached) {
    const cacheAge = Date.now() - cached.generatedAt.getTime();
    const ONE_DAY = 24 * 60 * 60 * 1000;
    if (cacheAge < ONE_DAY) {
      return {
        analysis: cached.analysis,
        investmentRating: cached.investmentRating,
        keyFactors: JSON.parse(cached.keyFactors),
      };
    }
  }
  
  const projects = await storage.getBigProjects(town);
  const listings = await storage.getListings({ towns: [town as NJTown] });
  
  const projectsSummary = projects.slice(0, 10).map(p => 
    `- ${p.title}: ${p.category}, ${p.status}, est. value: $${p.estimatedValue?.toLocaleString() || "N/A"}`
  ).join("\n");
  
  const avgPrice = listings.length > 0 
    ? Math.round(listings.reduce((sum, l) => sum + l.price, 0) / listings.length)
    : 0;
  const avgProfit = listings.filter(l => l.profitPotential).length > 0
    ? Math.round(listings.filter(l => l.profitPotential).reduce((sum, l) => sum + (l.profitPotential || 0), 0) / listings.filter(l => l.profitPotential).length)
    : 0;
  
  const prompt = `You are a real estate investment analyst. Analyze ${town}, NJ as a potential investment location for teardown/new construction projects.

CURRENT DEVELOPMENT ACTIVITY:
${projectsSummary || "No major development projects on record in the past year."}

MARKET DATA:
- Active listings: ${listings.length}
- Average listing price: $${avgPrice.toLocaleString()}
- Average profit potential: $${avgProfit.toLocaleString()}

Provide a concise investment analysis with:
1. A 2-3 sentence summary of investment potential
2. An investment rating: "Strong Buy", "Buy", "Hold", or "Avoid"
3. 3-5 key factors affecting investment potential (as bullet points)

Format your response as JSON:
{
  "analysis": "Your 2-3 sentence summary here",
  "investmentRating": "Strong Buy|Buy|Hold|Avoid",
  "keyFactors": ["factor 1", "factor 2", "factor 3"]
}`;

  try {
    const response = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: prompt }],
      response_format: { type: "json_object" },
      max_completion_tokens: 500,
    });
    
    const content = response.choices[0]?.message?.content || "{}";
    const result = JSON.parse(content);
    
    const analysisData = {
      analysis: result.analysis || `${town} shows moderate investment potential based on current market conditions.`,
      investmentRating: result.investmentRating || "Hold",
      keyFactors: result.keyFactors || ["Market data limited", "Further research recommended"],
    };
    
    await storage.saveTownAnalysis(
      town, 
      analysisData.analysis, 
      analysisData.investmentRating, 
      analysisData.keyFactors
    );
    
    return analysisData;
  } catch (error) {
    console.error(`Error generating analysis for ${town}:`, error);
    return {
      analysis: `Unable to generate AI analysis for ${town} at this time. Please check development projects manually.`,
      investmentRating: "Hold",
      keyFactors: ["Analysis temporarily unavailable"],
    };
  }
}

let isGeneratingRatings = false;

export async function getAllTownsWithProjects(): Promise<{ town: string; projectCount: number; totalValue: number; investmentRating: string | null }[]> {
  const results: { town: string; projectCount: number; totalValue: number; investmentRating: string | null }[] = [];
  let missingRatings = false;
  
  for (const town of NJ_TOWNS) {
    const [projects, cachedAnalysis] = await Promise.all([
      storage.getBigProjects(town),
      storage.getTownAnalysis(town),
    ]);
    const totalValue = projects.reduce((sum, p) => sum + (p.estimatedValue || 0), 0);
    
    if (!cachedAnalysis && projects.length > 0) {
      missingRatings = true;
    }
    
    results.push({
      town,
      projectCount: projects.length,
      totalValue,
      investmentRating: cachedAnalysis?.investmentRating || null,
    });
  }
  
  // Auto-generate ratings for towns with projects but no rating
  if (missingRatings && !isGeneratingRatings) {
    isGeneratingRatings = true;
    generateAllTownRatings().finally(() => {
      isGeneratingRatings = false;
    });
  }
  
  return results.sort((a, b) => b.totalValue - a.totalValue);
}

export async function generateAllTownRatings(): Promise<void> {
  console.log("Generating investment ratings for all towns...");
  for (const town of NJ_TOWNS) {
    const cached = await storage.getTownAnalysis(town);
    if (!cached) {
      console.log(`Generating rating for ${town}...`);
      try {
        await generateTownInvestmentAnalysis(town);
        await new Promise(resolve => setTimeout(resolve, 500));
      } catch (error) {
        console.error(`Failed to generate rating for ${town}:`, error);
      }
    }
  }
  console.log("Finished generating town ratings");
}
