import { useState, useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRoute, Link, useLocation } from "wouter";
import { 
  ArrowLeft, 
  ExternalLink, 
  MapPin, 
  Bed, 
  Bath, 
  Square, 
  Flame, 
  Droplets, 
  Ruler,
  Calendar,
  Home,
  DollarSign,
  TrendingDown,
  TrendingUp,
  Bookmark,
  BookmarkCheck,
  Trash2,
  Clock,
  BarChart3,
  Store,
  GraduationCap,
  Trees,
  RotateCcw,
  Pencil,
  ChevronDown,
  ChevronRight
} from "lucide-react";
import { type ApiListing } from "@shared/schema";
import { 
  calculateValuation, 
  getNewBuildPricePerSqft, 
  getConstructionCostPerSqft,
  calculateTargetBuildSqft,
  VALUATION_DEFAULTS,
  TOWN_NEW_BUILD_PPSF
} from "@shared/valuation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ThemeToggle } from "@/components/theme-toggle";
import { RemovalDialog } from "@/components/removal-dialog";
import { Input } from "@/components/ui/input";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Label } from "@/components/ui/label";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ValuationReportCard } from "@/components/valuation-report";
import { ListingNotes } from "@/components/listing-notes";

export default function PropertyDetail() {
  const [, params] = useRoute("/property/:id");
  const propertyId = params?.id;
  const [, navigate] = useLocation();
  const [showRemovalDialog, setShowRemovalDialog] = useState(false);
  const [expandedMonths, setExpandedMonths] = useState<Set<string>>(new Set());
  const [marketView, setMarketView] = useState<"for-sale" | "by-month" | "all-sold">("for-sale");
  const [activeSection, setActiveSection] = useState<string>("overview");
  
  // Scroll-based section tracking
  useEffect(() => {
    const sectionIds = ["overview", "notes", "property-details", "why-this-property", "project-calculator", "market-insights", "neighborhood"];
    
    const handleScroll = () => {
      const viewportHeight = window.innerHeight;
      const scrollPosition = window.scrollY + viewportHeight * 0.3;
      
      for (let i = sectionIds.length - 1; i >= 0; i--) {
        const element = document.getElementById(sectionIds[i]);
        if (element && element.offsetTop <= scrollPosition) {
          setActiveSection(sectionIds[i]);
          break;
        }
      }
    };
    
    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    
    return () => {
      window.removeEventListener("scroll", handleScroll);
    };
  }, []);
  
  // Editable investment analysis state
  const [editableValues, setEditableValues] = useState<{
    targetBuildSqft: number | null;
    constructionCostPerSqft: number | null;
    teardownCost: number | null;
    contingencyRate: number | null;
    softCostRate: number | null;
    newBuildPricePerSqft: number | null;
  }>({
    targetBuildSqft: null,
    constructionCostPerSqft: null,
    teardownCost: null,
    contingencyRate: null,
    softCostRate: null,
    newBuildPricePerSqft: null,
  });
  const [isEditing, setIsEditing] = useState(false);

  const { data: listing, isLoading, error } = useQuery<ApiListing>({
    queryKey: ["/api/listings", propertyId],
    enabled: !!propertyId,
  });

  
  interface SoldPropertyDetail {
    address: string;
    price: number;
    sqft?: number;
    pricePerSqft?: number;
    soldDate: string;
    url: string;
  }

  interface SalesHistoryMonth {
    month: string;
    sales: number;
    medianPrice: number;
    avgPricePerSqft: number;
    totalVolume: number;
    properties: SoldPropertyDetail[];
  }

  interface TownSalesHistory {
    town: string;
    monthlyData: SalesHistoryMonth[];
    summary: {
      totalSales: number;
      avgPrice: number;
      avgPricePerSqft: number;
      priceChange12Mo: number;
    };
  }

  const { data: townSalesData, isLoading: townSalesLoading } = useQuery<TownSalesHistory>({
    queryKey: ["/api/towns", listing?.town, "sales-history"],
    queryFn: async () => {
      const response = await fetch(`/api/towns/${encodeURIComponent(listing!.town)}/sales-history`);
      if (!response.ok) throw new Error("Failed to fetch town sales history");
      return response.json();
    },
    enabled: !!listing?.town,
    staleTime: 10 * 60 * 1000,
  });

  const { data: townListingsData, isLoading: townListingsLoading } = useQuery<{ listings: ApiListing[] }>({
    queryKey: ["/api/listings", "town", listing?.town],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.append("towns[]", listing!.town);
      const response = await fetch(`/api/listings?${params.toString()}`);
      if (!response.ok) throw new Error("Failed to fetch town listings");
      return response.json();
    },
    enabled: !!listing?.town && marketView === "for-sale",
    staleTime: 5 * 60 * 1000,
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (listing?.isSaved) {
        await apiRequest("DELETE", `/api/saved/${listing.id}`);
      } else {
        await apiRequest("POST", `/api/saved/${listing?.id}`);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/listings", propertyId] });
      queryClient.invalidateQueries({ 
        predicate: (query) => {
          const key = query.queryKey[0];
          return typeof key === "string" && key.startsWith("/api/listings");
        }
      });
    },
  });

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(price);
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  };

  const getSignalBadge = (strength: ApiListing["signalStrength"]) => {
    const config = {
      high: { label: "Prime Investment", color: "bg-green-500 text-white" },
      medium: { label: "Good Potential", color: "bg-yellow-500 text-white" },
      low: { label: "Worth Watching", color: "bg-orange-400 text-white" },
    };
    const { label, color } = config[strength];
    return (
      <Badge className={color}>
        {label}
      </Badge>
    );
  };

  // Calculate default values based on listing data
  const defaultValues = useMemo(() => {
    if (!listing) return null;
    
    const targetSqft = calculateTargetBuildSqft(listing.lotSqft, listing.sqft);
    const constructionCost = getConstructionCostPerSqft(targetSqft);
    const newBuildPpsf = getNewBuildPricePerSqft(listing.town, listing.townAvgPricePerSqft);
    
    return {
      targetBuildSqft: targetSqft,
      constructionCostPerSqft: constructionCost,
      teardownCost: VALUATION_DEFAULTS.teardownCost,
      contingencyRate: VALUATION_DEFAULTS.contingencyRate * 100,
      softCostRate: VALUATION_DEFAULTS.softCostRate * 100,
      newBuildPricePerSqft: newBuildPpsf,
    };
  }, [listing]);

  // Calculate valuation with current editable values
  const calculatedValuation = useMemo(() => {
    if (!listing || !defaultValues) return null;

    const params = {
      purchasePrice: listing.price,
      lotSqft: listing.lotSqft,
      existingSqft: listing.sqft,
      town: listing.town,
      townAvgPricePerSqft: listing.townAvgPricePerSqft,
      targetBuildSqftOverride: editableValues.targetBuildSqft ?? undefined,
      constructionCostPerSqftOverride: editableValues.constructionCostPerSqft ?? undefined,
      teardownCostOverride: editableValues.teardownCost ?? undefined,
      contingencyRateOverride: editableValues.contingencyRate !== null 
        ? editableValues.contingencyRate / 100 
        : undefined,
      softCostRateOverride: editableValues.softCostRate !== null 
        ? editableValues.softCostRate / 100 
        : undefined,
      newBuildPricePerSqftOverride: editableValues.newBuildPricePerSqft ?? undefined,
    };

    return calculateValuation(params);
  }, [listing, defaultValues, editableValues]);

  // Get current display values (editable or default)
  const getCurrentValue = (field: keyof typeof editableValues) => {
    return editableValues[field] ?? (defaultValues ? defaultValues[field] : 0);
  };

  // Handle value changes
  const handleValueChange = (field: keyof typeof editableValues, value: string) => {
    const numValue = parseFloat(value);
    setEditableValues(prev => ({
      ...prev,
      [field]: isNaN(numValue) ? null : numValue,
    }));
  };

  // Reset to defaults
  const handleReset = () => {
    setEditableValues({
      targetBuildSqft: null,
      constructionCostPerSqft: null,
      teardownCost: null,
      contingencyRate: null,
      softCostRate: null,
      newBuildPricePerSqft: null,
    });
    setIsEditing(false);
  };

  // Check if values have been modified
  const hasModifications = Object.values(editableValues).some(v => v !== null);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">
        <header className="sticky top-0 z-50 bg-background/95 backdrop-blur-sm border-b border-border">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
            <Link href="/">
              <Button variant="ghost" size="sm">
                <ArrowLeft className="h-4 w-4 mr-2" />
                Back
              </Button>
            </Link>
            <ThemeToggle />
          </div>
        </header>
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
          <div className="animate-pulse space-y-4">
            <div className="h-8 bg-muted rounded w-1/3"></div>
            <div className="h-4 bg-muted rounded w-1/2"></div>
            <div className="h-64 bg-muted rounded"></div>
          </div>
        </div>
      </div>
    );
  }

  if (error || !listing) {
    return (
      <div className="min-h-screen bg-background">
        <header className="sticky top-0 z-50 bg-background/95 backdrop-blur-sm border-b border-border">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
            <Link href="/">
              <Button variant="ghost" size="sm">
                <ArrowLeft className="h-4 w-4 mr-2" />
                Back
              </Button>
            </Link>
            <ThemeToggle />
          </div>
        </header>
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 text-center">
          <h1 className="text-xl font-semibold text-destructive">Property not found</h1>
          <p className="text-muted-foreground mt-2">This property may no longer be available.</p>
          <Link href="/">
            <Button className="mt-4">Return to Dashboard</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-50 bg-background/95 backdrop-blur-sm border-b border-border">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <Link href="/">
            <Button variant="ghost" size="sm" data-testid="button-back">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Dashboard
            </Button>
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex gap-8">
        {/* Sidebar Navigation - Desktop only */}
        <aside className="hidden lg:block w-48 shrink-0">
          <nav className="sticky top-20 space-y-1">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3 px-3">On This Page</p>
            <a href="#overview" className={`block px-3 py-2 text-sm rounded-md hover-elevate ${activeSection === "overview" ? "font-semibold text-foreground bg-muted" : "text-muted-foreground hover:text-foreground"}`}>Overview</a>
            <a href="#notes" className={`block px-3 py-2 text-sm rounded-md hover-elevate ${activeSection === "notes" ? "font-semibold text-foreground bg-muted" : "text-muted-foreground hover:text-foreground"}`}>Notes</a>
            <a href="#property-details" className={`block px-3 py-2 text-sm rounded-md hover-elevate ${activeSection === "property-details" ? "font-semibold text-foreground bg-muted" : "text-muted-foreground hover:text-foreground"}`}>Property Details</a>
            <a href="#why-this-property" className={`block px-3 py-2 text-sm rounded-md hover-elevate ${activeSection === "why-this-property" ? "font-semibold text-foreground bg-muted" : "text-muted-foreground hover:text-foreground"}`}>Why This Property</a>
            <a href="#project-calculator" className={`block px-3 py-2 text-sm rounded-md hover-elevate ${activeSection === "project-calculator" ? "font-semibold text-foreground bg-muted" : "text-muted-foreground hover:text-foreground"}`}>Project Calculator</a>
            <a href="#market-insights" className={`block px-3 py-2 text-sm rounded-md hover-elevate ${activeSection === "market-insights" ? "font-semibold text-foreground bg-muted" : "text-muted-foreground hover:text-foreground"}`}>Market Insights</a>
            <a href="#neighborhood" className={`block px-3 py-2 text-sm rounded-md hover-elevate ${activeSection === "neighborhood" ? "font-semibold text-foreground bg-muted" : "text-muted-foreground hover:text-foreground"}`}>Neighborhood</a>
          </nav>
        </aside>

        <main className="flex-1 min-w-0 space-y-6">
        {/* Header */}
        <div id="overview" className="space-y-2 scroll-mt-20">
          <div className="flex flex-wrap items-center gap-2">
            {listing.status !== "existing" && (
              <Badge
                className={
                  listing.status === "new" 
                    ? "bg-green-500 text-white" 
                    : "bg-blue-500 text-white"
                }
              >
                {listing.status === "new" ? "NEW" : "UPDATED"}
              </Badge>
            )}
            {getSignalBadge(listing.signalStrength)}
          </div>
          
          <h1 className="text-3xl font-bold" data-testid="text-property-address">
            {listing.address}
          </h1>
          
          <div className="flex items-center gap-2 text-muted-foreground">
            <MapPin className="h-4 w-4" />
            <span className="text-lg">{listing.town}, NJ</span>
          </div>
        </div>

        {/* Price Card */}
        <Card>
          <CardContent className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-sm text-muted-foreground">Asking Price</p>
                <p className="text-4xl font-bold" data-testid="text-property-price">
                  {formatPrice(listing.price)}
                </p>
                {listing.pricePerSqft && (
                  <p className="text-sm text-muted-foreground mt-1">
                    ${listing.pricePerSqft.toLocaleString()}/sqft
                    {listing.townAvgPricePerSqft && (
                      <span className="ml-2">
                        (Town avg: ${listing.townAvgPricePerSqft.toLocaleString()}/sqft)
                      </span>
                    )}
                  </p>
                )}
              </div>
              
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                <Button
                  variant="outline"
                  onClick={() => setShowRemovalDialog(true)}
                  data-testid="button-remove-property"
                  className="text-muted-foreground"
                >
                  <Trash2 className="h-4 w-4 mr-2" />
                  <span className="sm:hidden">Remove</span>
                  <span className="hidden sm:inline">Remove from List</span>
                </Button>

                <Button
                  variant={listing.isSaved ? "default" : "outline"}
                  onClick={() => saveMutation.mutate()}
                  disabled={saveMutation.isPending}
                  data-testid="button-save-property"
                >
                  {listing.isSaved ? (
                    <>
                      <BookmarkCheck className="h-4 w-4 mr-2" />
                      Saved
                    </>
                  ) : (
                    <>
                      <Bookmark className="h-4 w-4 mr-2" />
                      Save
                    </>
                  )}
                </Button>
                
                {listing.listingUrl && listing.listingUrl !== "#" && (
                  <Button asChild data-testid="button-view-listing">
                    <a href={listing.listingUrl} target="_blank" rel="noopener noreferrer">
                      <span className="sm:hidden">View Listing</span>
                      <span className="hidden sm:inline">View Original Listing</span>
                      <ExternalLink className="h-4 w-4 ml-2" />
                    </a>
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Notes Section */}
        <div id="notes" className="scroll-mt-20">
          <ListingNotes listingId={listing.id} />
        </div>

        {/* Property Details */}
        <div id="property-details" className="grid grid-cols-1 md:grid-cols-2 gap-6 scroll-mt-20">
          {/* Basic Info */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Home className="h-5 w-5" />
                Property Details
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                {listing.bedrooms !== undefined && listing.bedrooms !== null && (
                  <div className="flex items-center gap-2">
                    <Bed className="h-4 w-4 text-muted-foreground" />
                    <div>
                      <p className="text-sm text-muted-foreground">Bedrooms</p>
                      <p className="font-semibold">{listing.bedrooms}</p>
                    </div>
                  </div>
                )}
                
                {listing.bathrooms !== undefined && listing.bathrooms !== null && (
                  <div className="flex items-center gap-2">
                    <Bath className="h-4 w-4 text-muted-foreground" />
                    <div>
                      <p className="text-sm text-muted-foreground">Bathrooms</p>
                      <p className="font-semibold">{listing.bathrooms}</p>
                    </div>
                  </div>
                )}
                
                {listing.sqft && (
                  <div className="flex items-center gap-2">
                    <Square className="h-4 w-4 text-muted-foreground" />
                    <div>
                      <p className="text-sm text-muted-foreground">Square Feet</p>
                      <p className="font-semibold font-mono">{listing.sqft.toLocaleString()}</p>
                    </div>
                  </div>
                )}
                
                {listing.lotSize && (
                  <div className="flex items-center gap-2">
                    <Ruler className="h-4 w-4 text-muted-foreground" />
                    <div>
                      <p className="text-sm text-muted-foreground">Lot Size</p>
                      <p className="font-semibold">{listing.lotSize}</p>
                    </div>
                  </div>
                )}
              </div>
              
              <Separator />
              
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Home className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <p className="text-sm text-muted-foreground">Property Type</p>
                    <p className="font-semibold capitalize">{listing.propertyType}</p>
                  </div>
                </div>
                
                <div className="flex items-center gap-2">
                  <Flame className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <p className="text-sm text-muted-foreground">Heating</p>
                    <p className="font-semibold capitalize">
                      {listing.heatingType === "unknown" ? "Not specified" : listing.heatingType}
                    </p>
                  </div>
                </div>
                
                <div className="flex items-center gap-2">
                  <Droplets className={`h-4 w-4 ${listing.hasWetlands ? "text-amber-500" : "text-muted-foreground"}`} />
                  <div>
                    <p className="text-sm text-muted-foreground">Wetlands</p>
                    <p className={`font-semibold ${listing.hasWetlands ? "text-amber-600 dark:text-amber-400" : ""}`}>
                      {listing.hasWetlands ? "Yes - Development may be restricted" : "No wetlands detected"}
                    </p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Investment Info */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <DollarSign className="h-5 w-5" />
                Investment Analysis
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Days on Market and Listing Date */}
              {listing.daysOnMarket !== undefined && listing.daysOnMarket !== null && (
                <div className="p-3 bg-muted/50 rounded-md">
                  <div className="flex items-center justify-between gap-4 flex-wrap">
                    <div className="flex items-center gap-2">
                      <Clock className="h-5 w-5 text-muted-foreground" />
                      <div>
                        <p className="text-sm text-muted-foreground">Days on Market</p>
                        <p className="text-2xl font-bold" data-testid="text-days-on-market">
                          {listing.daysOnMarket}
                          <span className="text-sm font-normal text-muted-foreground ml-1">days</span>
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Calendar className="h-5 w-5 text-muted-foreground" />
                      <div className="text-right">
                        <p className="text-sm text-muted-foreground">Listed Date</p>
                        <p className="font-semibold" data-testid="text-listed-date">
                          {(() => {
                            const listedDate = new Date(listing.dateDetected);
                            listedDate.setDate(listedDate.getDate() - listing.daysOnMarket);
                            return listedDate.toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            });
                          })()}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div>
                <p className="text-sm text-muted-foreground mb-2">Investment Rating</p>
                <div className="flex items-center gap-2">
                  {getSignalBadge(listing.signalStrength)}
                  <span className="text-sm text-muted-foreground">
                    {listing.signalStrength === "high" && "Strong teardown/flip indicators"}
                    {listing.signalStrength === "medium" && "Solid potential with some work"}
                    {listing.signalStrength === "low" && "May need more research"}
                  </span>
                </div>
              </div>
              
              {listing.pricePerSqft && listing.townAvgPricePerSqft && (
                <div>
                  <p className="text-sm text-muted-foreground mb-2">Price vs Market</p>
                  {(() => {
                    const diff = ((listing.pricePerSqft - listing.townAvgPricePerSqft) / listing.townAvgPricePerSqft) * 100;
                    if (diff < -5) {
                      return (
                        <div className="flex items-center gap-2 text-green-600 dark:text-green-400">
                          <TrendingDown className="h-4 w-4" />
                          <span className="font-semibold">{Math.abs(diff).toFixed(0)}% below market average</span>
                        </div>
                      );
                    } else if (diff > 5) {
                      return (
                        <div className="flex items-center gap-2 text-orange-600 dark:text-orange-400">
                          <TrendingUp className="h-4 w-4" />
                          <span className="font-semibold">{diff.toFixed(0)}% above market average</span>
                        </div>
                      );
                    }
                    return <span className="font-semibold">At market average</span>;
                  })()}
                </div>
              )}
              
              <Separator />
              
              <div>
                <p className="text-sm text-muted-foreground mb-2">Matched Keywords</p>
                <div className="flex flex-wrap gap-1.5">
                  {listing.matchedKeywords.length > 0 ? (
                    listing.matchedKeywords.map((keyword) => (
                      <Badge key={keyword} variant="outline" className="text-xs">
                        {keyword}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-sm text-muted-foreground">No specific keywords matched</span>
                  )}
                </div>
              </div>
              
              <Separator />
              
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Calendar className="h-4 w-4" />
                <span>Detected: {formatDate(listing.dateDetected)}</span>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Opportunity Reason */}
        <Card id="why-this-property" className="scroll-mt-20">
          <CardHeader>
            <CardTitle>Why This Property?</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground leading-relaxed" data-testid="text-opportunity-reason">
              {listing.opportunityReason}
            </p>
          </CardContent>
        </Card>

        {/* Teardown Valuation - Editable */}
        {calculatedValuation && defaultValues && (
          <Card id="project-calculator" className="scroll-mt-20">
            <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0 pb-4">
              <CardTitle className="flex items-center gap-2">
                <DollarSign className="h-5 w-5" />
                Project Calculator
              </CardTitle>
              <div className="flex items-center gap-2">
                {hasModifications && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleReset}
                    data-testid="button-reset-valuation"
                  >
                    <RotateCcw className="h-4 w-4 mr-1" />
                    Reset
                  </Button>
                )}
                <Button
                  variant={isEditing ? "default" : "outline"}
                  size="sm"
                  onClick={() => setIsEditing(!isEditing)}
                  data-testid="button-edit-valuation"
                >
                  <Pencil className="h-4 w-4 mr-1" />
                  {isEditing ? "Done" : "Edit"}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Profit Summary */}
              <div className={`p-4 rounded-md ${calculatedValuation.profitPotential > 0 ? "bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-800" : "bg-muted/40 border border-border"}`}>
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div>
                    {calculatedValuation.profitPotential > 0 ? (
                      <>
                        <p className="text-sm text-muted-foreground">Estimated Profit Potential</p>
                        <p className="text-3xl font-bold text-green-600 dark:text-green-400" data-testid="text-detail-profit">
                          +{formatPrice(calculatedValuation.profitPotential)}
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="text-sm text-muted-foreground">Financial Screen</p>
                        <p className="text-xl font-bold text-foreground" data-testid="text-detail-profit">
                          Not financially viable
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">Current assumptions do not produce a positive projected return.</p>
                      </>
                    )}
                  </div>
                  {calculatedValuation.profitPotential > 0 && (
                    <div className="text-right">
                    <p className="text-sm text-muted-foreground">ROI</p>
                    <p className="text-2xl font-bold text-green-600 dark:text-green-400">
                      {calculatedValuation.profitMarginPct}%
                    </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Editable Assumptions */}
              {isEditing && (
                <div className="p-4 border border-border rounded-md bg-muted/30 space-y-4">
                  <h4 className="font-semibold text-sm flex items-center gap-2">
                    <Pencil className="h-4 w-4" />
                    Adjust Assumptions
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="targetBuildSqft" className="text-xs">Target Build (sqft)</Label>
                      <Input
                        id="targetBuildSqft"
                        type="number"
                        value={getCurrentValue("targetBuildSqft")}
                        onChange={(e) => handleValueChange("targetBuildSqft", e.target.value)}
                        className="h-9"
                        data-testid="input-target-sqft"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="constructionCostPerSqft" className="text-xs">Construction $/sqft</Label>
                      <Input
                        id="constructionCostPerSqft"
                        type="number"
                        value={getCurrentValue("constructionCostPerSqft")}
                        onChange={(e) => handleValueChange("constructionCostPerSqft", e.target.value)}
                        className="h-9"
                        data-testid="input-construction-cost"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="newBuildPricePerSqft" className="text-xs">New Build $/sqft</Label>
                      <Input
                        id="newBuildPricePerSqft"
                        type="number"
                        value={getCurrentValue("newBuildPricePerSqft")}
                        onChange={(e) => handleValueChange("newBuildPricePerSqft", e.target.value)}
                        className="h-9"
                        data-testid="input-new-build-price"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="teardownCost" className="text-xs">Teardown Cost ($)</Label>
                      <Input
                        id="teardownCost"
                        type="number"
                        value={getCurrentValue("teardownCost")}
                        onChange={(e) => handleValueChange("teardownCost", e.target.value)}
                        className="h-9"
                        data-testid="input-teardown-cost"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="contingencyRate" className="text-xs">Contingency (%)</Label>
                      <Input
                        id="contingencyRate"
                        type="number"
                        value={getCurrentValue("contingencyRate")}
                        onChange={(e) => handleValueChange("contingencyRate", e.target.value)}
                        className="h-9"
                        data-testid="input-contingency"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="softCostRate" className="text-xs">Soft Costs (%)</Label>
                      <Input
                        id="softCostRate"
                        type="number"
                        value={getCurrentValue("softCostRate")}
                        onChange={(e) => handleValueChange("softCostRate", e.target.value)}
                        className="h-9"
                        data-testid="input-soft-costs"
                      />
                    </div>
                  </div>
                  {hasModifications && (
                    <p className="text-xs text-amber-600 dark:text-amber-400">
                      Values have been modified. Click Reset to restore defaults.
                    </p>
                  )}
                </div>
              )}

              {/* Cost Breakdown */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <h4 className="font-semibold text-sm">Investment Costs</h4>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Purchase Price</span>
                      <span className="font-medium">{formatPrice(listing.price)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        Construction + Demo
                        {isEditing && (
                          <span className="text-xs ml-1">
                            ({getCurrentValue("targetBuildSqft").toLocaleString()} sqft × ${getCurrentValue("constructionCostPerSqft")})
                          </span>
                        )}
                      </span>
                      <span className="font-medium">{formatPrice(calculatedValuation.constructionBudget)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        Soft Costs ({getCurrentValue("softCostRate")}%)
                      </span>
                      <span className="font-medium">{formatPrice(calculatedValuation.softCosts)}</span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-border">
                      <span className="font-semibold">Total Investment</span>
                      <span className="font-bold">{formatPrice(calculatedValuation.totalProjectCost)}</span>
                    </div>
                  </div>
                </div>
                <div className="space-y-3">
                  <h4 className="font-semibold text-sm">Exit Strategy</h4>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Target New Build Size</span>
                      <span className="font-medium">{calculatedValuation.targetBuildSqft.toLocaleString()} sqft</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        Sale Price/sqft
                        {isEditing && <span className="text-xs ml-1">(${getCurrentValue("newBuildPricePerSqft")})</span>}
                      </span>
                      <span className="font-medium">${Math.round(calculatedValuation.newBuildSaleValue / calculatedValuation.targetBuildSqft)}/sqft</span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-border">
                      <span className="font-semibold">Est. Sale Value</span>
                      <span className="font-bold text-green-600 dark:text-green-400">{formatPrice(calculatedValuation.newBuildSaleValue)}</span>
                    </div>
                  </div>
                </div>
              </div>

              <p className="text-xs text-muted-foreground">
                {isEditing ? (
                  "Modify the assumptions above to see how they affect your profit potential."
                ) : (
                  <>
                    Estimates based on local market data, typical construction costs (${defaultValues.constructionCostPerSqft}/sqft), and comparable new builds.
                    Click Edit to customize assumptions.
                  </>
                )}
              </p>
            </CardContent>
          </Card>
        )}

        {/* Automated Valuation Report with Predictive Analytics */}
        <ValuationReportCard listingId={listing.id} />

        {/* Town Market Insights */}
        <Card id="market-insights" className="scroll-mt-20">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5" />
              {listing.town} Market Insights (Last 12 Months)
            </CardTitle>
          </CardHeader>
          <CardContent>
            {townSalesLoading ? (
              <div className="animate-pulse space-y-4">
                <div className="h-24 bg-muted rounded"></div>
                <div className="h-32 bg-muted rounded"></div>
              </div>
            ) : townSalesData?.summary ? (
              <div className="space-y-6">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="p-3 bg-muted/50 rounded-md text-center">
                    <p className="text-2xl font-bold">{townSalesData.summary.totalSales}</p>
                    <p className="text-xs text-muted-foreground">Total Sales</p>
                  </div>
                  <div className="p-3 bg-muted/50 rounded-md text-center">
                    <p className="text-2xl font-bold">{formatPrice(townSalesData.summary.avgPrice)}</p>
                    <p className="text-xs text-muted-foreground">Avg Sale Price</p>
                  </div>
                  <div className="p-3 bg-muted/50 rounded-md text-center">
                    <p className="text-2xl font-bold">${townSalesData.summary.avgPricePerSqft}</p>
                    <p className="text-xs text-muted-foreground">Avg $/sqft</p>
                  </div>
                  <div className="p-3 bg-muted/50 rounded-md text-center">
                    <p className={`text-2xl font-bold ${townSalesData.summary.priceChange12Mo >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                      {townSalesData.summary.priceChange12Mo >= 0 ? '+' : ''}{townSalesData.summary.priceChange12Mo}%
                    </p>
                    <p className="text-xs text-muted-foreground">12-Mo Price Trend</p>
                  </div>
                </div>

                {townSalesData.monthlyData && townSalesData.monthlyData.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <h4 className="font-semibold text-sm">Monthly Sales Trend</h4>
                      <div className="flex items-center gap-1">
                        <Button
                          variant={marketView === "for-sale" ? "default" : "outline"}
                          size="sm"
                          onClick={() => setMarketView("for-sale")}
                          data-testid="button-view-for-sale"
                        >
                          For Sale
                        </Button>
                        <Button
                          variant={marketView === "all-sold" ? "default" : "outline"}
                          size="sm"
                          onClick={() => setMarketView("all-sold")}
                          data-testid="button-view-sold-only"
                        >
                          All Sold
                        </Button>
                        <Button
                          variant={marketView === "by-month" ? "default" : "outline"}
                          size="sm"
                          onClick={() => setMarketView("by-month")}
                          data-testid="button-view-monthly"
                        >
                          By Month
                        </Button>
                      </div>
                    </div>
                    <ScrollArea className="h-[400px] rounded-md border">
                      <div className="p-2">
                        {marketView === "for-sale" ? (
                          <>
                            <div className="grid grid-cols-4 gap-2 py-2 px-2 border-b text-sm font-medium text-muted-foreground">
                              <div>Address</div>
                              <div className="text-right">Days Listed</div>
                              <div className="text-right">Price</div>
                              <div className="text-right">$/sqft</div>
                            </div>
                            {townListingsLoading ? (
                              <div className="py-4 text-center text-muted-foreground text-sm">Loading listings...</div>
                            ) : townListingsData?.listings && townListingsData.listings.length > 0 ? (
                              townListingsData.listings.map((item, idx) => (
                                <a
                                  key={item.id}
                                  href={item.listingUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="grid grid-cols-4 gap-2 py-2 px-2 text-sm border-b hover-elevate rounded-md cursor-pointer"
                                  data-testid={`link-for-sale-${idx}`}
                                >
                                  <div className="truncate text-primary">{item.address}</div>
                                  <div className="text-right text-muted-foreground">{item.daysOnMarket ?? '—'}</div>
                                  <div className="text-right font-medium text-primary flex items-center justify-end gap-1">
                                    {formatPrice(item.price)}
                                    <ExternalLink className="h-3 w-3" />
                                  </div>
                                  <div className="text-right">{item.pricePerSqft ? `$${item.pricePerSqft}` : '—'}</div>
                                </a>
                              ))
                            ) : (
                              <div className="py-4 text-center text-muted-foreground text-sm">No active listings in {listing.town}</div>
                            )}
                          </>
                        ) : marketView === "all-sold" ? (
                          <>
                            <div className="grid grid-cols-4 gap-2 py-2 px-2 border-b text-sm font-medium text-muted-foreground">
                              <div>Address</div>
                              <div className="text-right">Sold Date</div>
                              <div className="text-right">Price</div>
                              <div className="text-right">$/sqft</div>
                            </div>
                            {townSalesData.monthlyData
                              .flatMap(month => month.properties || [])
                              .sort((a, b) => new Date(b.soldDate).getTime() - new Date(a.soldDate).getTime())
                              .map((prop, idx) => 
                                prop.url ? (
                                  <a
                                    key={idx}
                                    href={prop.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="grid grid-cols-4 gap-2 py-2 px-2 text-sm border-b hover-elevate rounded-md cursor-pointer"
                                    data-testid={`link-sold-property-all-${idx}`}
                                  >
                                    <div className="truncate text-primary">{prop.address}</div>
                                    <div className="text-right text-muted-foreground">{prop.soldDate}</div>
                                    <div className="text-right font-medium text-primary flex items-center justify-end gap-1">
                                      {formatPrice(prop.price)}
                                      <ExternalLink className="h-3 w-3" />
                                    </div>
                                    <div className="text-right">{prop.pricePerSqft ? `$${prop.pricePerSqft}` : '—'}</div>
                                  </a>
                                ) : (
                                  <div
                                    key={idx}
                                    className="grid grid-cols-4 gap-2 py-2 px-2 text-sm border-b"
                                    data-testid={`sold-property-all-${idx}`}
                                  >
                                    <div className="truncate">{prop.address}</div>
                                    <div className="text-right text-muted-foreground">{prop.soldDate}</div>
                                    <div className="text-right font-medium">{formatPrice(prop.price)}</div>
                                    <div className="text-right">{prop.pricePerSqft ? `$${prop.pricePerSqft}` : '—'}</div>
                                  </div>
                                )
                              )
                            }
                          </>
                        ) : (
                          <>
                        <div className="grid grid-cols-4 gap-2 py-2 px-2 border-b text-sm font-medium text-muted-foreground">
                          <div>Month</div>
                          <div className="text-right">Sales</div>
                          <div className="text-right">Median Price</div>
                          <div className="text-right">$/sqft</div>
                        </div>
                        {townSalesData.monthlyData.slice().reverse().map((month) => {
                          const isExpanded = expandedMonths.has(month.month);
                          const toggleExpand = () => {
                            setExpandedMonths(prev => {
                              const next = new Set(prev);
                              if (next.has(month.month)) {
                                next.delete(month.month);
                              } else {
                                next.add(month.month);
                              }
                              return next;
                            });
                          };
                          
                          return (
                            <Collapsible key={month.month} open={isExpanded} onOpenChange={toggleExpand}>
                              <CollapsibleTrigger asChild>
                                <button 
                                  className="w-full grid grid-cols-4 gap-2 py-2 px-2 text-sm border-b hover-elevate rounded-md items-center"
                                  data-testid={`button-expand-month-${month.month}`}
                                >
                                  <div className="flex items-center gap-1 text-left">
                                    {isExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                                    {month.month}
                                  </div>
                                  <div className="text-right">{month.sales}</div>
                                  <div className="text-right font-medium">{formatPrice(month.medianPrice)}</div>
                                  <div className="text-right">{month.avgPricePerSqft > 0 ? `$${month.avgPricePerSqft}` : '—'}</div>
                                </button>
                              </CollapsibleTrigger>
                              <CollapsibleContent>
                                <div className="pl-6 py-2 space-y-1 bg-muted/30 rounded-b-md mb-1">
                                  {month.properties && month.properties.length > 0 ? (
                                    month.properties.map((prop, idx) => 
                                      prop.url ? (
                                        <a
                                          key={idx}
                                          href={prop.url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="flex items-center justify-between py-1.5 px-2 text-xs hover-elevate rounded-md cursor-pointer"
                                          data-testid={`link-sold-property-${month.month}-${idx}`}
                                        >
                                          <div className="flex-1 min-w-0">
                                            <span className="truncate block text-primary hover:underline">{prop.address}</span>
                                            <span className="text-muted-foreground">{prop.soldDate}</span>
                                          </div>
                                          <div className="flex items-center gap-2 ml-2">
                                            <span className="font-medium text-primary">{formatPrice(prop.price)}</span>
                                            {prop.pricePerSqft && <span className="text-muted-foreground">${prop.pricePerSqft}/sqft</span>}
                                            <ExternalLink className="h-3 w-3 text-primary" />
                                          </div>
                                        </a>
                                      ) : (
                                        <div
                                          key={idx}
                                          className="flex items-center justify-between py-1.5 px-2 text-xs rounded-md"
                                          data-testid={`sold-property-${month.month}-${idx}`}
                                        >
                                          <div className="flex-1 min-w-0">
                                            <span className="truncate block">{prop.address}</span>
                                            <span className="text-muted-foreground">{prop.soldDate}</span>
                                          </div>
                                          <div className="flex items-center gap-2 ml-2">
                                            <span className="font-medium">{formatPrice(prop.price)}</span>
                                            {prop.pricePerSqft && <span className="text-muted-foreground">${prop.pricePerSqft}/sqft</span>}
                                          </div>
                                        </div>
                                      )
                                    )
                                  ) : (
                                    <p className="text-xs text-muted-foreground px-2">No property details available</p>
                                  )}
                                </div>
                              </CollapsibleContent>
                            </Collapsible>
                          );
                        })}
                          </>
                        )}
                      </div>
                    </ScrollArea>
                  </div>
                )}

                <div className="p-3 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-md">
                  <p className="text-sm">
                    <span className="font-medium">Investment Context:</span>{" "}
                    {listing.pricePerSqft && listing.pricePerSqft > 0 && listing.pricePerSqft < 5000 ? (
                      <>
                        This property is listed at ${listing.pricePerSqft}/sqft 
                        compared to the town average of ${townSalesData.summary.avgPricePerSqft}/sqft
                        {townSalesData.summary.avgPricePerSqft > 0 && (
                          <>
                            {" "}({listing.pricePerSqft < townSalesData.summary.avgPricePerSqft 
                              ? `${Math.round((1 - listing.pricePerSqft / townSalesData.summary.avgPricePerSqft) * 100)}% below average` 
                              : `${Math.round((listing.pricePerSqft / townSalesData.summary.avgPricePerSqft - 1) * 100)}% above average`
                            })
                          </>
                        )}
                      </>
                    ) : (
                      <>
                        Town average is ${townSalesData.summary.avgPricePerSqft}/sqft with {townSalesData.summary.totalSales} sales in the last 12 months.
                        {" "}(Price per sqft not available for this listing)
                      </>
                    )}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Market data not available for this town.</p>
            )}
          </CardContent>
        </Card>

        {/* Area Amenities */}
        <Card id="neighborhood" className="scroll-mt-20">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MapPin className="h-5 w-5" />
              {listing.town} Area Overview
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="flex items-start gap-3 p-3 bg-muted/50 rounded-md">
                <Store className="h-5 w-5 text-muted-foreground flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-sm">Shopping & Dining</p>
                  <p className="text-xs text-muted-foreground">
                    {listing.town === 'Short Hills' && 'The Mall at Short Hills, upscale restaurants'}
                    {listing.town === 'Millburn' && 'Downtown Millburn shops, restaurants'}
                    {listing.town === 'Chatham' && 'Main Street shops, local dining'}
                    {listing.town === 'Madison' && 'Downtown Madison, diverse restaurants'}
                    {listing.town === 'Morristown' && 'The Green, downtown dining district'}
                    {listing.town === 'Bernardsville' && 'Bernardsville Centre, local shops'}
                    {listing.town === 'Basking Ridge' && 'Village shopping, restaurants'}
                    {listing.town === 'Mountain Lakes' && 'Boonton shops, local cafes'}
                    {listing.town === 'Kinnelon' && 'Butler shops, local amenities'}
                    {listing.town === 'Florham Park' && 'Florham Park shops, nearby malls'}
                    {listing.town === 'Montville' && 'Towaco shops, Wayne malls nearby'}
                    {listing.town === 'Harding' && 'New Vernon General Store, nearby towns'}
                    {listing.town === 'Lake Hopatcong' && 'Lakeside restaurants, local shops'}
                    {listing.town === 'Spring Lake' && 'Downtown Spring Lake, beach shops'}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 p-3 bg-muted/50 rounded-md">
                <GraduationCap className="h-5 w-5 text-muted-foreground flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-sm">Schools</p>
                  <p className="text-xs text-muted-foreground">
                    {(listing.town === 'Short Hills' || listing.town === 'Millburn') && 'Millburn School District - top-rated'}
                    {listing.town === 'Chatham' && 'Chatham School District - highly rated'}
                    {listing.town === 'Madison' && 'Madison School District - excellent'}
                    {listing.town === 'Morristown' && 'Morris School District'}
                    {listing.town === 'Bernardsville' && 'Somerset Hills School District'}
                    {listing.town === 'Basking Ridge' && 'Bernards Township Schools'}
                    {listing.town === 'Mountain Lakes' && 'Mountain Lakes School District'}
                    {listing.town === 'Kinnelon' && 'Kinnelon School District'}
                    {listing.town === 'Florham Park' && 'Florham Park School District'}
                    {listing.town === 'Montville' && 'Montville Township Schools'}
                    {listing.town === 'Harding' && 'Harding Township Schools'}
                    {listing.town === 'Lake Hopatcong' && 'Jefferson Township Schools'}
                    {listing.town === 'Spring Lake' && 'Spring Lake Schools'}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 p-3 bg-muted/50 rounded-md">
                <Trees className="h-5 w-5 text-muted-foreground flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-sm">Recreation</p>
                  <p className="text-xs text-muted-foreground">
                    {listing.town === 'Short Hills' && 'South Mountain Reservation, parks'}
                    {listing.town === 'Millburn' && 'Paper Mill Playhouse, Cora Hartshorn'}
                    {listing.town === 'Chatham' && 'Great Swamp, local parks'}
                    {listing.town === 'Madison' && 'Loantaka Brook, Drew University'}
                    {listing.town === 'Morristown' && 'Jockey Hollow, historic sites'}
                    {listing.town === 'Bernardsville' && 'Cross Estate Gardens, trails'}
                    {listing.town === 'Basking Ridge' && 'Lord Stirling Park, trails'}
                    {listing.town === 'Mountain Lakes' && 'Multiple lakes, parks'}
                    {listing.town === 'Kinnelon' && 'Silas Condict Park, trails'}
                    {listing.town === 'Florham Park' && 'Florham Park Recreation, jets HQ'}
                    {listing.town === 'Montville' && 'Montville Township parks'}
                    {listing.town === 'Harding' && 'Great Swamp, equestrian trails'}
                    {listing.town === 'Lake Hopatcong' && 'Lake activities, state park'}
                    {listing.town === 'Spring Lake' && 'Beach, boardwalk, ocean'}
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Full Description */}
        <Card id="description" className="scroll-mt-20">
          <CardHeader>
            <CardTitle>Full Description</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground leading-relaxed whitespace-pre-wrap" data-testid="text-description">
              {listing.description}
            </p>
          </CardContent>
        </Card>

        {/* Location Info */}
        {(listing.latitude || listing.longitude) && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="h-5 w-5" />
                Location
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Coordinates: {listing.latitude}, {listing.longitude}
              </p>
            </CardContent>
          </Card>
        )}
      </main>
      </div>

      <RemovalDialog
        open={showRemovalDialog}
        onOpenChange={setShowRemovalDialog}
        listingId={listing.id}
        address={listing.address}
        onSuccess={() => navigate("/")}
      />
    </div>
  );
}
