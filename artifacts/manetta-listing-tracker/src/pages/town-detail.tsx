import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams, Link } from "wouter";
import { ArrowLeft, MapIcon, LayoutGrid, List, TrendingUp, Home, Ruler, Calendar, DollarSign, ExternalLink } from "lucide-react";
import { type ListingsResponse, type TownAnalytics, NJ_TOWNS, type NJTown } from "@shared/schema";
import { PropertyCard } from "@/components/property-card";
import { PropertyMap } from "@/components/property-map";
import { LoadingGrid } from "@/components/loading-skeleton";
import { EmptyState } from "@/components/empty-state";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/components/ui/toggle-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const formatPrice = (price: number) => {
  if (price >= 1000000) {
    return `$${(price / 1000000).toFixed(1)}M`;
  }
  return `$${(price / 1000).toFixed(0)}K`;
};

const formatLotSize = (sqft: number | undefined) => {
  if (!sqft) return "N/A";
  const acres = sqft / 43560;
  if (acres >= 1) return `${acres.toFixed(2)} acres`;
  return `${(sqft / 1000).toFixed(1)}K sqft`;
};

export default function TownDetail() {
  const params = useParams();
  const townName = decodeURIComponent(params.townName || "");
  const [viewMode, setViewMode] = useState<"grid" | "list" | "map">("grid");
  const [sortBy, setSortBy] = useState<string>("recommended");

  const isValidTown = NJ_TOWNS.includes(townName as NJTown);

  const { data, isLoading, error } = useQuery<ListingsResponse>({
    queryKey: ["/api/listings", townName, sortBy],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.append("towns[]", townName);
      if (sortBy !== "recommended") params.append("sortBy", sortBy);
      const response = await fetch(`/api/listings?${params.toString()}`);
      if (!response.ok) throw new Error("Failed to fetch listings");
      return response.json();
    },
    enabled: isValidTown,
  });

  const { data: analyticsData, isLoading: analyticsLoading } = useQuery<{ towns: TownAnalytics[] }>({
    queryKey: ["/api/analytics/towns", townName],
    queryFn: async () => {
      const response = await fetch("/api/analytics/towns");
      if (!response.ok) throw new Error("Failed to fetch analytics");
      return response.json();
    },
    enabled: isValidTown,
  });

  const townStats = analyticsData?.towns?.find(t => t.town === townName);

  if (!isValidTown) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="text-center space-y-4">
          <h2 className="text-xl font-semibold text-destructive">Town Not Found</h2>
          <p className="text-muted-foreground">"{townName}" is not a valid town.</p>
          <Link href="/">
            <Button data-testid="button-back-home">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Dashboard
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="text-center space-y-4">
          <h2 className="text-xl font-semibold text-destructive">Something went wrong</h2>
          <p className="text-muted-foreground">Unable to load {townName} listings.</p>
          <Button onClick={() => window.location.reload()} data-testid="button-retry">
            Retry
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-50 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 border-b">
        <div className="container mx-auto px-4 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link href="/">
              <Button variant="ghost" size="icon" data-testid="button-back">
                <ArrowLeft className="h-5 w-5" />
              </Button>
            </Link>
            <div>
              <h1 className="text-xl font-bold" data-testid="text-town-name">{townName}</h1>
              <p className="text-sm text-muted-foreground">Teardown Opportunities</p>
            </div>
          </div>
          <ThemeToggle />
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 space-y-6">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <TrendingUp className="h-5 w-5" />
              Town Statistics
            </CardTitle>
          </CardHeader>
          <CardContent>
            {analyticsLoading ? (
              <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <Skeleton key={i} className="h-16" />
                ))}
              </div>
            ) : townStats ? (
              <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Home className="h-3 w-3" />
                    Total Listings
                  </div>
                  <p className="text-lg font-semibold" data-testid="stat-total-listings">
                    {townStats.totalListings}
                  </p>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <TrendingUp className="h-3 w-3" />
                    Available Listings
                  </div>
                  <div className="text-lg font-semibold flex items-center gap-2" data-testid="stat-teardowns">
                    <Badge variant={(townStats as { availableListings?: number }).availableListings && (townStats as { availableListings?: number }).availableListings! > 0 ? "default" : "secondary"}>
                      {(townStats as { availableListings?: number }).availableListings ?? data?.listings?.length ?? 0}
                    </Badge>
                    {townStats.teardownOpportunities > ((townStats as { availableListings?: number }).availableListings ?? 0) && (
                      <span className="text-xs text-muted-foreground">
                        (of {townStats.teardownOpportunities} potential)
                      </span>
                    )}
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <DollarSign className="h-3 w-3" />
                    Avg Price
                  </div>
                  <p className="text-lg font-semibold" data-testid="stat-avg-price">
                    {formatPrice(townStats.avgPrice)}
                  </p>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <DollarSign className="h-3 w-3" />
                    Avg $/sqft
                  </div>
                  <p className="text-lg font-semibold" data-testid="stat-avg-psf">
                    ${townStats.avgPricePerSqft}
                  </p>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Ruler className="h-3 w-3" />
                    Avg Lot Size
                  </div>
                  <p className="text-lg font-semibold" data-testid="stat-avg-lot">
                    {formatLotSize(townStats.avgLotSize)}
                  </p>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <DollarSign className="h-3 w-3" />
                    Price Range
                  </div>
                  <p className="text-sm font-semibold" data-testid="stat-price-range">
                    {formatPrice(townStats.priceRange.min)} - {formatPrice(townStats.priceRange.max)}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-muted-foreground">No statistics available</p>
            )}

            {townStats?.recentSales && townStats.recentSales.length > 0 && (
              <div className="mt-6 pt-4 border-t">
                <h4 className="text-sm font-medium mb-3 flex items-center gap-2">
                  <Calendar className="h-4 w-4" />
                  Recent Listings
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {townStats.recentSales.slice(0, 6).map((sale, i) => (
                    <a 
                      key={i} 
                      href={sale.url || `https://www.redfin.com/NJ/${townName?.toLowerCase().replace(/\s+/g, '-')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm p-2 bg-muted/30 rounded-md hover-elevate flex items-center justify-between gap-2"
                      data-testid={`link-recent-sale-${i}`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-muted-foreground truncate">{sale.address}</p>
                        <p className="font-medium">{formatPrice(sale.price)}</p>
                      </div>
                      <ExternalLink className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-wrap">
            {data && (
              <span className="text-sm text-muted-foreground" data-testid="text-results-count">
                {data.listings.length} teardown opportunities in {townName}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            <Select value={sortBy} onValueChange={setSortBy}>
              <SelectTrigger className="w-[140px] sm:w-[180px]" data-testid="select-sort">
                <SelectValue placeholder="Sort by" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="recommended">Recommended</SelectItem>
                <SelectItem value="newest">Newest Listed</SelectItem>
                <SelectItem value="price-asc">Price: Low to High</SelectItem>
                <SelectItem value="price-desc">Price: High to Low</SelectItem>
                <SelectItem value="price-sqft">Best $/sqft</SelectItem>
                <SelectItem value="lot-size">Largest Lot</SelectItem>
                <SelectItem value="days-on-market">Days on Market</SelectItem>
              </SelectContent>
            </Select>

            <ToggleGroup
              type="single"
              value={viewMode}
              onValueChange={(value) => value && setViewMode(value as "grid" | "list" | "map")}
            >
              <ToggleGroupItem value="grid" aria-label="Grid view" data-testid="button-view-grid">
                <LayoutGrid className="h-4 w-4" />
              </ToggleGroupItem>
              <ToggleGroupItem value="list" aria-label="List view" data-testid="button-view-list">
                <List className="h-4 w-4" />
              </ToggleGroupItem>
              <ToggleGroupItem value="map" aria-label="Map view" data-testid="button-view-map">
                <MapIcon className="h-4 w-4" />
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>

        {isLoading ? (
          <LoadingGrid />
        ) : data?.listings.length === 0 ? (
          <EmptyState hasFilters={false} onClearFilters={() => {}} />
        ) : viewMode === "map" ? (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-lg flex items-center gap-2">
                <MapIcon className="h-5 w-5" />
                {townName} Properties
              </CardTitle>
            </CardHeader>
            <CardContent>
              <PropertyMap listings={data?.listings || []} />
            </CardContent>
          </Card>
        ) : (
          <div className={viewMode === "grid" 
            ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" 
            : "space-y-4"
          }>
            {data?.listings.map((listing) => (
              <PropertyCard 
                key={listing.id} 
                listing={listing}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
