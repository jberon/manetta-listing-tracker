# Manetta Listing Tracker

Manetta checks for-sale homes across 14 New Jersey towns every day, scores each one for teardown and value-add potential, and gives investors a short ranked list with a plain-English reason for every match. It also includes a commercial buyer-search screener that grades candidate sites against hard criteria.

## Run & Operate

- `pnpm install` — install every package (pnpm only; the preinstall check rejects npm and yarn)
- `pnpm --filter @workspace/api-server run dev` — build and start the API server
- `pnpm --filter @workspace/manetta-listing-tracker run dev` — run the web app
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/scripts exec tsx --test ../artifacts/api-server/src/*.test.ts` — run the 105 API tests
- `pnpm --filter @workspace/scripts exec tsx --test ../artifacts/manetta-listing-tracker/src/lib/*.test.ts` — run the 18 web app tests
- `pnpm run typecheck` — typecheck every package
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- Production builds are per app: `pnpm --filter @workspace/api-server run build` and `pnpm --filter @workspace/manetta-listing-tracker run build`. The root `build` script is a placeholder.
- Required env: `DATABASE_URL` (Postgres connection string), plus `PORT` for every service. The web app also needs `BASE_PATH`.
- `TEAM_PASSWORD` — the shared password for the team. Every API route except `/api/healthz` and `/api/auth/*` needs the signed cookie that signing in with it sets (`artifacts/api-server/src/teamAuth.ts`). Without it, sign-in is refused and the API stays closed. Changing it signs everyone out.
- Provider keys: `RAPIDAPI_KEY`, `RENTCAST_API_KEY`, `PARSE_API_KEY`, and `AI_INTEGRATIONS_OPENAI_API_KEY` with `AI_INTEGRATIONS_OPENAI_BASE_URL`. `BUYER_RESEARCH_LEADS_ENABLED` is optional.
- On Replit the artifact manifests set the ports: API 8080, web app 22256, product vision deck 23872, mockup sandbox 8081.

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5, bundled with esbuild, pino logging
- Web app: React 19, Vite 7, Tailwind CSS, Radix UI, TanStack Query, wouter, Leaflet maps
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from the OpenAPI spec)
- AI: OpenAI
- Tests: Node's built-in test runner, run through `tsx`

## Where things live

- `lib/db/src/schema/schema.ts` — source of truth for the database. It holds every table plus the constants the product runs on: the 14 towns, the teardown keyword lists, removal reasons, and the buyer-search statuses and groups. The web app re-exports it from `src/shared/schema.ts`.
- `artifacts/api-server/src/routes/routes.ts` — the API routes: listings, towns, alerts, notes, training, AI, and buyer searches.
- `artifacts/api-server/src/storage.ts` — data-access layer.
- `artifacts/api-server/src/scheduler.ts`, `dailySchedule.ts`, `refreshLock.ts` — the daily sweep, its timing, and the lock that stops overlapping runs.
- `artifacts/api-server/src/redfinApi.ts`, `zillowApi.ts`, `realtorApi.ts`, `rentcastApi.ts` — residential listing providers and investment scoring.
- `artifacts/api-server/src/valuation.ts`, `valuationReport.ts`, `shared/valuation-core.ts` — the profit model and the per-town new-build values.
- `artifacts/api-server/src/buyerSearchService.ts`, `buyerRequirements.ts` — the commercial buyer search and its pass / fail / unknown evaluator.
- `artifacts/api-server/src/commercial*.ts`, `officialZoning.ts`, `geospatial.ts`, `providerRefreshPolicy.ts` — commercial listing sources, official zoning lookups, geocoding and driving routes, and the rules that protect API quota.
- `artifacts/api-server/src/propertyAiChat.ts`, `bigProjectsService.ts` — the AI assistant, market insights and town investment analysis.
- `artifacts/manetta-listing-tracker/src/pages` — dashboard, property, town, insights and buyer-search screens. `src/index.css` holds the theme.
- `lib/api-spec/openapi.yaml` — the OpenAPI spec. Generated code lands in `lib/api-zod/src/generated` and `lib/api-client-react/src/generated`.
- `artifacts/manetta-product-vision` — the 15-slide product vision deck.
- `docs/` — research notes for commercial site candidates. `docs/images` holds the README walkthrough.

## Architecture decisions

- **One schema file feeds both sides.** The server and the web app read the same tables, types and constants from `lib/db`, so a town or a keyword changes in one place.
- **The daily sweep runs at 5:30 AM New York time.** The time is worked out from the New York wall clock, so it holds across daylight saving changes. Five seconds after the server starts, it checks whether listings have been refreshed since the last 5:30 AM mark and catches up if they have not.
- **Residential and buyer-search work fail independently.** They run side by side, so a failure in one does not stop the other. Buyer-search catch-up also runs every five minutes.
- **Buyer-search evaluation has three outcomes: pass, fail and unknown.** Missing evidence is `unknown`, never a pass. Each candidate lands in a strict, near or verification group.
- **Provider results are reused.** A successful provider result is reused for 18 hours when the new search covers the same ground. After a quota, sign-in or rate-limit failure, the provider goes on cooldown until its next allowed attempt.
- **The app's API is written by hand.** `routes/routes.ts` defines the routes, and the web app calls them through `src/lib/queryClient.ts`. The OpenAPI spec and the generated clients cover only the health check today.

## Product

- **Residential teardown tracker.** A daily sweep of 14 towns, Prime / Strong / Standard ranking, a filter that drops renovated and move-in-ready homes, a profit estimate on every card, and a property page with an editable teardown calculator, sold comparables, price history and shared notes.
- **Town insights.** Market statistics, sales history and investment analysis by town.
- **Learning loop.** Removing a property records a reason. Those reasons, plus training examples, show the matcher what a bad match looks like.
- **AI assistant, alerts and CSV export.**
- **Commercial buyer search.** Criteria-driven searches measured in road miles, listings from several sources, evidence-based grading, official zoning lookups, a due-diligence checklist, and change tracking between runs.

## User preferences

These product rules apply to every change. They are the design principles in `README.md`:

- Every match states its reason and cites the field that triggered it.
- Unknown is not a pass. A missing price never counts as affordable, and a missing zoning record never counts as permitted.
- Evidence keeps its authority. Marketing copy and planning-board agendas are not final legal determinations.
- A prohibition in the listing text overrides a matching keyword elsewhere.
- Protect API quota. Reuse provider results, and stop calling a provider that reports a quota or sign-in failure.

## Gotchas

- Every service stops at startup without `PORT`. The web app and the mockup sandbox also need `BASE_PATH`.
- `pnpm --filter @workspace/db run push` changes the database directly, so use it in development only. On Replit, `scripts/post-merge.sh` runs it after every merge.
- Three API test files (`buyerRequirements`, `buyerSearchService` and `officialZoning`) will not load without `DATABASE_URL`. Eleven of the buyer-search service tests also need a real database with the schema pushed. The other test files run without one.
- The valuation model exists twice. `shared/valuation-core.ts` and `shared/valuation.ts` are identical in the API server and the web app, so change both copies together.
- The refresh lock lives in memory. It guards one server process, not several.
- Do not change the `title` in `lib/api-spec/openapi.yaml`. The generated import paths depend on it.
- `pnpm-workspace.yaml` pins `yaml` to one version with an override. That keeps a single copy of Vite installed. Without the pin, the mockup sandbox's type check fails on mismatched plugin types.

## Pointers

- `README.md` — product overview, screenshots, architecture diagram and setup
- `artifacts/manetta-product-vision` — the product vision deck
- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
