import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { Building2, TrendingUp, ExternalLink, ArrowLeft, LayoutGrid, Table2, ChevronDown, ChevronRight, HardHat, Sparkles, RefreshCw, Maximize2, Download, X } from "lucide-react";
import { type ListingsResponse, type TownAnalyticsResponse, type BigProject } from "@shared/schema";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/components/ui/toggle-group";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

const formatPrice = (price: number) => {
  if (price >= 1000000) {
    return `$${(price / 1000000).toFixed(1)}M`;
  }
  return `$${(price / 1000).toFixed(0)}K`;
};

const formatUseGroup = (useGroup: string | null | undefined): string => {
  if (!useGroup) return "";
  const abbreviations: Record<string, string> = {
    "International Residential Code": "Residential",
    "Business Uses": "Business",
    "Lecture halls, Art Galleries, Churches, etc.": "Assembly",
    "Accessory buildings and miscellaneous structures": "Accessory",
    "Mercantile Uses": "Mercantile",
    "Factory and Industrial Uses": "Industrial",
    "Storage Uses": "Storage",
    "Educational Uses": "Educational",
    "Institutional Uses": "Institutional",
  };
  return abbreviations[useGroup] || (useGroup.length > 20 ? useGroup.slice(0, 18) + "..." : useGroup);
};

interface TownSoldData {
  town: string;
  totalSold: number;
  avgPrice: number;
  avgPricePerSqft: number;
  avgLotSize: number;
  recentSales: { address: string; price: number; soldDate: string; sqft?: number; url?: string }[];
}

interface SoldAnalyticsResponse {
  towns: TownSoldData[];
  lastUpdated: string;
}

interface ProjectsResponse {
  projects: BigProject[];
}

interface ProjectsSummary {
  summary: { town: string; projectCount: number; totalValue: number; investmentRating: string | null }[];
}

interface InvestmentAnalysis {
  analysis: string;
  investmentRating: string;
  keyFactors: string[];
}

