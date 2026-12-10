import { useState } from "react";
import { Link } from "wouter";
import { ChevronDown, ChevronLeft, Edit, Play, Activity, Bell, Clock, Target, LayoutList, Map as MapIcon, Route, RefreshCw } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

import {
  useBuyerSearch,
  useRunBuyerSearch,
  useRefreshBuyerZoning,
  useUpdateBuyerSearch,
  useReadNotification,
  useSetBuyerSearchStatus,
  type BuyerSearchResultRow,
} from "@/hooks/use-buyer-searches";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useToast } from "@/hooks/use-toast";

import { CriteriaForm } from "@/components/buyer-search/criteria-form";
import { CandidateRow } from "@/components/buyer-search/candidate-row";

import { CandidateMap } from "@/components/buyer-search/candidate-map";
import { compareBuyerFit, evaluateBuyerFit } from "@/lib/buyer-fit-score";
import type { BuyerSearchCriteria } from "@shared/schema";

function formatCompactCurrency(value: number) {
  if (value >= 1_000_000) {
    const millions = new Intl.NumberFormat("en-US", {
      maximumFractionDigits: 2,
    }).format(value / 1_000_000);
    return `$${millions}M`;
  }
  if (value >= 1_000) {
    const thousands = new Intl.NumberFormat("en-US", {
      maximumFractionDigits: 0,
    }).format(value / 1_000);
    return `$${thousands}k`;
  }
  return `$${new Intl.NumberFormat("en-US").format(value)}`;
}

