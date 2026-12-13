<div align="center">

# Manetta Listing Tracker

### Teardown intelligence, not another listing portal.

Manetta checks for-sale inventory across 14 premium New Jersey towns every day. It scores each listing for teardown and value-add potential, drops homes that look move-in ready, and returns a short ranked list. Every property on that list has a plain-English reason and an editable profit estimate.

It also includes a **commercial buyer-search screener** for site acquisition. This screener grades every candidate against hard criteria. It never fabricates a grade when evidence is missing.

![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-Vite-61DAFB?logo=react&logoColor=black)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Drizzle_ORM-4169E1?logo=postgresql&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-workspaces-F69220?logo=pnpm&logoColor=white)

<img src="docs/images/walkthrough.gif" alt="Walkthrough of Manetta, screen by screen: the ranked dashboard, match reasons with profit estimates, the town filter, the map, a property page with its calculator, town insights, and the AI assistant" width="800" />
<br/>
<sub>A 23-second walkthrough of the live app, captured screen by screen.</sub>

</div>

---

## Why this exists

Real estate portals are built to sell move-in-ready homes to families. Teardown investors look for something else: land value, old structures, and good rebuild economics. The best clues, such as *"as-is"*, *"value is in the land"*, and *"cash buyers only"*, are buried in listing descriptions. Finding them meant reading every listing in every town, every day.

Manetta does that reading for you.

| Before | With Manetta |
| --- | --- |
| Hours of scrolling Zillow and Redfin across 14 towns | One ranked shortlist, refreshed every morning |
| Scores with no explanation | Every match states **why** it surfaced |
| Notes scattered across text threads | Shared, named notes on every property |
| Rough math on a napkin | An editable pro-forma on every listing |

## What it does

### Residential teardown tracker

- **Daily sweep.** It pulls live for-sale inventory for Short Hills, Millburn, Chatham, Madison, Florham Park, Morristown, Bernardsville, Basking Ridge, Harding, Mountain Lakes, Montville, Kinnelon, Lake Hopatcong, and Spring Lake.
- **Signal scoring.** It ranks listings as *Prime*, *Strong*, or *Standard* using teardown language, structure age, lot size, and price compared with town economics.
- **Rejection filter.** It drops renovated and turnkey homes automatically, so the list stays short and credible.
- **Profit potential.** A per-town valuation model estimates new-build sale value. It subtracts purchase, construction, and soft costs, then shows the margin on every card.
- **Property workspace.** Each property page includes an editable teardown calculator, sold comparables within 0.5 mi from the past 6 months, price history, and shared partner notes.
- **Town insights.** It compares market statistics, sales history, and investment analysis across towns.
- **Learning loop.** When you remove a property, you record a reason, and those reasons show the matcher what a bad match looks like. You can also add training examples.
- **AI assistant.** An OpenAI-powered assistant answers questions about the tracked properties and market data.
- **Alerts and export.** It sends new-match alerts and exports results to CSV in one click.

<table>
  <tr>
    <td width="50%"><img src="artifacts/manetta-product-vision/public/screens/property.jpg" alt="Property workspace with investment analysis and shared notes" /></td>
    <td width="50%"><img src="artifacts/manetta-product-vision/public/screens/insights.jpg" alt="Town-level market insights" /></td>
  </tr>
  <tr>
    <td align="center"><sub>The property workspace: investment rating, pro-forma, comparables, and notes</sub></td>
    <td align="center"><sub>Town insights: market data for each town, side by side</sub></td>
  </tr>
</table>

### Commercial buyer search

This is a separate acquisition screener for commercial and industrial sites. It was built for an operating business looking for a new home.

- **Criteria-driven searches.** Each search has a budget, a radius measured in **actual road miles**, a sale-only filter, a building size, parking, and either new construction or conversion.
- **Multi-source inventory.** It pulls listings from Crexi, CBRE, LoopNet, Realtor.com, and RentCast. It also includes curated research leads, while keeping each listing's source and provider ID.
- **Evidence-based evaluation.** Every requirement resolves to `pass`, `fail`, or `unknown`. Each candidate lands in a *strict*, *near*, or *verification* group.
- **Official zoning enrichment.** It looks up zoning districts from the NJTPA Zoning Atlas.
- **Due-diligence checklist.** Each candidate has an editable checklist and evidence log.
- **Change tracking.** Repeat runs record what changed between results, and the app shows a driving route to each candidate.

## Design principles

These rules are enforced in code and covered by tests:

1. **Explainable, not magic.** Every match states its reason. Each explanation cites the specific field that triggered it.
2. **Unknown is not a pass.** A missing price never counts as affordable. A missing zoning record never counts as permitted.
3. **Evidence keeps its authority.** Marketing copy and planning-board agendas are not final legal determinations. A user observation is stored with `authoritative: false`.
4. **Prohibitions override keywords.** If listing text says industrial use is *not* permitted, a matching keyword elsewhere cannot override it.
5. **Protect API quota.** The app reuses provider results by geographic scope and stops searching more towns as soon as a provider reports a quota or authentication failure.

