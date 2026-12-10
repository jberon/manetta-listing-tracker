import OpenAI from "openai";
import { storage } from "./storage";
import { NJ_TOWNS } from "@workspace/db";

const openai = new OpenAI({
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
});

export async function getPropertyContext(): Promise<string> {
  const listings = await storage.getListings({});
  const counts = await storage.getListingsCount();
  
  const townSummary: Record<string, { count: number; avgPrice: number; avgProfit: number; properties: string[] }> = {};
  
  for (const listing of listings) {
    if (!townSummary[listing.town]) {
      townSummary[listing.town] = { count: 0, avgPrice: 0, avgProfit: 0, properties: [] };
    }
    townSummary[listing.town].count++;
    townSummary[listing.town].avgPrice += listing.price;
    if (listing.profitPotential) {
      townSummary[listing.town].avgProfit += listing.profitPotential;
    }
    townSummary[listing.town].properties.push(
      `- ${listing.address}: $${listing.price.toLocaleString()}, ${listing.sqft || 'N/A'} sqft, ${listing.signalStrength} signal` +
      (listing.profitPotential ? `, Profit potential: $${listing.profitPotential.toLocaleString()}` : '') +
      (listing.daysOnMarket ? `, ${listing.daysOnMarket} days on market` : '')
    );
  }
  
  for (const town of Object.keys(townSummary)) {
    if (townSummary[town].count > 0) {
      townSummary[town].avgPrice = Math.round(townSummary[town].avgPrice / townSummary[town].count);
      townSummary[town].avgProfit = Math.round(townSummary[town].avgProfit / townSummary[town].count);
    }
  }
  
  const highSignalListings = listings.filter(l => l.signalStrength === 'high');
  const positiveROI = listings.filter(l => l.profitPotential && l.profitPotential > 0);
  const bestDeals = listings
    .filter(l => l.profitMarginPct)
    .sort((a, b) => (b.profitMarginPct || 0) - (a.profitMarginPct || 0))
    .slice(0, 5);
  
  let context = `# NJ Teardown Finder - Property Database Context

## Overview
You are an AI assistant for NJ Teardown Finder, a real estate investment tool focused on finding teardown and investment properties in premium New Jersey towns.

## Current Database Stats
- Total listings: ${counts.total}
- New listings: ${counts.newCount}
- Updated listings: ${counts.updatedCount}
- High signal properties: ${highSignalListings.length}
- Positive ROI opportunities: ${positiveROI.length}

## Target Towns
${NJ_TOWNS.join(", ")}

## Town Summary
`;

  for (const [town, data] of Object.entries(townSummary)) {
    context += `\n### ${town}
- Properties: ${data.count}
- Average Price: $${data.avgPrice.toLocaleString()}
- Average Profit Potential: $${data.avgProfit.toLocaleString()}
Listings:
${data.properties.join('\n')}
`;
  }

  if (bestDeals.length > 0) {
    context += `\n## Top 5 Best ROI Opportunities
`;
    for (const deal of bestDeals) {
      context += `- ${deal.address} (${deal.town}): ${deal.profitMarginPct}% ROI, $${deal.profitPotential?.toLocaleString()} profit potential, asking $${deal.price.toLocaleString()}\n`;
    }
  }

  context += `\n## How Profit is Calculated
- Purchase Price: The asking price
- Construction Budget: $265-$305/sqft based on target home size, plus $65k demolition
- Soft Costs: 18% of (Purchase + Construction) for permits, financing, marketing, seller concessions
- 10% contingency included
- New Build Sale Value: Based on town-specific price per sqft for new construction
- Profit = New Build Value - Total Project Cost

## Your Role
Help the user analyze properties, compare opportunities, find the best investments, and answer questions about the NJ real estate market for teardown/investment properties.
`;

  return context;
}

export async function streamPropertyChat(
  messages: { role: string; content: string }[],
  onChunk: (content: string) => void,
  onDone: () => void
): Promise<string> {
  const context = await getPropertyContext();
  
  const systemMessage = {
    role: "system" as const,
    content: context,
  };
  
  const chatMessages = [
    systemMessage,
    ...messages.map(m => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    })),
  ];

  const stream = await openai.chat.completions.create({
    model: "gpt-5",
    messages: chatMessages,
    stream: true,
    max_completion_tokens: 4096,
  });

  let fullResponse = "";

  for await (const chunk of stream) {
    const content = chunk.choices[0]?.delta?.content || "";
    if (content) {
      fullResponse += content;
      onChunk(content);
    }
  }

  onDone();
  return fullResponse;
}

// Cache for market insights
let cachedMarketInsights: { insights: string; generatedAt: Date } | null = null;
const INSIGHTS_CACHE_DURATION = 60 * 60 * 1000; // 1 hour

export async function generateMarketInsights(): Promise<{ insights: string; generatedAt: string }> {
  // Return cached insights if still valid
  if (cachedMarketInsights && (Date.now() - cachedMarketInsights.generatedAt.getTime()) < INSIGHTS_CACHE_DURATION) {
    return {
      insights: cachedMarketInsights.insights,
      generatedAt: cachedMarketInsights.generatedAt.toISOString(),
    };
  }

  try {
    const context = await getPropertyContext();
    
    const response = await openai.chat.completions.create({
      model: "gpt-4o",
      messages: [
        {
          role: "system",
          content: context,
        },
        {
          role: "user",
          content: `As an expert real estate investment advisor, provide a brief but valuable market analysis for a professional builder/investor looking at teardown opportunities in NJ. 

Include:
1. **Today's Top Opportunity** - The single best deal right now with specific address, price, and why
2. **Market Pulse** - One key trend or insight about the current market (inventory levels, pricing momentum, etc.)
3. **Action Item** - One specific, actionable recommendation they should consider this week

Keep it concise (3-4 sentences per section). Be specific with numbers and addresses. Write in a direct, professional tone. Format with the bold headers as shown.`,
        },
      ],
      max_tokens: 500,
    });

    const insights = response.choices[0]?.message?.content || "Unable to generate insights at this time.";
    
    cachedMarketInsights = {
      insights,
      generatedAt: new Date(),
    };

    return {
      insights,
      generatedAt: cachedMarketInsights.generatedAt.toISOString(),
    };
  } catch (error) {
    console.error("Error generating market insights:", error);
    return {
      insights: "Unable to generate insights at this time. Please try again later.",
      generatedAt: new Date().toISOString(),
    };
  }
}