export default function BuyerSearchDetail({ params }: { params: { id: string } }) {
  const { id } = params;
  const { data, isLoading, isError, error, refetch } = useBuyerSearch(id);
  const runSearch = useRunBuyerSearch();
  const refreshZoning = useRefreshBuyerZoning();
  const updateSearch = useUpdateBuyerSearch();
  const readNotification = useReadNotification();
  const setStatus = useSetBuyerSearchStatus();
  const { toast } = useToast();

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [criteriaOpen, setCriteriaOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<string>();
  const [viewMode, setViewMode] = useState<"list"|"map">("list");

  if (isLoading || (!data && !isError)) {
    return (
      <div className="min-h-screen bg-background p-6 flex flex-col gap-4">
        <div className="h-12 bg-muted/20 animate-pulse rounded-md" />
        <div className="h-64 bg-muted/20 animate-pulse rounded-md mt-4" />
      </div>
    );
  }

  if (isError && !data?.search) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center space-y-4">
             <h2 className="text-xl font-semibold text-destructive">
               {error?.message?.startsWith("404")
                  ? "Workspace Not Found"
                  : "Workspace could not be loaded"}
           </h2>
           <p className="text-muted-foreground">
              {error?.message?.startsWith("404")
                  ? "This buyer search may have been deleted."
                  : "Check your connection and try again."}
           </p>
           <div className="flex justify-center gap-2">
             <Button onClick={() => refetch()} variant="outline">Retry</Button>
             <Link href="/buyer-searches"><Button>Return to Workspaces</Button></Link>
           </div>
        </div>
      </div>
    );
  }

  const { search, latestRun, results, resultsAreStale, providerStatus, notifications } = data!;

  const handleRun = () => {
    runSearch.mutate(id, {
      onSuccess: () => toast({ title: "Buyer search completed" }),
      onError: (mutationError) => toast({
        title: "Buyer search could not run",
        description: mutationError.message,
        variant: "destructive",
      }),
    });
  };

  const handleRefreshZoning = () => {
    refreshZoning.mutate(id, {
      onSuccess: ({ summary }) => toast({
        title: "Zoning evidence refreshed",
        description: `${summary.created} new official findings saved; ${summary.unchanged} existing findings retained. No listing discovery was requested.`,
      }),
      onError: (mutationError) => toast({
        title: "Could not refresh zoning evidence",
        description: mutationError.message,
        variant: "destructive",
      }),
    });
  };

  const handleSaveCriteria = (criteria: any) => {
    updateSearch.mutate({ id, data: { criteria } }, {
      onSuccess: () => {
        setIsEditOpen(false);
        toast({ title: "Criteria saved", description: "Run the search to apply the updated requirements." });
      },
      onError: (mutationError) => toast({
        title: "Could not save criteria",
        description: mutationError.message,
        variant: "destructive",
      }),
    });
  };

  const rankedResults = [...results]
    .filter(row => {
      const evidence = row.candidate.providerEvidence;
      return !(evidence && typeof evidence === "object" && evidence.transactionType === "lease");
    })
    .sort((left, right) => compareBuyerFit(left, right, search.criteria));
  const zoningFirstResults = [...rankedResults]
    .filter(row => {
      const zoning = row.result.evaluations.find(item => item.requirement === "businessZoningCompatibility");
      const evidence = zoning?.evidence && typeof zoning.evidence === "object"
        ? zoning.evidence as { compatibility?: string; authoritative?: boolean }
        : undefined;
      return zoning?.status === "pass" && evidence?.compatibility === "permitted" && evidence.authoritative === true;
    })
    .sort((left, right) => {
      const status = (row: BuyerSearchResultRow, requirement: string) =>
        row.result.evaluations.find(item => item.requirement === requirement)?.status;
      const siteDifference = Number(status(right, "completeSiteProgram") === "pass") -
        Number(status(left, "completeSiteProgram") === "pass");
      const budgetDifference = Number(status(right, "allInBudget") === "pass") -
        Number(status(left, "allInBudget") === "pass");
      return siteDifference || budgetDifference ||
        compareBuyerFit(left, right, search.criteria);
    });
  const topResults = rankedResults.filter(row => ["A", "B"].includes(evaluateBuyerFit(row, search.criteria).grade));
  const possibleResults = rankedResults.filter(row => evaluateBuyerFit(row, search.criteria).grade === "C");
  const longShotResults = rankedResults.filter(row => ["D", "F"].includes(evaluateBuyerFit(row, search.criteria).grade));
  const selectedTab = activeTab || "ranked";

  // Provider health logic
  const leaseIsCurrent = latestRun?.leaseExpiresAt
    ? new Date(latestRun.leaseExpiresAt).getTime() > Date.now()
    : false;
  const isRunning = latestRun?.status === "running" && leaseIsCurrent;
  const isAbandoned = latestRun?.status === "running" && !leaseIsCurrent;
  const hasProviderError = Boolean(
    latestRun?.error ||
    (providerStatus && Object.values(providerStatus).some(status =>
      ["error", "retained_after_error", "cooldown", "disabled"].includes(status.status || ""),
    )),
  );
  const refreshError = isError ? (
    <div role="alert" className="mb-3 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm flex flex-wrap items-center justify-between gap-3">
      <span className="text-destructive">This workspace could not be refreshed. Showing the last available data.</span>
      <Button variant="outline" size="sm" onClick={() => refetch()}>Retry</Button>
    </div>
  ) : null;

  return (
    <div className="min-h-screen bg-background font-[Inter,ui-sans-serif,system-ui,sans-serif] text-foreground flex flex-col">
      <header className="sticky top-0 z-50 border-b border-border bg-background/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[1500px] items-center justify-between gap-2 px-3 sm:px-6">
          <div className="flex items-center gap-2 sm:gap-4 min-w-0">
            <Link href="/buyer-searches">
               <Button variant="ghost" size="icon" aria-label="Back to workspaces" className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground">
                <ChevronLeft className="h-4 w-4" />
              </Button>
            </Link>
            <div className="flex items-center gap-2 min-w-0">
              <div className="min-w-0">
                <h1 className="truncate text-[15px] font-semibold tracking-[-0.015em] sm:text-base">{search.name}</h1>
                <div className="hidden text-[10px] font-medium uppercase tracking-[0.15em] text-muted-foreground sm:block">
                  Buyer search · {search.status}
                </div>
              </div>
            </div>
          </div>
          
          <div className="flex items-center gap-2 shrink-0">
            <Popover>
              <PopoverTrigger asChild>
                 <Button variant="ghost" size="sm" aria-label="View provider health" className={`h-8 gap-1.5 px-2 text-xs ${hasProviderError ? 'text-destructive' : 'text-muted-foreground'}`}>
                  <Activity className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Health</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-80" align="end">
                <div className="space-y-3">
                  <h4 className="font-medium text-sm">Provider Health</h4>
                  {latestRun?.error && (
                    <div className="text-xs text-destructive bg-destructive/10 p-2 rounded">
                      Run Error: {latestRun.error}
                    </div>
                  )}
                  {providerStatus ? (
                    <div className="space-y-2">
                      {Object.entries(providerStatus).map(([provider, status]) => (
                        <div key={provider} className="border-b border-border pb-2 last:border-0 space-y-1">
                          <div className="flex justify-between items-center text-sm">
                            <span className="capitalize">{provider}</span>
                            <Badge
                               variant={["error", "retained_after_error", "disabled"].includes(status.status || "") ? "destructive" : "outline"}
                              className="text-[10px]"
                            >
                               {["error", "retained_after_error"].includes(status.status || "")
                                ? "Error"
                                 : status.status === "disabled"
                                   ? "Disabled"
                                 : status.status === "cooldown"
                                   ? "Quota cooldown"
                                : status.status === "degraded"
                                  ? "Degraded"
                                  : status.status === "cached"
                                    ? "Cached"
                                    : status.status === "not_checked"
                                      ? "Not checked"
                                      : "Healthy"}
                            </Badge>
                          </div>
                          <div className="flex justify-between gap-3 text-[11px] text-muted-foreground">
                            <span>
                              {status.message || status.provider || "Provider responded normally"}
                              {status.providerErrorStatus ? ` · ${status.providerErrorStatus}` : ""}
                            </span>
                            {status.count !== undefined && <span className="font-mono shrink-0">{status.count} found</span>}
                          </div>
                          {status.detailRequested !== undefined && (
                            <div className="text-[11px] text-muted-foreground">
                              Details: {status.detailSucceeded || 0}/{status.detailRequested} loaded
                              {status.detailFailed ? ` · ${status.detailFailed} unavailable` : ""}
                              {status.truncated ? " · page limit reached" : ""}
                            </div>
                          )}
                          {status.detailWarnings && status.detailWarnings.length > 0 && (
                            <p className="text-[11px] leading-4 text-amber-700 dark:text-amber-300">
                              {status.detailWarnings[0]}{status.detailWarnings.length > 1 ? ` (+${status.detailWarnings.length - 1} more)` : ""}
                            </p>
                          )}
                          {(status.accessStatus || status.connectionStatus || status.licenseRequired !== undefined) && (
                            <p className="text-[11px] leading-4 text-muted-foreground">
                              {status.accessStatus ? `Access: ${status.accessStatus}` : ""}
                              {status.connectionStatus ? `${status.accessStatus ? " · " : ""}${status.connectionStatus}` : ""}
                              {status.licenseRequired === true
                                ? `${status.accessStatus || status.connectionStatus ? " · " : ""}License/connection required`
                                : ""}
                            </p>
                          )}
                            {["Parse Crexi", "Parse CBRE"].includes(status.provider || "") && (
                             <div className="space-y-0.5 text-[11px] text-muted-foreground">
                               <div>
                                 Discovery: {status.providerTotal ?? status.coverage?.providerTotal ?? "—"} provider total ·{" "}
                                 {status.fetched ?? "—"} fetched · {status.normalized ?? "—"} normalized
                               </div>
                               <div>
                                 Excluded: {status.residentialExcluded ?? 0} residential · {status.classExcluded ?? 0} class
                               </div>
                               <div>
                                 Distance-classified (retained): {status.radiusPrefilterExcluded ?? 0} straight-line lower bound ·{" "}
                                 {status.routedOut ?? 0} routed out
                               </div>
                               <div>
                                 Coverage: {status.coverage?.status || (status.truncated ? "partial" : "unknown")}
                                 {status.coverage?.exhaustive === true ? " (exhaustive)" : " (not exhaustive)"}
                               </div>
                                {(status.curatedCount !== undefined || status.connectorCount !== undefined) && (
                                  <div>
                                    Research: {status.curatedCount ?? 0} curated · {status.connectorCount ?? 0} connector
                                  </div>
                                )}
                                {status.provenance?.mode && (
                                  <div>Provenance: {status.provenance.mode}{status.provenance.bounded ? " · bounded" : ""}</div>
                                )}
                             </div>
                           )}
                            {status.curatedCount !== undefined && !["Parse Crexi", "Parse CBRE"].includes(status.provider || "") && (
                              <div className="space-y-0.5 text-[11px] text-muted-foreground">
                                <div>Research: {status.curatedCount} curated · {status.connectorCount ?? 0} connector · {status.count ?? 0} retained</div>
                                {status.provenance?.mode && <div>Provenance: {status.provenance.mode}{status.provenance.bounded ? " · bounded" : ""}</div>}
                              </div>
                            )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">No provider data from last run.</p>
                  )}
                </div>
              </PopoverContent>
            </Popover>

            <Popover>
              <PopoverTrigger asChild>
                 <Button variant="ghost" size="icon" aria-label="View notifications" className="relative h-8 w-8 text-muted-foreground">
                  <Bell className="w-3.5 h-3.5" />
                  {notifications.filter(n => !n.isRead).length > 0 && (
                    <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-destructive rounded-full" />
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-80 p-0" align="end">
                <div className="p-3 border-b border-border flex justify-between items-center bg-muted/10">
                  <h4 className="font-medium text-sm">Notifications</h4>
                  <Badge variant="secondary" className="text-[10px]">{notifications.length}</Badge>
                </div>
                <div className="max-h-[300px] overflow-auto">
                  {notifications.length === 0 ? (
                    <div className="p-4 text-center text-xs text-muted-foreground">No recent alerts.</div>
                  ) : (
                    <div className="flex flex-col">
                      {notifications.map(n => (
                        <button
                          key={n.id}
                          type="button"
                          className={`w-full text-left p-3 text-sm border-b border-border/50 last:border-0 ${!n.isRead ? 'bg-primary/5 hover:bg-primary/10' : ''}`}
                          onClick={() => {
                            if (!n.isRead) readNotification.mutate({ id: n.id, searchId: id });
                          }}
                        >
                          <div className="flex justify-between items-start mb-1">
                            <span className="font-medium text-xs uppercase tracking-wider">{n.kind.replace('_', ' ')}</span>
                            <span className="text-[10px] text-muted-foreground">{formatDistanceToNow(new Date(n.createdAt))} ago</span>
                          </div>
                          <p className="text-muted-foreground text-xs">{n.message}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </PopoverContent>
            </Popover>

            <Sheet open={isEditOpen} onOpenChange={setIsEditOpen}>
               <SheetContent
                 className="flex h-dvh min-w-0 flex-col overflow-x-hidden overflow-y-hidden !left-0 !right-0 !w-screen !max-w-[100vw] p-4 sm:!left-auto sm:!right-0 sm:!w-[500px] sm:!max-w-[500px] sm:p-6"
                 style={{
                   transform: "none",
                 }}
               >
                <SheetHeader className="mb-4">
                  <SheetTitle>Edit Criteria</SheetTitle>
                  <SheetDescription>Update requirements for {search.name}</SheetDescription>
                </SheetHeader>
                <CriteriaForm 
                  initialCriteria={search.criteria} 
                  onSave={handleSaveCriteria} 
                  onCancel={() => setIsEditOpen(false)} 
                />
              </SheetContent>
            </Sheet>

            <Button 
              size="sm" 
              onClick={() => {
                if (search.status === "paused") {
                  setStatus.mutate({ id, status: "active" }, {
                    onSuccess: () => toast({ title: "Search resumed", description: "Scheduled and manual runs are active again." }),
                    onError: (mutationError) => toast({
                      title: "Could not resume search",
                      description: mutationError.message,
                      variant: "destructive",
                    }),
                  });
                } else {
                  handleRun();
                }
              }}
              disabled={isRunning || runSearch.isPending || setStatus.isPending}
              className="h-8 gap-1.5 bg-primary px-3 text-xs text-primary-foreground shadow-none hover:bg-primary/90"
              title={search.status === "paused" ? "Resume this search before running" : "Run buyer search"}
            >
              {isRunning || runSearch.isPending ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-primary-foreground border-t-transparent rounded-full animate-spin" />
                  <span className="hidden sm:inline">Running</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{search.status === "paused" ? "Resume" : "Run"}</span>
                </>
              )}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefreshZoning}
              disabled={refreshZoning.isPending || isRunning}
              className="h-8 gap-1.5 px-2 text-xs"
              title="Refresh official zoning evidence without paid listing discovery"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshZoning.isPending ? "animate-spin" : ""}`} />
              <span className="hidden lg:inline">Refresh zoning</span>
            </Button>
            
            <div className="hidden sm:block ml-1 border-l border-border pl-3">
              <ThemeToggle />
            </div>
          </div>
        </div>
      </header>

      {isRunning && (
        <div className="flex items-center justify-center gap-2 border-b border-primary/20 bg-primary/10 px-4 py-1.5 text-center text-[11px] font-medium text-primary">
          <div className="w-3 h-3 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          Screening in progress · results update automatically
        </div>
      )}
      {isAbandoned && (
        <div role="alert" className="bg-amber-500/10 border-b border-amber-500/25 px-4 py-2 text-center text-xs text-amber-800 dark:text-amber-300">
          The previous worker stopped reporting progress. Run screening again to recover safely.
        </div>
      )}

      <main className="mx-auto w-full max-w-[1500px] flex-1 px-3 pb-8 pt-4 sm:px-6 sm:pt-5">
        {refreshError}
        <section className="mb-5 overflow-hidden rounded-lg border border-border bg-card">
          <div className="flex min-h-14 items-center gap-3 px-3 py-2.5 sm:px-4">
            <div className="hidden h-8 w-8 shrink-0 place-items-center rounded-md bg-primary/10 text-primary sm:grid">
              <Route className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="truncate text-[13px] font-semibold">{search.criteria.anchorAddress}</span>
                <span className="text-xs text-muted-foreground">within {search.criteria.maxDrivingMiles} road miles</span>
              </div>
              <div className="mt-0.5 truncate text-[11px] text-muted-foreground sm:text-xs">
                 {search.criteria.projectStrategy === "new_construction" ? "new construction" : "conversion"} · {search.criteria.allowedClasses.join(", ")} · business inventory (multi-suite eligible) · {search.criteria.businessUseRequired ? "business use required" : "broad use"} · {search.criteria.includeResidentialFallbacks ? "residential fallback included" : "residential excluded"}
              </div>
            </div>
            <div className="hidden items-center gap-5 border-l border-border pl-5 md:flex">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">All-in max</div>
                <div className="font-mono text-xs font-semibold">{formatCompactCurrency(search.criteria.maxAllInBudget)}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Site program</div>
                <div className="font-mono text-xs font-semibold">{(search.criteria.plannedBuildingSqft + search.criteria.parkingProgramSqft).toLocaleString()} sqft + {search.criteria.siteConstraintReservePercent}%</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCriteriaOpen(current => !current)}
              className="flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-expanded={criteriaOpen}
              aria-controls="criteria-details"
            >
              Criteria
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${criteriaOpen ? "rotate-180" : ""}`} aria-hidden="true" />
            </button>
            <Button variant="outline" size="icon" className="h-8 w-8 shrink-0" onClick={() => setIsEditOpen(true)} aria-label="Edit buyer search criteria">
              <Edit className="h-3.5 w-3.5" />
            </Button>
          </div>
          {criteriaOpen && (
            <div id="criteria-details" className="grid gap-4 border-t border-border bg-muted/20 px-4 py-3 text-xs sm:grid-cols-3">
              <div>
                <div className="mb-1 font-semibold text-foreground">Property</div>
                <p className="leading-5 text-muted-foreground">{search.criteria.allowedClasses.join(", ")}. Multi-suite commercial properties are eligible; residential-only marketing and subtypes are excluded.</p>
              </div>
              <div>
                <div className="mb-1 font-semibold text-foreground">Use test</div>
                <p className="leading-5 text-muted-foreground">{search.criteria.businessUseRequired ? "Business-compatible site required." : search.criteria.usePreference === "industrial-first" ? "Industrial-first ranking." : "Broad property-type search."} Residential fallback {search.criteria.includeResidentialFallbacks ? "included at lower priority" : "excluded"}.</p>
              </div>
              <div>
                <div className="mb-1 font-semibold text-foreground">Development test</div>
                 <p className="leading-5 text-muted-foreground">{search.criteria.projectStrategy === "new_construction" ? "New construction" : "Conversion"}: {search.criteria.plannedBuildingSqft.toLocaleString()} sqft building + {search.criteria.parkingProgramSqft.toLocaleString()} sqft parking/circulation + {search.criteria.siteConstraintReservePercent}% reserve. Allowance {formatCompactCurrency(search.criteria.newConstructionAllowance ?? search.criteria.constructionAllowance)}; complete affordability remains subject to verification.</p>
              </div>
            </div>
          )}
        </section>

        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-[-0.03em] sm:text-2xl">Ranked properties</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Best available fit first. Evidence gaps lower the grade.</p>
          </div>
          <div className="hidden items-center gap-1 text-[11px] text-muted-foreground sm:flex">
            <Clock className="h-3.5 w-3.5" />
            {search.lastRunAt ? `Last run ${formatDistanceToNow(new Date(search.lastRunAt))} ago` : "Never run"}
          </div>
        </div>

        <div className="flex min-h-[500px] flex-col lg:h-[calc(100vh-280px)] lg:min-h-[520px]">
          {resultsAreStale && (
            <div className="mb-3 rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
              <div className="font-medium text-amber-700 dark:text-amber-300">Results use earlier criteria</div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                These fit classifications are historical. Run this search to evaluate the current criteria.
              </div>
            </div>
          )}
          {latestRun?.status === "failed" && (
            <div className="mb-3 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
              <div className="font-medium text-destructive">Latest screening failed</div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {results.length > 0
                  ? "Showing the last completed result set. Open Health for provider details."
                  : "No completed result set is available yet. Open Health for provider details."}
              </div>
            </div>
          )}
          <Tabs value={selectedTab} onValueChange={setActiveTab} className="flex-1 flex flex-col">
            <div className="mb-3 flex items-center justify-between gap-2 border-b border-border">
              <TabsList className="h-10 justify-start overflow-x-auto rounded-none bg-transparent p-0">
                <TabsTrigger value="ranked" className="h-10 shrink-0 rounded-none border-b-2 border-transparent px-3 text-xs shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none sm:px-4">
                  Ranked <span className="ml-1.5 font-mono text-[10px]">{rankedResults.length}</span>
                </TabsTrigger>
                <TabsTrigger value="top" className="h-10 shrink-0 rounded-none border-b-2 border-transparent px-3 text-xs shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none sm:px-4">
                  A–B <span className="ml-1.5 font-mono text-[10px]">{topResults.length}</span>
                </TabsTrigger>
                <TabsTrigger value="possible" className="h-10 shrink-0 rounded-none border-b-2 border-transparent px-3 text-xs shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none sm:px-4">
                  C <span className="ml-1.5 font-mono text-[10px]">{possibleResults.length}</span>
                </TabsTrigger>
                <TabsTrigger value="long-shots" className="h-10 shrink-0 rounded-none border-b-2 border-transparent px-3 text-xs shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none sm:px-4">
                  D–F <span className="ml-1.5 font-mono text-[10px]">{longShotResults.length}</span>
                </TabsTrigger>
                 <TabsTrigger value="zoning-first" className="h-10 shrink-0 rounded-none border-b-2 border-transparent px-3 text-xs shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none sm:px-4">
                   Zoning-first <span className="ml-1.5 font-mono text-[10px]">{zoningFirstResults.length}</span>
                 </TabsTrigger>
              </TabsList>
              
              <div className="shrink-0 rounded-md border border-border bg-card p-0.5">
                <ToggleGroup type="single" value={viewMode} onValueChange={(val) => val && setViewMode(val as "list"|"map")} size="sm" className="h-7 gap-0">
                  <ToggleGroupItem value="list" aria-label="List view" className="h-7 w-7 px-0">
                    <LayoutList className="h-4 w-4" />
                  </ToggleGroupItem>
                  <ToggleGroupItem value="map" aria-label="Map view" className="h-7 w-7 px-0">
                    <MapIcon className="h-4 w-4" />
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
            </div>

            <div className="flex flex-1 flex-col overflow-hidden rounded-lg border border-border bg-card">
              <TabsContent value="ranked" className="m-0 min-h-0 flex-1 flex flex-col overflow-hidden p-0 data-[state=inactive]:hidden">
                {!latestRun ? (
                  <NeverRunState onRun={handleRun} isRunning={runSearch.isPending} />
                ) : isRunning && results.length === 0 ? (
                  <RunningState />
                ) : latestRun.status === "failed" && results.length === 0 ? (
                  <UnavailableResultsState />
                ) : rankedResults.length === 0 ? (
                  <EmptyResults state="ranked" />
                ) : viewMode === "map" ? (
                  <CandidateMap data={rankedResults} criteria={search.criteria} searchId={id} />
                ) : (
                  <CandidateList data={rankedResults} criteria={search.criteria} searchId={id} />
                )}
              </TabsContent>
              <TabsContent value="top" className="m-0 min-h-0 flex-1 flex flex-col overflow-hidden p-0 data-[state=inactive]:hidden">
                {!latestRun ? (
                  <NeverRunState onRun={handleRun} isRunning={runSearch.isPending} />
                ) : isRunning && results.length === 0 ? (
                  <RunningState />
                ) : latestRun.status === "failed" && results.length === 0 ? (
                  <UnavailableResultsState />
                ) : topResults.length === 0 ? (
                  <EmptyResults state="top" />
                ) : viewMode === "map" ? (
                  <CandidateMap data={topResults} criteria={search.criteria} searchId={id} />
                ) : (
                  <CandidateList data={topResults} criteria={search.criteria} searchId={id} />
                )}
              </TabsContent>
              <TabsContent value="possible" className="m-0 min-h-0 flex-1 flex flex-col overflow-hidden p-0 data-[state=inactive]:hidden">
                {!latestRun ? (
                  <NeverRunState onRun={handleRun} isRunning={runSearch.isPending} />
                ) : isRunning && results.length === 0 ? (
                  <RunningState />
                ) : latestRun.status === "failed" && results.length === 0 ? (
                  <UnavailableResultsState />
                ) : possibleResults.length === 0 ? (
                  <EmptyResults state="possible" />
                ) : viewMode === "map" ? (
                  <CandidateMap data={possibleResults} criteria={search.criteria} searchId={id} />
                ) : (
                  <CandidateList data={possibleResults} criteria={search.criteria} searchId={id} />
                )}
              </TabsContent>
              <TabsContent value="long-shots" className="m-0 min-h-0 flex-1 flex flex-col overflow-hidden p-0 data-[state=inactive]:hidden">
                {!latestRun ? (
                  <NeverRunState onRun={handleRun} isRunning={runSearch.isPending} />
                ) : isRunning && results.length === 0 ? (
                  <RunningState />
                ) : latestRun.status === "failed" && results.length === 0 ? (
                  <UnavailableResultsState />
                ) : longShotResults.length === 0 ? (
                  <EmptyResults state="long-shots" />
                ) : viewMode === "map" ? (
                  <CandidateMap data={longShotResults} criteria={search.criteria} searchId={id} />
                ) : (
                  <CandidateList data={longShotResults} criteria={search.criteria} searchId={id} />
                )}
              </TabsContent>
               <TabsContent value="zoning-first" className="m-0 min-h-0 flex-1 flex flex-col overflow-hidden p-0 data-[state=inactive]:hidden">
                 <ZoningFirstShortlist
                   data={zoningFirstResults}
                   criteria={search.criteria}
                   searchId={id}
                 />
               </TabsContent>
            </div>
          </Tabs>
        </div>
      </main>
    </div>
  );
}

function CandidateList({
  data,
  criteria,
  searchId,
}: {
  data: BuyerSearchResultRow[];
  criteria: BuyerSearchCriteria;
  searchId: string;
}) {
  const [limit, setLimit] = useState(50);
  const visible = data.slice(0, limit);
  return (
    <div className="overflow-auto h-full">
      <div className="divide-y divide-border">
        {visible.map((result, index) => (
          <CandidateRow
            key={result.candidate.id}
            data={result}
            criteria={criteria}
            rank={index + 1}
            searchId={searchId}
          />
        ))}
      </div>
      {visible.length < data.length && (
        <div className="sticky bottom-0 border-t border-border bg-card/95 backdrop-blur p-3 text-center">
          <Button variant="outline" onClick={() => setLimit(current => current + 50)}>
            Show 50 more
            <span className="ml-2 text-muted-foreground">
              ({visible.length} of {data.length})
            </span>
          </Button>
        </div>
      )}
    </div>
  );
}

function ZoningFirstShortlist({
  data,
  criteria,
  searchId,
}: {
  data: BuyerSearchResultRow[];
  criteria: BuyerSearchCriteria;
  searchId: string;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border bg-muted/20 px-4 py-3 text-xs leading-5 text-muted-foreground sm:px-5">
        <div className="font-semibold text-foreground">Current-listing zoning-first shortlist</div>
        <p className="mt-1">
          Only current screened listings with separate authoritative evidence that the intended business use is permitted are shown.
          This is not a search of every municipal parcel or an off-market outreach list.
        </p>
        <p className="mt-2">
          Confirm next: assembled buildable site area, setbacks/coverage, loading and access, utilities, flood/wetland constraints,
          permits, and a complete project budget including sitework, demolition, soft costs, and contingency.
        </p>
      </div>
      {data.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-muted-foreground">
          <Target className="mb-3 h-10 w-10 opacity-50" />
          <p className="font-medium text-foreground">No current listing has confirmed permitted-use evidence.</p>
          <p className="mt-2 max-w-md text-sm">
            Use the existing verification controls on a candidate to record an ordinance, municipal, parcel, or legal finding.
            Official map districts alone remain unconfirmed intended-use evidence.
          </p>
        </div>
      ) : (
        <CandidateList data={data} criteria={criteria} searchId={searchId} />
      )}
    </div>
  );
}

function RunningState() {
  return (
    <div className="h-full flex flex-col items-center justify-center p-8 text-center text-muted-foreground">
      <div className="w-7 h-7 border-2 border-primary border-t-transparent rounded-full animate-spin mb-4" />
      <p>Screening providers and calculating road routes…</p>
    </div>
  );
}

function UnavailableResultsState() {
  return (
    <div className="h-full flex flex-col items-center justify-center p-8 text-center text-muted-foreground">
      <Activity className="w-10 h-10 mb-3 text-destructive/70" />
      <p className="font-medium text-foreground">No completed result set is available.</p>
      <p className="text-sm mt-1">Review provider health, then run screening again.</p>
    </div>
  );
}

function NeverRunState({ onRun, isRunning }: { onRun: () => void, isRunning: boolean }) {
  return (
    <div className="h-full flex flex-col items-center justify-center p-8 text-center text-muted-foreground">
      <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mb-4">
        <Play className="w-5 h-5 text-primary ml-1" />
      </div>
      <h3 className="text-lg font-medium text-foreground mb-1">Ready to Screen</h3>
      <p className="max-w-sm mb-4">Run the screening process to evaluate off-market and on-market properties against these criteria.</p>
      <Button onClick={onRun} disabled={isRunning} className="gap-2">
        {isRunning ? (
          <><div className="w-4 h-4 border-2 border-primary-foreground border-t-transparent rounded-full animate-spin" /> Running...</>
        ) : (
          <><Play className="w-4 h-4" /> Run Screening</>
        )}
      </Button>
    </div>
  );
}

function EmptyResults({ state }: { state: "ranked" | "top" | "possible" | "long-shots" }) {
  const messages = {
    ranked: "No properties are available to rank.",
    top: "No properties currently grade A or B.",
    possible: "No properties currently grade C.",
    "long-shots": "No properties currently grade D or F.",
  };
  
  return (
    <div className="h-full flex flex-col items-center justify-center p-8 text-center text-muted-foreground">
      <div className="w-12 h-12 rounded-full bg-muted/30 flex items-center justify-center mb-4">
        <Target className="w-6 h-6 opacity-50" />
      </div>
      <p>{messages[state]}</p>
      {state === "top" && (
        <p className="text-sm mt-2 max-w-sm">
          Check the C tab for properties that may work with more investigation, or edit the criteria.
        </p>
      )}
    </div>
  );
}