## How this was built

I'm an AI product leader, not a software engineer. I decided what the tracker should find, how every match has to explain itself and what it must never claim. AI coding agents wrote the code.

- **Rules before features.** The design principles above are the rules the agents had to build to. Each one is enforced in code and covered by tests.
- **The checks.** Eleven test files with about 120 cases cover the requirement evaluator, the buyer-search service, the provider refresh policy, scheduling, geospatial math, official zoning lookups and commercial listing parsing.
- **In real use.** The [live app](https://nj-deal-finder.replit.app) tracks for-sale listings across all 14 towns.
- **The product case.** [`artifacts/manetta-product-vision`](artifacts/manetta-product-vision) is a 15-slide product vision deck that covers the problem, the wedge, the risks and the roadmap.

## Architecture

```mermaid
flowchart LR
    subgraph Providers
        R[Redfin / Zillow / Realtor]
        C[Crexi · CBRE · LoopNet · RentCast]
        Z[NJTPA Zoning Atlas]
        AI[OpenAI]
    end

    subgraph API["API server · Express 5"]
        S[Scheduler<br/>daily sweep + catch-up]
        SC[Scoring & valuation]
        BS[Buyer search<br/>evaluation engine]
    end

    DB[(PostgreSQL<br/>Drizzle ORM)]
    WEB[Web app<br/>React + Vite]

    R --> S --> SC --> DB
    C --> BS
    Z --> BS
    BS --> DB
    AI <--> API
    DB <--> API <--> WEB
```

The daily residential sweep and the buyer-search refreshes run independently. A lock prevents overlapping runs, and the scheduler catches up on any missed daily window.

## Repository layout

This is a pnpm monorepo:

```
artifacts/
  api-server/              Express API, scheduler, provider clients, evaluation engine, tests
  manetta-listing-tracker/ React + Vite web app (dashboard, property, town, buyer search)
  manetta-product-vision/  Product vision slide deck (React)
  mockup-sandbox/          Component preview sandbox for UI design work
lib/
  db/                      Drizzle schema, shared types, and constants (towns, keywords, criteria)
  api-spec/                OpenAPI specification
  api-zod/                 Zod schemas generated from the spec
  api-client-react/        React Query hooks generated from the spec
docs/                      Research notes for commercial site candidates, and the README walkthrough
scripts/                   Workspace utilities
```

## Getting started

### Prerequisites

- Node.js 24
- pnpm 10
- PostgreSQL

### Install

```bash
pnpm install
```

### Configure

Set these environment variables. Never commit their values.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string *(required)* |
| `RAPIDAPI_KEY` | Listing data through RapidAPI (Zillow, Realtor.com, LoopNet) |
| `RENTCAST_API_KEY` | RentCast property data |
| `PARSE_API_KEY` | Commercial listing retrieval (Crexi, CBRE) |
| `AI_INTEGRATIONS_OPENAI_API_KEY` / `AI_INTEGRATIONS_OPENAI_BASE_URL` | AI assistant and market insights |
| `BUYER_RESEARCH_LEADS_ENABLED` | *(optional)* Include curated research leads in buyer search |

### Set up the database

```bash
pnpm --filter @workspace/db run push
```

### Run

```bash
pnpm --filter @workspace/api-server run dev            # API server
pnpm --filter @workspace/manetta-listing-tracker run dev   # web app
```

Each service reads `PORT`, and the web app also reads `BASE_PATH`, from its environment.

## Development

```bash
pnpm run typecheck                                    # typecheck every package
pnpm --filter @workspace/api-spec run codegen         # regenerate client hooks and Zod schemas
pnpm --filter @workspace/scripts exec tsx --test \
  ../artifacts/api-server/src/*.test.ts               # run the API test suite
```

The test suite uses Node's built-in test runner. It covers the requirement evaluator, buyer-search service, provider refresh policy, scheduling, geospatial math, official zoning lookups, and commercial provider parsing. Some tests need `DATABASE_URL`.

## Tech stack

| Layer | Choice |
| --- | --- |
| Frontend | React, Vite, Tailwind CSS, Radix UI, TanStack Query, Leaflet maps |
| Backend | Express 5, Node.js 24, esbuild |
| Data | PostgreSQL, Drizzle ORM, Zod (`zod/v4`) |
| Contracts | OpenAPI and Orval code generation |
| AI | OpenAI |

## Roadmap

- Add investor workflow first: deeper underwriting, permit and zoning context, and team collaboration.
- Add more towns and markets after the 14-town core is proven.
- Add more commercial data sources and finish the official zoning-verification workflow.

---

<div align="center">
<sub>Built for investors who would rather decide in ten minutes than scroll for two hours.</sub>
</div>
