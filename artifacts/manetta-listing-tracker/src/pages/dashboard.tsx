import { useState, useMemo, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { Download, LayoutGrid, MapIcon, Bookmark, X, ChevronDown, Building2, ArrowUpDown, Table2, ExternalLink, RefreshCw, Target } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { type ListingsResponse, NJ_TOWNS, type NJTown } from "@shared/schema";
import { Hero } from "@/components/hero";
import { PropertyCard } from "@/components/property-card";
import { PropertyMap } from "@/components/property-map";
import { EmptyState } from "@/components/empty-state";
import { LoadingGrid, HeroSkeleton } from "@/components/loading-skeleton";
import { ThemeToggle } from "@/components/theme-toggle";
import { TrainingDrawer } from "@/components/training-drawer";
import { AlertsDrawer } from "@/components/alerts-drawer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/components/ui/toggle-group";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Slider } from "@/components/ui/slider";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const formatPrice = (price: number) => {
  if (price >= 1000000) {
    return `$${(price / 1000000).toFixed(1)}M`;
  }
  return `$${(price / 1000).toFixed(0)}K`;
};

export default function Dashboard() {
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [viewMode, setViewMode] = useState<"grid" | "table" | "map">("grid");
  const [activeTab, setActiveTab] = useState<"all" | "saved">("all");
  const [selectedTowns, setSelectedTowns] = useState<NJTown[]>([]);
  const [priceRange, setPriceRange] = useState<[number, number]>([0, 3000000]);
  const [sortBy, setSortBy] = useState<string>("recommended");
  const [signalFilter, setSignalFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [profitableOnly, setProfitableOnly] = useState(false);

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    selectedTowns.forEach(town => params.append("towns[]", town));
    if (priceRange[0] > 0) params.append("minPrice", priceRange[0].toString());
    if (priceRange[1] < 3000000) params.append("maxPrice", priceRange[1].toString());
    if (sortBy !== "profit") params.append("sortBy", sortBy);
    if (signalFilter !== "all") params.append("signalStrength", signalFilter);
    if (statusFilter !== "all") params.append("status", statusFilter);
    if (profitableOnly) params.append("profitableOnly", "true");
    return `/api/listings${params.toString() ? `?${params.toString()}` : ""}`;
  }, [selectedTowns, priceRange, sortBy, signalFilter, statusFilter, profitableOnly]);

  const { data, isLoading, error } = useQuery<ListingsResponse>({
    queryKey: [queryString],
    queryFn: async () => {
      const response = await fetch(queryString);
      if (!response.ok) throw new Error("Failed to fetch listings");
      return response.json();
    },
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
  });

  // Poll refresh status so every tab shows when a refresh is running (manual or scheduled)
  const { data: refreshStatus } = useQuery<{ refreshing: boolean; lastCompletedAt: string | null }>({
    queryKey: ["/api/refresh/status"],
    queryFn: async () => {
      const response = await fetch("/api/refresh/status");
      if (!response.ok) throw new Error("Failed to fetch refresh status");
      return response.json();
    },
    refetchInterval: 5_000,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  const refreshMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/refresh");
      return res.json() as Promise<{ success: boolean; message: string }>;
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({
        predicate: (query) =>
          typeof query.queryKey[0] === "string" &&
          (query.queryKey[0] as string).startsWith("/api/listings"),
      });
      toast({
        title: "Refresh complete",
        description: result.message,
      });
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : "";
      if (message.startsWith("409")) {
        toast({
          title: "Refresh already running",
          description: "A refresh is already in progress (possibly from another tab). Please wait for it to finish.",
        });
        return;
      }
      toast({
        title: "Refresh failed",
        description: message || "Unable to refresh listings",
        variant: "destructive",
      });
    },
  });

  // A refresh is "running" if this tab started one, or the server reports one (another tab / scheduled)
  const isRefreshing = refreshMutation.isPending || !!refreshStatus?.refreshing;

  // When a refresh finishes (even one that started and ended between polls),
  // the server's lastCompletedAt advances — reload listings when it does.
  const prevCompletedAt = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const completedAt = refreshStatus?.lastCompletedAt ?? null;
    if (
      prevCompletedAt.current !== undefined &&
      completedAt !== null &&
      completedAt !== prevCompletedAt.current &&
      !refreshMutation.isPending
    ) {
      queryClient.invalidateQueries({
        predicate: (query) =>
          typeof query.queryKey[0] === "string" &&
          (query.queryKey[0] as string).startsWith("/api/listings"),
      });
    }
    if (refreshStatus !== undefined) {
      prevCompletedAt.current = completedAt;
    }
  }, [refreshStatus, refreshMutation.isPending, queryClient]);

  const handleTownToggle = (town: NJTown) => {
    setSelectedTowns(prev => 
      prev.includes(town) 
        ? prev.filter(t => t !== town)
        : [...prev, town]
    );
  };

  const clearTowns = () => setSelectedTowns([]);

  const handleExport = () => {
    if (!data?.listings.length) return;
    
    const csvContent = [
      ["Address", "Town", "Price", "Signal", "Status", "Heating", "Wetlands", "Reason", "URL"].join(","),
      ...data.listings.map((l) =>
        [
          `"${l.address}"`,
          l.town,
          l.price,
          l.signalStrength,
          l.status,
          l.heatingType,
          l.hasWetlands ? "Yes" : "No",
          `"${l.opportunityReason.replace(/"/g, '""')}"`,
          l.listingUrl,
        ].join(",")
      ),
    ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nj-opportunities-${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (error) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="text-center space-y-4">
          <h2 className="text-xl font-semibold text-destructive">Something went wrong</h2>
          <p className="text-muted-foreground">Unable to load opportunities. Please try again later.</p>
          <Button onClick={() => window.location.reload()} data-testid="button-retry">
            Retry
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header - Mobile: includes hero info */}
      <header className="sticky top-0 z-50 bg-background/95 backdrop-blur-sm border-b border-border sm:bg-background/95">
        {/* Mobile Header with Hero Info */}
        <div className="md:hidden bg-gradient-to-r from-primary/90 to-primary/80 dark:from-primary/80 dark:to-primary/60">
          <div className="max-w-7xl mx-auto px-3 h-12 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Building2 className="h-4 w-4 text-white shrink-0" />
              <span className="font-semibold text-sm text-white truncate" data-testid="link-home">
                Manetta
              </span>
              <Badge variant="secondary" className="bg-white/20 text-white text-[10px] px-1.5 py-0">
                {data?.total || 0}
              </Badge>
            </div>
            <div className="flex items-center gap-1">
              <Link href="/buyer-searches">
                <Button variant="ghost" size="icon" className="h-9 w-9 text-white hover:bg-white/20" data-testid="button-buyer-searches-mobile">
                  <Target className="h-4 w-4" />
                </Button>
              </Link>
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 text-white hover:bg-white/20"
                onClick={() => refreshMutation.mutate()}
                disabled={isRefreshing}
                data-testid="button-refresh-mobile"
              >
                <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
              </Button>
              <Link href="/insights">
                <Button variant="ghost" size="icon" className="h-9 w-9 text-white hover:bg-white/20" data-testid="button-town-insights-mobile">
                  <Building2 className="h-4 w-4" />
                </Button>
              </Link>
              <AlertsDrawer />
              <ThemeToggle />
            </div>
          </div>
        </div>
        
        {/* Desktop Header */}
        <div className="hidden md:flex max-w-7xl mx-auto px-6 h-14 items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 shrink-0">
            <Link href="/">
              <span className="font-semibold text-lg truncate cursor-pointer hover:opacity-80" data-testid="link-home">
                Home
              </span>
            </Link>
            {data && (
              <Badge variant="secondary" className="whitespace-nowrap">
                {data.total} listings
              </Badge>
            )}
          </div>
          
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              className="px-2 lg:px-4"
              onClick={() => refreshMutation.mutate()}
              disabled={isRefreshing}
              aria-label={isRefreshing ? "Refreshing listings" : "Refresh listings now"}
              title={isRefreshing ? "Refreshing listings" : "Refresh listings now"}
              data-testid="button-refresh"
            >
              <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
              <span className="hidden lg:inline">
                {isRefreshing ? "Refreshing..." : "Refresh now"}
              </span>
            </Button>
            <Link href="/buyer-searches">
              <Button
                variant="outline"
                className="px-2 lg:px-4"
                aria-label="Buyer Search"
                title="Buyer Search"
                data-testid="button-buyer-searches"
              >
                <Target className="h-4 w-4" />
                <span className="hidden lg:inline">Buyer Search</span>
              </Button>
            </Link>
            <Link href="/insights">
              <Button
                variant="default"
                className="px-2 lg:px-4"
                aria-label="Insights"
                title="Insights"
                data-testid="button-town-insights"
              >
                <Building2 className="h-4 w-4" />
                <span className="hidden lg:inline">Insights</span>
              </Button>
            </Link>
            <AlertsDrawer />
            <TrainingDrawer />
            <Button
              variant="outline"
              size="icon"
              onClick={handleExport}
              disabled={!data?.listings.length}
              data-testid="button-export"
            >
              <Download className="h-4 w-4" />
            </Button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Hero Section - Desktop only */}
      <div className="hidden sm:block">
        {isLoading ? (
          <HeroSkeleton />
        ) : (
          <Hero
            totalOpportunities={data?.total || 0}
            newCount={data?.newCount || 0}
            lastRunTimestamp={data?.lastRunTimestamp || new Date().toISOString()}
          />
        )}
      </div>

      {/* Town Insights Banner - Desktop only */}
      <div className="hidden sm:block max-w-7xl mx-auto px-6 pt-6">
        <Link href="/insights">
          <Card className="bg-gradient-to-r from-primary/10 via-primary/5 to-transparent border-primary/20 hover-elevate cursor-pointer">
            <CardContent className="py-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-2 bg-primary/10 rounded-md shrink-0">
                    <Building2 className="h-6 w-6 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-semibold text-lg">Town Insights</h3>
                    <p className="text-sm text-muted-foreground">
                      Compare trends across 14 NJ towns
                    </p>
                  </div>
                </div>
                <Button variant="default" size="sm" className="shrink-0" data-testid="button-explore-insights">
                  Explore
                </Button>
              </div>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 sm:py-6">
        {/* Inline Filters - horizontally scrollable on mobile */}
        <div className="flex items-center gap-1.5 sm:gap-2 mb-3 sm:mb-4 overflow-x-auto pb-1 sm:pb-0 sm:flex-wrap -mx-3 px-3 sm:mx-0 sm:px-0">
          {/* Towns */}
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="h-11 px-2.5 text-sm shrink-0 justify-between" data-testid="button-town-select">
                {selectedTowns.length === 0 ? "Towns" : `${selectedTowns.length} Towns`}
                <ChevronDown className="ml-1 h-4 w-4 shrink-0" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[280px] p-0" align="start">
              <ScrollArea className="h-[300px] p-3">
                <div className="space-y-2">
                  {NJ_TOWNS.map((town) => (
                    <div key={town} className="flex items-center gap-2">
                      <Checkbox
                        id={`town-${town}`}
                        checked={selectedTowns.includes(town)}
                        onCheckedChange={() => handleTownToggle(town)}
                        data-testid={`checkbox-town-${town.toLowerCase().replace(/\s+/g, '-')}`}
                      />
                      <label htmlFor={`town-${town}`} className="text-sm cursor-pointer flex-1">
                        {town}
                      </label>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </PopoverContent>
          </Popover>

          {/* Price */}
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="h-11 px-2.5 text-sm shrink-0 justify-between" data-testid="button-price">
                {priceRange[0] === 0 && priceRange[1] === 3000000 
                  ? "Price" 
                  : `${formatPrice(priceRange[0])}-${formatPrice(priceRange[1])}`}
                <ChevronDown className="ml-1 h-4 w-4 shrink-0" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[300px] p-4" align="start">
              <div className="space-y-3">
                <div className="text-sm font-medium">Price Range</div>
                <div className="flex items-center gap-3">
                  <span className="text-sm min-w-[45px]" data-testid="text-price-min">{formatPrice(priceRange[0])}</span>
                  <Slider
                    value={priceRange}
                    onValueChange={(value) => setPriceRange(value as [number, number])}
                    min={0}
                    max={3000000}
                    step={50000}
                    className="flex-1"
                    data-testid="slider-price-range"
                  />
                  <span className="text-sm min-w-[45px] text-right" data-testid="text-price-max">{formatPrice(priceRange[1])}</span>
                </div>
                {(priceRange[0] > 0 || priceRange[1] < 3000000) && (
                  <Button variant="ghost" size="sm" onClick={() => setPriceRange([0, 3000000])} className="w-full" data-testid="button-reset-price">
                    Reset
                  </Button>
                )}
              </div>
            </PopoverContent>
          </Popover>

          {/* Opportunity Level */}
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="h-11 px-2.5 text-sm shrink-0 justify-between" data-testid="select-signal">
                {signalFilter === "all" ? "Level" : 
                 signalFilter === "high" ? "Prime" : 
                 signalFilter === "medium" ? "Value" : "Watch"}
                <ChevronDown className="ml-1 h-4 w-4 shrink-0" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[140px] p-1" align="start">
              <div className="flex flex-col">
                {[
                  { value: "all", label: "All Levels" },
                  { value: "high", label: "Prime" },
                  { value: "medium", label: "Value-Add" },
                  { value: "low", label: "Watch List" },
                ].map((option) => (
                  <Button
                    key={option.value}
                    variant={signalFilter === option.value ? "secondary" : "ghost"}
                    size="sm"
                    className="justify-start"
                    onClick={() => setSignalFilter(option.value)}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
            </PopoverContent>
          </Popover>

          {/* Status */}
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="h-11 px-2.5 text-sm shrink-0 justify-between" data-testid="select-status">
                {statusFilter === "all" ? "Status" : 
                 statusFilter === "new" ? "New" : "Updated"}
                <ChevronDown className="ml-1 h-4 w-4 shrink-0" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[140px] p-1" align="start">
              <div className="flex flex-col">
                {[
                  { value: "all", label: "All Status" },
                  { value: "new", label: "New" },
                  { value: "updated", label: "Updated" },
                ].map((option) => (
                  <Button
                    key={option.value}
                    variant={statusFilter === option.value ? "secondary" : "ghost"}
                    size="sm"
                    className="justify-start"
                    onClick={() => setStatusFilter(option.value)}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
            </PopoverContent>
          </Popover>

          {/* ROI Toggle */}
          <Button
            variant={profitableOnly ? "default" : "outline"}
            className="h-11 px-2.5 text-sm shrink-0"
            onClick={() => setProfitableOnly(!profitableOnly)}
            data-testid="button-roi-toggle"
          >
            ROI+
          </Button>

          {/* Clear All */}
          {(selectedTowns.length > 0 || priceRange[0] > 0 || priceRange[1] < 3000000 || signalFilter !== "all" || statusFilter !== "all" || profitableOnly) && (
            <Button
              variant="ghost"
              className="h-11 px-2.5 text-sm text-muted-foreground shrink-0"
              onClick={() => {
                clearTowns();
                setPriceRange([0, 3000000]);
                setSignalFilter("all");
                setStatusFilter("all");
                setProfitableOnly(false);
              }}
              data-testid="button-clear-all"
            >
              Clear
            </Button>
          )}
        </div>

        {/* Results Header - Combined controls */}
        <div className="flex items-center justify-between gap-1 sm:gap-2 mb-3 sm:mb-4">
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "all" | "saved")} className="min-w-0">
            <TabsList className="h-9 sm:h-11">
              <TabsTrigger value="all" className="h-7 sm:h-9 px-2 sm:px-3 text-xs sm:text-sm" data-testid="tab-all">
                All <span className="text-muted-foreground ml-0.5">({data?.listings.length || 0})</span>
              </TabsTrigger>
              <TabsTrigger value="saved" className="h-7 sm:h-9 px-2 sm:px-3 text-xs sm:text-sm" data-testid="tab-saved">
                <Bookmark className="h-3.5 w-3.5 sm:h-4 sm:w-4 sm:mr-1" />
                <span className="hidden sm:inline">Saved</span>
                <span className="ml-0.5 text-muted-foreground">({data?.listings.filter(l => l.isSaved).length || 0})</span>
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="flex items-center gap-1">
            {/* Sort Dropdown - icon only on mobile */}
            <Select value={sortBy} onValueChange={setSortBy}>
              <SelectTrigger className="h-9 sm:h-11 w-9 sm:w-[140px] px-0 sm:px-3 justify-center sm:justify-between" data-testid="select-sort">
                <ArrowUpDown className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline ml-1"><SelectValue placeholder="Sort" /></span>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="recommended" data-testid="sort-recommended">Recommended</SelectItem>
                <SelectItem value="newest" data-testid="sort-newest">Newest</SelectItem>
                <SelectItem value="price-asc" data-testid="sort-price-low">Price: Low</SelectItem>
                <SelectItem value="price-desc" data-testid="sort-price-high">Price: High</SelectItem>
                <SelectItem value="price-sqft" data-testid="sort-price-sqft">Best $/sqft</SelectItem>
                <SelectItem value="lot-size" data-testid="sort-lot-size">Largest Lot</SelectItem>
                <SelectItem value="days-on-market" data-testid="sort-days">Days on Market</SelectItem>
              </SelectContent>
            </Select>

            {/* View Toggle - compact on mobile */}
            <ToggleGroup
              type="single"
              value={viewMode}
              onValueChange={(value) => value && setViewMode(value as "grid" | "table" | "map")}
              size="default"
              className="h-9 sm:h-11"
            >
              <ToggleGroupItem value="grid" aria-label="Grid view" className="h-9 w-9 sm:h-11 sm:w-11 p-0" data-testid="button-view-grid">
                <LayoutGrid className="h-4 w-4" />
              </ToggleGroupItem>
              <ToggleGroupItem value="table" aria-label="Table view" className="h-9 w-9 sm:h-11 sm:w-11 p-0" data-testid="button-view-table">
                <Table2 className="h-4 w-4" />
              </ToggleGroupItem>
              <ToggleGroupItem value="map" aria-label="Map view" className="h-9 w-9 sm:h-11 sm:w-11 p-0" data-testid="button-view-map">
                <MapIcon className="h-4 w-4" />
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>

        {/* Results Grid/List/Map */}
        {(() => {
          const displayListings = activeTab === "saved" 
            ? data?.listings.filter(l => l.isSaved) || []
            : data?.listings || [];
          
          if (isLoading) {
            return <LoadingGrid />;
          }
          
          if (displayListings.length === 0) {
            return (
              <EmptyState
                hasFilters={selectedTowns.length > 0 || priceRange[0] > 0 || priceRange[1] < 3000000}
                onClearFilters={() => {
                  setSelectedTowns([]);
                  setPriceRange([0, 3000000]);
                }}
              />
            );
          }
          
          if (viewMode === "map") {
            return (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-lg flex items-center gap-2">
                    <MapIcon className="h-5 w-5" />
                    Property Map
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="h-[350px] sm:h-[500px] rounded-md overflow-hidden">
                    <PropertyMap 
                      listings={displayListings}
                      onPropertyClick={(listing) => navigate(`/property/${listing.id}`)}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground mt-2">
                    Map shows properties with available location data. Colors indicate signal strength.
                  </p>
                </CardContent>
              </Card>
            );
          }

          if (viewMode === "table") {
            return (
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="min-w-[150px]">Address</TableHead>
                        <TableHead className="min-w-[100px]">Town</TableHead>
                        <TableHead className="text-right min-w-[80px]">Price</TableHead>
                        <TableHead className="text-right min-w-[70px]">Sqft</TableHead>
                        <TableHead className="text-right min-w-[70px]">$/sqft</TableHead>
                        <TableHead className="text-right min-w-[80px]">Lot</TableHead>
                        <TableHead className="text-right min-w-[50px]">DOM</TableHead>
                        <TableHead className="min-w-[70px]">Rating</TableHead>
                        <TableHead className="text-right min-w-[80px]">Profit</TableHead>
                        <TableHead className="w-10"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                    {displayListings.map((listing) => (
                      <TableRow 
                        key={listing.id}
                        className="hover-elevate"
                        data-testid={`row-listing-${listing.id}`}
                      >
                        <TableCell className="font-medium max-w-[200px] truncate">
                          <Link href={`/property/${listing.id}`} className="hover:underline">
                            {listing.address}
                          </Link>
                        </TableCell>
                        <TableCell>{listing.town}</TableCell>
                        <TableCell className="text-right font-medium">{formatPrice(listing.price)}</TableCell>
                        <TableCell className="text-right">
                          {listing.sqft ? listing.sqft.toLocaleString() : '—'}
                        </TableCell>
                        <TableCell className="text-right">
                          {listing.sqft && listing.price ? `$${Math.round(listing.price / listing.sqft)}` : '—'}
                        </TableCell>
                        <TableCell className="text-right">{listing.lotSize || '—'}</TableCell>
                        <TableCell className="text-right">{listing.daysOnMarket ?? '—'}</TableCell>
                        <TableCell>
                          <Badge 
                            variant={listing.signalStrength === "high" ? "default" : "secondary"}
                            className="text-xs"
                          >
                            {listing.signalStrength === "high" ? "Prime" : listing.signalStrength === "medium" ? "Good" : "Watch"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          {listing.profitPotential !== undefined
                            ? listing.profitPotential > 0
                              ? <span className="font-medium text-green-600 dark:text-green-400">+{formatPrice(listing.profitPotential)}</span>
                              : <span className="text-xs text-muted-foreground">Not viable</span>
                            : '—'}
                        </TableCell>
                        <TableCell>
                          <a 
                            href={listing.listingUrl} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Button variant="ghost" size="icon" data-testid={`button-open-listing-${listing.id}`}>
                              <ExternalLink className="h-4 w-4" />
                            </Button>
                          </a>
                        </TableCell>
                      </TableRow>
                    ))}
                    </TableBody>
                  </Table>
                </div>
              </Card>
            );
          }
          
          return (
            <div
              className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6"
              data-testid="listings-container"
            >
              {displayListings.map((listing) => (
                <PropertyCard key={listing.id} listing={listing} />
              ))}
            </div>
          );
        })()}
      </div>

      {/* Footer */}
      <footer className="border-t border-border mt-8 sm:mt-12 py-4 sm:py-6">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 text-center text-xs sm:text-sm text-muted-foreground">
          <p>Manetta Listing Tracker</p>
          <p className="mt-1">Teardown and investment opportunities in 14 premium NJ towns</p>
          <p className="mt-2">Created by Josh Beron</p>
        </div>
      </footer>

    </div>
  );
}