export default function TownInsights() {
  const [insightsView, setInsightsView] = useState<"for-sale" | "sold" | "projects">("for-sale");
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [expandedTown, setExpandedTown] = useState<string | null>(null);
  const [selectedProjectTown, setSelectedProjectTown] = useState<string | null>(null);
  const [syncingTown, setSyncingTown] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [generatingRatings, setGeneratingRatings] = useState(false);
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const handleExportCSV = (town?: string) => {
    const url = town 
      ? `/api/projects/export?town=${encodeURIComponent(town)}`
      : `/api/projects/export`;
    window.open(url, "_blank");
  };

  const handleGenerateAllRatings = async () => {
    setGeneratingRatings(true);
    try {
      await apiRequest("POST", "/api/towns/generate-all-ratings");
      toast({ title: "Generating ratings", description: "Investment ratings are being generated for all towns. Refresh in a moment." });
    } catch (error) {
      toast({ title: "Error", description: "Failed to start rating generation", variant: "destructive" });
    } finally {
      setGeneratingRatings(false);
    }
  };

  const toggleExpanded = (townName: string) => {
    setExpandedTown(expandedTown === townName ? null : townName);
  };

  // Reset expanded state when switching between views
  useEffect(() => {
    setExpandedTown(null);
  }, [insightsView, viewMode]);

  const { data: listingsData } = useQuery<ListingsResponse>({
    queryKey: ["/api/listings"],
    queryFn: async () => {
      const response = await fetch("/api/listings");
      if (!response.ok) throw new Error("Failed to fetch listings");
      return response.json();
    },
  });

  // For Sale analytics - only fetch when in "for-sale" view
  const { data: analyticsData, isLoading: analyticsLoading } = useQuery<TownAnalyticsResponse>({
    queryKey: ["/api/analytics/towns"],
    queryFn: async () => {
      const response = await fetch("/api/analytics/towns");
      if (!response.ok) throw new Error("Failed to fetch analytics");
      return response.json();
    },
    staleTime: 5 * 60 * 1000,
    enabled: insightsView === "for-sale",
  });

  // Sold analytics - only fetch when in "sold" view
  const { data: soldData, isLoading: soldLoading } = useQuery<SoldAnalyticsResponse>({
    queryKey: ["/api/analytics/sold"],
    queryFn: async () => {
      const response = await fetch("/api/analytics/sold");
      if (!response.ok) throw new Error("Failed to fetch sold analytics");
      return response.json();
    },
    staleTime: 5 * 60 * 1000,
    enabled: insightsView === "sold",
  });

  // Projects summary - only fetch when in "projects" view
  const { data: projectsSummary, isLoading: projectsLoading } = useQuery<ProjectsSummary>({
    queryKey: ["/api/projects/summary"],
    queryFn: async () => {
      const response = await fetch("/api/projects/summary");
      if (!response.ok) throw new Error("Failed to fetch projects summary");
      return response.json();
    },
    staleTime: 5 * 60 * 1000,
    enabled: insightsView === "projects",
  });

  // Town-specific projects - only fetch when a town is selected
  const { data: townProjects, isLoading: townProjectsLoading } = useQuery<ProjectsResponse>({
    queryKey: ["/api/projects", selectedProjectTown],
    queryFn: async () => {
      const response = await fetch(`/api/projects?town=${encodeURIComponent(selectedProjectTown!)}`);
      if (!response.ok) throw new Error("Failed to fetch town projects");
      return response.json();
    },
    staleTime: 5 * 60 * 1000,
    enabled: !!selectedProjectTown && insightsView === "projects",
  });

  // Town investment analysis - only fetch when a town is selected
  const { data: investmentAnalysis, isLoading: analysisLoading } = useQuery<InvestmentAnalysis>({
    queryKey: ["/api/towns", selectedProjectTown, "investment-analysis"],
    queryFn: async () => {
      const response = await fetch(`/api/towns/${encodeURIComponent(selectedProjectTown!)}/investment-analysis`);
      if (!response.ok) throw new Error("Failed to fetch investment analysis");
      return response.json();
    },
    staleTime: 30 * 60 * 1000, // Cache for 30 minutes
    enabled: !!selectedProjectTown && insightsView === "projects",
  });

  // Town listings (teardowns for sale) - only fetch when a town is selected in projects view
  const { data: townListingsData, isLoading: townListingsLoading } = useQuery<ListingsResponse>({
    queryKey: ["/api/listings", "town", selectedProjectTown],
    queryFn: async () => {
      const response = await fetch(`/api/listings?towns[]=${encodeURIComponent(selectedProjectTown!)}`);
      if (!response.ok) throw new Error("Failed to fetch town listings");
      return response.json();
    },
    staleTime: 5 * 60 * 1000,
    enabled: !!selectedProjectTown && insightsView === "projects",
  });

  const handleSyncProjects = async (town: string) => {
    setSyncingTown(town);
    try {
      await apiRequest("POST", `/api/projects/sync/${encodeURIComponent(town)}`);
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects/summary"] });
      toast({ title: "Projects synced", description: `Updated development projects for ${town}` });
    } catch (error) {
      toast({ title: "Sync failed", description: "Could not sync projects", variant: "destructive" });
    } finally {
      setSyncingTown(null);
    }
  };

  const totalListings = listingsData?.total || 0;
  const totalTowns = insightsView === "for-sale" 
    ? (analyticsData?.towns?.length || 0)
    : insightsView === "sold"
    ? (soldData?.towns?.length || 0)
    : (projectsSummary?.summary?.length || 0);
  const highSignalCount = listingsData?.listings?.filter(l => l.signalStrength === "high").length || 0;
  const totalSoldCount = soldData?.towns?.reduce((sum, t) => sum + t.totalSold, 0) || 0;
  const totalProjects = projectsSummary?.summary?.reduce((sum, t) => sum + t.projectCount, 0) || 0;
  const totalProjectValue = projectsSummary?.summary?.reduce((sum, t) => sum + t.totalValue, 0) || 0;

  const isLoading = insightsView === "for-sale" ? analyticsLoading : insightsView === "sold" ? soldLoading : projectsLoading;

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-background/95 backdrop-blur-sm border-b border-border">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Link href="/">
              <span className="font-semibold text-base sm:text-lg truncate cursor-pointer hover:opacity-80" data-testid="link-home">
                Market Insights
              </span>
            </Link>
          </div>
          
          <div className="flex items-center gap-2">
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <div className="bg-gradient-to-br from-primary/5 via-background to-primary/10 border-b">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-6 sm:py-8">
          <h1 className="text-xl sm:text-3xl font-bold mb-2">
            {insightsView === "for-sale" 
              ? `Market Insights Across ${totalTowns} NJ Towns`
              : insightsView === "sold"
              ? `Recently Sold in ${totalTowns} NJ Towns`
              : `Development Projects Across ${totalTowns} NJ Towns`}
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground mb-4 sm:mb-6">
            {insightsView === "for-sale"
              ? "Compare pricing trends and listings across NJ towns"
              : insightsView === "sold"
              ? "View recently sold properties across NJ towns"
              : "Track major construction and development activity with AI-powered investment insights"}
          </p>
          
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-4">
            <Card className="bg-card/50">
              <CardContent className="p-4">
                <div className="text-2xl font-bold">{totalTowns}</div>
                <div className="text-sm text-muted-foreground">Towns Tracked</div>
              </CardContent>
            </Card>
            <Card className="bg-card/50">
              <CardContent className="p-4">
                <div className="text-2xl font-bold">
                  {insightsView === "for-sale" ? totalListings : insightsView === "sold" ? totalSoldCount : totalProjects}
                </div>
                <div className="text-sm text-muted-foreground">
                  {insightsView === "for-sale" ? "Active Listings" : insightsView === "sold" ? "Recently Sold" : "Projects"}
                </div>
              </CardContent>
            </Card>
            <Card className="bg-card/50">
              <CardContent className="p-4">
                {insightsView === "for-sale" ? (
                  <>
                    <div className="text-2xl font-bold">{highSignalCount}</div>
                    <div className="text-sm text-muted-foreground">High Priority</div>
                  </>
                ) : insightsView === "sold" ? (
                  <>
                    <div className="text-2xl font-bold">
                      {soldData?.towns && soldData.towns.length > 0
                        ? formatPrice(Math.round(soldData.towns.reduce((sum, t) => sum + t.avgPrice, 0) / soldData.towns.length))
                        : "—"}
                    </div>
                    <div className="text-sm text-muted-foreground">Avg Sale Price</div>
                  </>
                ) : (
                  <>
                    <div className="text-2xl font-bold">{formatPrice(totalProjectValue)}</div>
                    <div className="text-sm text-muted-foreground">Total Value</div>
                  </>
                )}
              </CardContent>
            </Card>
            <Card className="bg-card/50">
              <CardContent className="p-4">
                <div className="text-2xl font-bold">
                  {insightsView === "projects" 
                    ? (totalProjects > 0 ? formatPrice(Math.round(totalProjectValue / totalProjects)) : "—")
                    : (insightsView === "for-sale" ? analyticsData?.lastUpdated : soldData?.lastUpdated)
                    ? new Date((insightsView === "for-sale" ? analyticsData?.lastUpdated : soldData?.lastUpdated) || "").toLocaleDateString()
                    : "—"}
                </div>
                <div className="text-sm text-muted-foreground">
                  {insightsView === "projects" ? "Avg Project" : "Last Updated"}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6">
        {/* Toggle and Title */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4 sm:mb-6">
          <h2 className="text-lg sm:text-xl font-semibold flex items-center gap-2">
            {insightsView === "for-sale" ? (
              <>
                <Building2 className="h-5 w-5" />
                <span className="hidden sm:inline">Active Listings by Town</span>
                <span className="sm:hidden">For Sale</span>
              </>
            ) : insightsView === "sold" ? (
              <>
                <TrendingUp className="h-5 w-5" />
                <span className="hidden sm:inline">Recently Sold by Town</span>
                <span className="sm:hidden">Sold</span>
              </>
            ) : (
              <>
                <HardHat className="h-5 w-5" />
                <span className="hidden sm:inline">Development Projects by Town</span>
                <span className="sm:hidden">Projects</span>
              </>
            )}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <ToggleGroup
              type="single"
              value={viewMode}
              onValueChange={(value) => value && setViewMode(value as "cards" | "table")}
              size="lg"
            >
              <ToggleGroupItem value="cards" data-testid="toggle-view-cards" aria-label="Card view">
                <LayoutGrid className="h-4 w-4" />
              </ToggleGroupItem>
              <ToggleGroupItem value="table" data-testid="toggle-view-table" aria-label="Table view">
                <Table2 className="h-4 w-4" />
              </ToggleGroupItem>
            </ToggleGroup>
            <ToggleGroup
              type="single"
              value={insightsView}
              onValueChange={(value) => value && setInsightsView(value as "for-sale" | "sold" | "projects")}
              size="lg"
            >
              <ToggleGroupItem value="for-sale" data-testid="toggle-for-sale" className="text-xs sm:text-sm">
                <span className="hidden sm:inline">For Sale</span>
                <span className="sm:hidden">Sale</span>
              </ToggleGroupItem>
              <ToggleGroupItem value="sold" data-testid="toggle-sold" className="text-xs sm:text-sm">
                <span className="hidden sm:inline">Recently Sold</span>
                <span className="sm:hidden">Sold</span>
              </ToggleGroupItem>
              <ToggleGroupItem value="projects" data-testid="toggle-projects" className="text-xs sm:text-sm">
                <HardHat className="h-3 w-3 mr-1" />
                <span className="hidden sm:inline">Projects</span>
                <span className="sm:hidden">Dev</span>
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>

        {/* Content Area */}
        {isLoading ? (
          viewMode === "table" ? (
            <Skeleton className="h-96 w-full" />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
                <Skeleton key={i} className="h-48" />
              ))}
            </div>
          )
        ) : viewMode === "table" && insightsView === "for-sale" && analyticsData?.towns ? (
          /* For Sale Table View */
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8"></TableHead>
                    <TableHead className="min-w-[100px]">Town</TableHead>
                    <TableHead className="text-right min-w-[70px]">Active</TableHead>
                    <TableHead className="text-right min-w-[80px]">Avg Price</TableHead>
                    <TableHead className="text-right min-w-[70px]">$/sqft</TableHead>
                    <TableHead className="text-right min-w-[70px]">Lot</TableHead>
                    <TableHead className="text-right min-w-[60px]">High</TableHead>
                    <TableHead className="w-10"></TableHead>
                  </TableRow>
                </TableHeader>
              <TableBody>
                {analyticsData.towns.map((town) => {
                  const townListings = listingsData?.listings.filter(l => l.town === town.town) || [];
                  const highPriority = townListings.filter(l => l.signalStrength === "high").length;
                  const isExpanded = expandedTown === town.town;
                  return (
                    <>
                      <TableRow 
                        key={town.town} 
                        className="cursor-pointer hover-elevate"
                        onClick={() => toggleExpanded(town.town)}
                        data-testid={`row-town-${town.town.toLowerCase().replace(/\s+/g, '-')}`}
                      >
                        <TableCell className="w-8">
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                          )}
                        </TableCell>
                        <TableCell className="font-medium">{town.town}</TableCell>
                        <TableCell className="text-right">{townListings.length}</TableCell>
                        <TableCell className="text-right">{formatPrice(town.avgPrice)}</TableCell>
                        <TableCell className="text-right">{town.avgPricePerSqft > 0 ? `$${town.avgPricePerSqft}` : '—'}</TableCell>
                        <TableCell className="text-right">{town.avgLotSize} acres</TableCell>
                        <TableCell className="text-right">
                          {highPriority > 0 ? (
                            <Badge variant="default" className="text-xs">{highPriority}</Badge>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="w-10">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={(e) => {
                              e.stopPropagation();
                              setLocation(`/town/${encodeURIComponent(town.town)}`);
                            }}
                            data-testid={`button-goto-${town.town.toLowerCase().replace(/\s+/g, '-')}`}
                          >
                            <ExternalLink className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                      {isExpanded && townListings.length > 0 && (
                        <TableRow key={`${town.town}-expanded`} className="bg-muted/30">
                          <TableCell colSpan={8} className="p-4">
                            <div className="space-y-2">
                              <div className="text-sm font-medium mb-3">Listings in {town.town}</div>
                              <div className="grid gap-2">
                                {townListings.slice(0, 10).map((listing, idx) => (
                                  <a
                                    key={idx}
                                    href={listing.listingUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex items-center justify-between p-2 rounded-md bg-background hover-elevate text-sm"
                                    data-testid={`listing-row-${town.town.toLowerCase().replace(/\s+/g, '-')}-${idx}`}
                                  >
                                    <div className="flex items-center gap-3">
                                      <Badge 
                                        variant={listing.signalStrength === "high" ? "default" : "secondary"} 
                                        className="text-xs"
                                      >
                                        {listing.signalStrength}
                                      </Badge>
                                      <span className="font-medium">{listing.address}</span>
                                    </div>
                                    <div className="flex items-center gap-4 text-muted-foreground">
                                      <span>{formatPrice(listing.price)}</span>
                                      {listing.sqft && <span>{listing.sqft.toLocaleString()} sqft</span>}
                                      {listing.lotSize && <span>{listing.lotSize}</span>}
                                      <ExternalLink className="h-3 w-3" />
                                    </div>
                                  </a>
                                ))}
                                {townListings.length > 10 && (
                                  <div className="text-sm text-muted-foreground text-center pt-2">
                                    +{townListings.length - 10} more listings
                                  </div>
                                )}
                              </div>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                      {isExpanded && townListings.length === 0 && (
                        <TableRow key={`${town.town}-expanded-empty`} className="bg-muted/30">
                          <TableCell colSpan={8} className="p-4 text-center text-muted-foreground">
                            No listings currently available in {town.town}
                          </TableCell>
                        </TableRow>
                      )}
                    </>
                  );
                })}
              </TableBody>
              </Table>
            </div>
          </Card>
        ) : viewMode === "table" && insightsView === "sold" && soldData?.towns ? (
          /* Sold Table View */
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8"></TableHead>
                    <TableHead className="min-w-[100px]">Town</TableHead>
                    <TableHead className="text-right min-w-[70px]">Sold</TableHead>
                    <TableHead className="text-right min-w-[80px]">Avg Price</TableHead>
                    <TableHead className="text-right min-w-[70px]">$/sqft</TableHead>
                    <TableHead className="text-right min-w-[70px]">Lot</TableHead>
                    <TableHead className="w-10"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                {soldData.towns.map((town) => {
                  const isExpanded = expandedTown === town.town;
                  return (
                    <>
                      <TableRow 
                        key={town.town} 
                        className="cursor-pointer hover-elevate"
                        onClick={() => toggleExpanded(town.town)}
                        data-testid={`row-town-sold-${town.town.toLowerCase().replace(/\s+/g, '-')}`}
                      >
                        <TableCell className="w-8">
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                          )}
                        </TableCell>
                        <TableCell className="font-medium">{town.town}</TableCell>
                        <TableCell className="text-right">{town.totalSold}</TableCell>
                        <TableCell className="text-right">{formatPrice(town.avgPrice)}</TableCell>
                        <TableCell className="text-right">{town.avgPricePerSqft > 0 ? `$${town.avgPricePerSqft}` : '—'}</TableCell>
                        <TableCell className="text-right">{town.avgLotSize} acres</TableCell>
                        <TableCell className="w-10">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={(e) => {
                              e.stopPropagation();
                              setLocation(`/town/${encodeURIComponent(town.town)}`);
                            }}
                            data-testid={`button-goto-sold-${town.town.toLowerCase().replace(/\s+/g, '-')}`}
                          >
                            <ExternalLink className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                      {isExpanded && town.recentSales.length > 0 && (
                        <TableRow key={`${town.town}-expanded`} className="bg-muted/30">
                          <TableCell colSpan={7} className="p-4">
                            <div className="space-y-2">
                              <div className="text-sm font-medium mb-3">Recent Sales in {town.town}</div>
                              <div className="grid gap-2">
                                {town.recentSales.map((sale, idx) => (
                                  <a
                                    key={idx}
                                    href={sale.url || `https://www.redfin.com/NJ/${town.town.toLowerCase().replace(/\s+/g, '-')}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex items-center justify-between p-2 rounded-md bg-background hover-elevate text-sm"
                                    data-testid={`sale-row-${town.town.toLowerCase().replace(/\s+/g, '-')}-${idx}`}
                                  >
                                    <div className="flex items-center gap-3">
                                      <Badge variant="secondary" className="text-xs">
                                        {sale.soldDate}
                                      </Badge>
                                      <span className="font-medium">{sale.address}</span>
                                    </div>
                                    <div className="flex items-center gap-4 text-muted-foreground">
                                      <span>{formatPrice(sale.price)}</span>
                                      {sale.sqft && <span>{sale.sqft.toLocaleString()} sqft</span>}
                                      <ExternalLink className="h-3 w-3" />
                                    </div>
                                  </a>
                                ))}
                              </div>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                      {isExpanded && town.recentSales.length === 0 && (
                        <TableRow key={`${town.town}-expanded-empty`} className="bg-muted/30">
                          <TableCell colSpan={7} className="p-4 text-center text-muted-foreground">
                            No recent sales data available for {town.town}
                          </TableCell>
                        </TableRow>
                      )}
                    </>
                  );
                })}
                </TableBody>
              </Table>
            </div>
          </Card>
        ) : insightsView === "for-sale" && analyticsData?.towns ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {analyticsData.towns.map((town) => {
              const townListings = listingsData?.listings.filter(l => l.town === town.town) || [];
              return (
                <Card 
                  key={town.town}
                  className="hover-elevate cursor-pointer h-full" 
                  onClick={() => setLocation(`/town/${encodeURIComponent(town.town)}`)}
                  data-testid={`card-town-analytics-${town.town.toLowerCase().replace(/\s+/g, '-')}`}
                >
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {town.town}
                        <ExternalLink className="h-3 w-3 text-muted-foreground" />
                      </div>
                      <Badge variant={townListings.length > 0 ? "default" : "secondary"} className="text-xs">
                        {townListings.length} for sale
                      </Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-2 gap-3 text-sm text-muted-foreground mb-4">
                      <div>
                        <span className="block text-xs">Available</span>
                        <span className="font-medium text-foreground">{townListings.length}</span>
                      </div>
                      <div>
                        <span className="block text-xs">Avg Price</span>
                        <span className="font-medium text-foreground">{formatPrice(town.avgPrice)}</span>
                      </div>
                      <div>
                        <span className="block text-xs">Avg $/sqft</span>
                        <span className="font-medium text-foreground">{town.avgPricePerSqft > 0 ? `$${town.avgPricePerSqft}` : '—'}</span>
                      </div>
                      <div>
                        <span className="block text-xs">Avg Lot</span>
                        <span className="font-medium text-foreground">{town.avgLotSize} acres</span>
                      </div>
                    </div>
                    
                    {townListings.length > 0 && (
                      <div className="pt-3 border-t border-border">
                        <span className="text-xs text-muted-foreground flex items-center gap-1 mb-2">
                          <Building2 className="h-3 w-3" /> For Sale Now
                        </span>
                        <div className="space-y-1">
                          {townListings.slice(0, 3).map((listing, idx) => (
                            <a
                              key={idx}
                              href={listing.listingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="flex items-center justify-between text-xs hover-elevate rounded-md p-1 -mx-1"
                              data-testid={`link-listing-${town.town.toLowerCase().replace(/\s+/g, '-')}-${idx}`}
                            >
                              <span className="text-muted-foreground truncate flex-1">{listing.address}</span>
                              <span className="font-medium text-foreground ml-2 flex items-center gap-1">
                                {formatPrice(listing.price)}
                                <ExternalLink className="h-3 w-3 text-muted-foreground" />
                              </span>
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : insightsView === "sold" && soldData?.towns ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {soldData.towns.map((town) => (
              <Card 
                key={town.town}
                className="hover-elevate cursor-pointer h-full" 
                onClick={() => setLocation(`/town/${encodeURIComponent(town.town)}`)}
                data-testid={`card-town-sold-${town.town.toLowerCase().replace(/\s+/g, '-')}`}
              >
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {town.town}
                      <ExternalLink className="h-3 w-3 text-muted-foreground" />
                    </div>
                    <Badge variant="secondary" className="text-xs">
                      {town.totalSold} sold
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-2 gap-3 text-sm text-muted-foreground mb-4">
                    <div>
                      <span className="block text-xs">Recently Sold</span>
                      <span className="font-medium text-foreground">{town.totalSold}</span>
                    </div>
                    <div>
                      <span className="block text-xs">Avg Sale Price</span>
                      <span className="font-medium text-foreground">{formatPrice(town.avgPrice)}</span>
                    </div>
                    <div>
                      <span className="block text-xs">Avg $/sqft</span>
                      <span className="font-medium text-foreground">{town.avgPricePerSqft > 0 ? `$${town.avgPricePerSqft}` : '—'}</span>
                    </div>
                    <div>
                      <span className="block text-xs">Avg Lot</span>
                      <span className="font-medium text-foreground">{town.avgLotSize} acres</span>
                    </div>
                  </div>
                  
                  {town.recentSales.length > 0 && (
                    <div className="pt-3 border-t border-border">
                      <span className="text-xs text-muted-foreground flex items-center gap-1 mb-2">
                        <TrendingUp className="h-3 w-3" /> Recently Sold
                      </span>
                      <div className="space-y-1">
                        {town.recentSales.slice(0, 3).map((sale, idx) => (
                          <a
                            key={idx}
                            href={sale.url || `https://www.redfin.com/NJ/${town.town.toLowerCase().replace(/\s+/g, '-')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="flex items-center justify-between text-xs hover-elevate rounded-md p-1 -mx-1"
                            data-testid={`link-sale-${town.town.toLowerCase().replace(/\s+/g, '-')}-${idx}`}
                          >
                            <span className="text-muted-foreground truncate flex-1">{sale.address}</span>
                            <span className="font-medium text-foreground ml-2 flex items-center gap-1">
                              {formatPrice(sale.price)}
                              <ExternalLink className="h-3 w-3 text-muted-foreground" />
                            </span>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        ) : insightsView === "projects" && projectsSummary?.summary ? (
          /* Projects View */
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Town List */}
            <div className="lg:col-span-1">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Building2 className="h-4 w-4" />
                    Select Town
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-2">
                  <div className="space-y-1 max-h-[400px] overflow-y-auto">
                    {projectsSummary.summary.map((town) => {
                      const ratingColor = 
                        town.investmentRating === "Strong Buy" ? "bg-green-500" :
                        town.investmentRating === "Buy" ? "bg-emerald-400" :
                        town.investmentRating === "Hold" ? "bg-yellow-500" :
                        town.investmentRating === "Avoid" ? "bg-red-500" :
                        "bg-muted-foreground/30";
                      const ratingLabel = 
                        town.investmentRating === "Strong Buy" ? "Strong" :
                        town.investmentRating === "Buy" ? "Good" :
                        town.investmentRating === "Hold" ? "Neutral" :
                        town.investmentRating === "Avoid" ? "Avoid" :
                        null;
                      
                      return (
                        <div
                          key={town.town}
                          className={`flex items-center justify-between p-2 rounded-md cursor-pointer hover-elevate ${
                            selectedProjectTown === town.town ? "bg-primary/10 border border-primary/20" : ""
                          }`}
                          onClick={() => setSelectedProjectTown(town.town)}
                          data-testid={`project-town-${town.town.toLowerCase().replace(/\s+/g, '-')}`}
                        >
                          <div className="flex items-center gap-2">
                            <div 
                              className={`w-2.5 h-2.5 rounded-full ${ratingColor}`}
                              title={town.investmentRating || "Not analyzed"}
                            />
                            <span className="font-medium text-sm">{town.town}</span>
                            {ratingLabel && (
                              <span className="text-xs text-muted-foreground hidden sm:inline">
                                ({ratingLabel})
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge variant="secondary" className="text-xs">
                              {town.projectCount}
                            </Badge>
                            {town.totalValue > 0 && (
                              <span className="text-xs text-muted-foreground hidden sm:inline">
                                {formatPrice(town.totalValue)}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Town Details and AI Analysis */}
            <div className="lg:col-span-2 space-y-4">
              {selectedProjectTown ? (
                <>
                  {/* AI Investment Analysis */}
                  <Card className="border-primary/20">
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-base flex items-center gap-2">
                          <Sparkles className="h-4 w-4 text-primary" />
                          AI Investment Analysis: {selectedProjectTown}
                        </CardTitle>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleSyncProjects(selectedProjectTown)}
                          disabled={syncingTown === selectedProjectTown}
                          data-testid="button-sync-projects"
                        >
                          <RefreshCw className={`h-3 w-3 mr-1 ${syncingTown === selectedProjectTown ? "animate-spin" : ""}`} />
                          <span className="hidden sm:inline">Sync Data</span>
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {analysisLoading ? (
                        <div className="space-y-2">
                          <Skeleton className="h-4 w-full" />
                          <Skeleton className="h-4 w-3/4" />
                          <Skeleton className="h-20 w-full" />
                        </div>
                      ) : investmentAnalysis ? (
                        <div className="space-y-4">
                          <div className="flex items-center gap-3">
                            <Badge
                              variant={
                                investmentAnalysis.investmentRating === "Strong Buy" ? "default" :
                                investmentAnalysis.investmentRating === "Buy" ? "secondary" :
                                investmentAnalysis.investmentRating === "Hold" ? "outline" : "destructive"
                              }
                              className="text-sm px-3 py-1"
                            >
                              {investmentAnalysis.investmentRating}
                            </Badge>
                          </div>
                          <p className="text-sm text-muted-foreground leading-relaxed">
                            {investmentAnalysis.analysis}
                          </p>
                          <div>
                            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Key Factors</span>
                            <ul className="mt-2 space-y-1">
                              {investmentAnalysis.keyFactors.map((factor, idx) => (
                                <li key={idx} className="text-sm flex items-start gap-2">
                                  <span className="text-primary mt-1">•</span>
                                  {factor}
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">No analysis available</p>
                      )}
                    </CardContent>
                  </Card>

                  {/* Teardowns For Sale */}
                  <Card>
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-base flex items-center gap-2">
                          <Building2 className="h-4 w-4" />
                          Teardowns For Sale
                        </CardTitle>
                        <Link href={`/town/${encodeURIComponent(selectedProjectTown)}`}>
                          <Button variant="outline" size="sm" data-testid="button-view-town-page">
                            <span className="hidden sm:inline mr-1">View</span> Town Page
                            <ExternalLink className="h-3 w-3 ml-1" />
                          </Button>
                        </Link>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {townListingsLoading ? (
                        <div className="space-y-2">
                          <Skeleton className="h-12 w-full" />
                          <Skeleton className="h-12 w-full" />
                        </div>
                      ) : townListingsData?.listings && townListingsData.listings.length > 0 ? (
                        <div className="space-y-2">
                          {townListingsData.listings.slice(0, 3).map((listing) => (
                            <a
                              key={listing.id}
                              href={listing.listingUrl || "#"}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block p-2.5 rounded-md border bg-card/50 hover-elevate"
                              data-testid={`teardown-listing-${listing.id}`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="font-medium text-sm truncate">{listing.address}</span>
                                    <ExternalLink className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                                  </div>
                                  <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground">
                                    <span className="font-medium text-foreground">{formatPrice(listing.price)}</span>
                                    {listing.sqft && <span>{listing.sqft.toLocaleString()} sqft</span>}
                                    {listing.lotSize && <span>{listing.lotSize}</span>}
                                  </div>
                                </div>
                                <Badge 
                                  variant={listing.signalStrength === "high" ? "default" : "secondary"}
                                  className="text-xs flex-shrink-0"
                                >
                                  {listing.signalStrength}
                                </Badge>
                              </div>
                            </a>
                          ))}
                          {townListingsData.listings.length > 3 && (
                            <Link href={`/town/${encodeURIComponent(selectedProjectTown)}`}>
                              <Button variant="ghost" size="sm" className="w-full mt-1" data-testid="button-view-more-listings">
                                View all {townListingsData.listings.length} listings
                                <ChevronRight className="h-3 w-3 ml-1" />
                              </Button>
                            </Link>
                          )}
                        </div>
                      ) : (
                        <div className="text-center py-4">
                          <p className="text-sm text-muted-foreground mb-2">No teardown opportunities in {selectedProjectTown}</p>
                          <Link href={`/town/${encodeURIComponent(selectedProjectTown)}`}>
                            <Button variant="outline" size="sm" data-testid="button-explore-town">
                              Explore Town
                              <ChevronRight className="h-3 w-3 ml-1" />
                            </Button>
                          </Link>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* Development Projects List */}
                  <Card>
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-base flex items-center gap-2">
                          <HardHat className="h-4 w-4" />
                          Development Projects
                        </CardTitle>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleExportCSV(selectedProjectTown || undefined)}
                            title="Export to CSV"
                            data-testid="button-export-town-csv"
                          >
                            <Download className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setIsFullscreen(true)}
                            title="Fullscreen"
                            data-testid="button-fullscreen"
                          >
                            <Maximize2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {townProjectsLoading ? (
                        <div className="space-y-2">
                          <Skeleton className="h-16 w-full" />
                          <Skeleton className="h-16 w-full" />
                        </div>
                      ) : townProjects?.projects && townProjects.projects.length > 0 ? (
                        <div className="space-y-3">
                          {townProjects.projects.map((project) => {
                            const baseUrl = "https://data.nj.gov/Reference-Data/NJ-Construction-Permit-Data/w9se-dmra/data";
                            const permitUrl = project.permitNumber 
                              ? `${baseUrl}?no_mobile=true&column.permitno=${encodeURIComponent(project.permitNumber)}`
                              : baseUrl;
                            
                            return (
                              <a
                                key={project.id}
                                href={permitUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block p-3 rounded-md border bg-card/50 hover-elevate cursor-pointer"
                                data-testid={`project-card-${project.id}`}
                              >
                                <div className="flex items-start justify-between gap-2 mb-2">
                                  <div className="flex items-center gap-2">
                                    <h4 className="font-medium text-sm">{project.title}</h4>
                                    <ExternalLink className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                                  </div>
                                  <div className="flex items-center gap-2 flex-shrink-0 flex-wrap justify-end">
                                    <Badge variant="outline" className="text-xs capitalize">
                                      {project.category}
                                    </Badge>
                                    {project.permitType && (
                                      <Badge variant="secondary" className="text-xs">
                                        {project.permitType}
                                      </Badge>
                                    )}
                                    <Badge
                                      variant={project.permitStatus === "Certificate" ? "default" : "outline"}
                                      className="text-xs"
                                    >
                                      {project.permitStatus || project.status?.replace(/_/g, " ")}
                                    </Badge>
                                  </div>
                                </div>
                                
                                {project.description && (
                                  <p className="text-xs text-muted-foreground mb-2">{project.description}</p>
                                )}
                                
                                {/* Key Details Grid */}
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2 text-xs">
                                  {project.estimatedValue && (
                                    <div className="bg-muted/50 rounded p-1.5">
                                      <span className="block text-muted-foreground">Est. Cost</span>
                                      <span className="font-medium">{formatPrice(project.estimatedValue)}</span>
                                    </div>
                                  )}
                                  {project.block && project.lot && (
                                    <div className="bg-muted/50 rounded p-1.5">
                                      <span className="block text-muted-foreground">Block/Lot</span>
                                      <span className="font-medium">{project.block}/{project.lot}</span>
                                    </div>
                                  )}
                                  {project.useGroup && (
                                    <div className="bg-muted/50 rounded p-1.5" title={project.useGroup}>
                                      <span className="block text-muted-foreground">Use Group</span>
                                      <span className="font-medium">{formatUseGroup(project.useGroup)}</span>
                                    </div>
                                  )}
                                  {project.totalFees && project.totalFees > 0 && (
                                    <div className="bg-muted/50 rounded p-1.5">
                                      <span className="block text-muted-foreground">Fees</span>
                                      <span className="font-medium">${project.totalFees.toLocaleString()}</span>
                                    </div>
                                  )}
                                </div>
                                
                                {/* Additional Info Row */}
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                  {project.permitNumber && (
                                    <span className="font-mono bg-muted/30 px-1 rounded">#{project.permitNumber}</span>
                                  )}
                                  {project.municipality && (
                                    <span>{project.municipality}</span>
                                  )}
                                  {project.county && (
                                    <span>{project.county} County</span>
                                  )}
                                  {project.units && project.units > 0 && <span>{project.units} units</span>}
                                  {project.sqft && project.sqft > 0 && <span>{project.sqft.toLocaleString()} sqft</span>}
                                  {project.sourcePublishedAt && (
                                    <span>Issued: {new Date(project.sourcePublishedAt).toLocaleDateString()}</span>
                                  )}
                                  {project.certDate && (
                                    <span>Certified: {new Date(project.certDate).toLocaleDateString()}</span>
                                  )}
                                </div>
                              </a>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="text-center py-8">
                          <HardHat className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                          <p className="text-sm text-muted-foreground">No development projects found</p>
                          <Button
                            variant="outline"
                            size="sm"
                            className="mt-3"
                            onClick={() => handleSyncProjects(selectedProjectTown)}
                            disabled={syncingTown === selectedProjectTown}
                          >
                            <RefreshCw className={`h-3 w-3 mr-1 ${syncingTown === selectedProjectTown ? "animate-spin" : ""}`} />
                            Fetch Projects
                          </Button>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </>
              ) : (
                <Card className="lg:col-span-2">
                  <CardContent className="flex flex-col items-center justify-center py-16">
                    <HardHat className="h-12 w-12 text-muted-foreground mb-4" />
                    <p className="text-muted-foreground text-center">
                      Select a town to view development projects<br />and AI investment analysis
                    </p>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        ) : (
          <div className="text-center py-12">
            <Building2 className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <p className="text-muted-foreground">No data available</p>
          </div>
        )}
      </div>

      {/* Fullscreen Dialog */}
      <Dialog open={isFullscreen} onOpenChange={setIsFullscreen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center justify-between gap-4">
              <DialogTitle className="flex items-center gap-2">
                <HardHat className="h-5 w-5" />
                {selectedProjectTown ? `${selectedProjectTown} Projects` : "Development Projects"}
              </DialogTitle>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleExportCSV(selectedProjectTown || undefined)}
                  data-testid="button-export-fullscreen-csv"
                >
                  <Download className="h-4 w-4 mr-2" />
                  Export CSV
                </Button>
              </div>
            </div>
          </DialogHeader>
          <div className="space-y-3 mt-4">
            {townProjects?.projects && townProjects.projects.length > 0 ? (
              townProjects.projects.map((project) => {
                const baseUrl = "https://data.nj.gov/Reference-Data/NJ-Construction-Permit-Data/w9se-dmra/data";
                const permitUrl = project.permitNumber 
                  ? `${baseUrl}?no_mobile=true&column.permitno=${encodeURIComponent(project.permitNumber)}`
                  : baseUrl;
                
                return (
                  <a
                    key={project.id}
                    href={permitUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block p-4 rounded-md border bg-card/50 hover-elevate cursor-pointer"
                    data-testid={`fullscreen-project-card-${project.id}`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2">
                        <h4 className="font-medium">{project.title}</h4>
                        <ExternalLink className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0 flex-wrap justify-end">
                        <Badge variant="outline" className="text-xs capitalize">
                          {project.category}
                        </Badge>
                        {project.permitType && (
                          <Badge variant="secondary" className="text-xs">
                            {project.permitType}
                          </Badge>
                        )}
                        <Badge
                          variant={project.permitStatus === "Certificate" ? "default" : "outline"}
                          className="text-xs"
                        >
                          {project.permitStatus || project.status?.replace(/_/g, " ")}
                        </Badge>
                      </div>
                    </div>
                    
                    {project.description && (
                      <p className="text-sm text-muted-foreground mb-3">{project.description}</p>
                    )}
                    
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2 text-sm">
                      {project.estimatedValue && (
                        <div className="bg-muted/50 rounded p-2">
                          <span className="block text-muted-foreground text-xs">Est. Cost</span>
                          <span className="font-medium">{formatPrice(project.estimatedValue)}</span>
                        </div>
                      )}
                      {project.block && project.lot && (
                        <div className="bg-muted/50 rounded p-2">
                          <span className="block text-muted-foreground text-xs">Block/Lot</span>
                          <span className="font-medium">{project.block}/{project.lot}</span>
                        </div>
                      )}
                      {project.useGroup && (
                        <div className="bg-muted/50 rounded p-2" title={project.useGroup}>
                          <span className="block text-muted-foreground text-xs">Use Group</span>
                          <span className="font-medium">{formatUseGroup(project.useGroup)}</span>
                        </div>
                      )}
                      {project.totalFees && project.totalFees > 0 && (
                        <div className="bg-muted/50 rounded p-2">
                          <span className="block text-muted-foreground text-xs">Fees</span>
                          <span className="font-medium">${project.totalFees.toLocaleString()}</span>
                        </div>
                      )}
                    </div>
                    
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      {project.permitNumber && (
                        <span className="font-mono bg-muted/30 px-1 rounded">#{project.permitNumber}</span>
                      )}
                      {project.municipality && <span>{project.municipality}</span>}
                      {project.county && <span>{project.county} County</span>}
                      {project.units && project.units > 0 && <span>{project.units} units</span>}
                      {project.sqft && project.sqft > 0 && <span>{project.sqft.toLocaleString()} sqft</span>}
                      {project.sourcePublishedAt && (
                        <span>Issued: {new Date(project.sourcePublishedAt).toLocaleDateString()}</span>
                      )}
                      {project.certDate && (
                        <span>Certified: {new Date(project.certDate).toLocaleDateString()}</span>
                      )}
                    </div>
                  </a>
                );
              })
            ) : (
              <div className="text-center py-8">
                <HardHat className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                <p className="text-sm text-muted-foreground">No development projects found</p>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
