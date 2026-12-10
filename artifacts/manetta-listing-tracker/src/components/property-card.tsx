import { useState } from "react";
import { type ApiListing } from "@shared/schema";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { 
  ExternalLink, 
  Bookmark,
  BookmarkCheck,
  MapPin,
  Bed,
  Bath,
  Square,
  TrendingDown,
  TrendingUp,
  Minus,
  Flame,
  Droplets,
  Ruler,
  X,
  Clock,
  DollarSign
} from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Link } from "wouter";
import { RemovalDialog } from "./removal-dialog";

interface PropertyCardProps {
  listing: ApiListing;
}

export function PropertyCard({ listing }: PropertyCardProps) {
  const [showRemovalDialog, setShowRemovalDialog] = useState(false);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (listing.isSaved) {
        await apiRequest("DELETE", `/api/saved/${listing.id}`);
      } else {
        await apiRequest("POST", `/api/saved/${listing.id}`);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ 
        predicate: (query) => {
          const key = query.queryKey[0];
          return typeof key === "string" && key.startsWith("/api/listings");
        }
      });
    },
  });

  const handleSaveToggle = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    saveMutation.mutate();
  };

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
      month: "short",
      day: "numeric",
    });
  };

  const getOpportunityLabel = (strength: ApiListing["signalStrength"]) => {
    switch (strength) {
      case "high":
        return { label: "Prime", color: "text-green-600 dark:text-green-400", bgColor: "bg-green-500" };
      case "medium":
        return { label: "Value-Add", color: "text-yellow-600 dark:text-yellow-400", bgColor: "bg-yellow-500" };
      default:
        return { label: "Watch", color: "text-orange-600 dark:text-orange-400", bgColor: "bg-orange-400" };
    }
  };

  const getSignalDots = (strength: ApiListing["signalStrength"]) => {
    const filled = strength === "high" ? 3 : strength === "medium" ? 2 : 1;
    const { label, color, bgColor } = getOpportunityLabel(strength);
    return (
      <div className="flex items-center gap-1.5">
        <span className={`text-xs font-medium ${color}`}>{label}</span>
        <div className="flex items-center gap-0.5">
          {[1, 2, 3].map((dot) => (
            <div
              key={dot}
              className={`h-1.5 w-1.5 rounded-full ${
                dot <= filled ? bgColor : "bg-muted"
              }`}
            />
          ))}
        </div>
      </div>
    );
  };

  const getPriceComparison = () => {
    if (!listing.pricePerSqft || !listing.townAvgPricePerSqft) return null;
    
    const diff = ((listing.pricePerSqft - listing.townAvgPricePerSqft) / listing.townAvgPricePerSqft) * 100;
    
    if (Math.abs(diff) < 5) {
      return (
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          <Minus className="h-3 w-3" />
          <span>At market</span>
        </div>
      );
    }
    
    if (diff < 0) {
      return (
        <div className="flex items-center gap-1 text-xs text-green-600 dark:text-green-400">
          <TrendingDown className="h-3 w-3" />
          <span>{Math.abs(diff).toFixed(0)}% below avg</span>
        </div>
      );
    }
    
    return (
      <div className="flex items-center gap-1 text-xs text-orange-600 dark:text-orange-400">
        <TrendingUp className="h-3 w-3" />
        <span>{diff.toFixed(0)}% above avg</span>
      </div>
    );
  };

  const highlightKeywords = (text: string, keywords: string[]) => {
    if (!keywords.length) return text;
    
    let result = text;
    keywords.forEach((keyword) => {
      const regex = new RegExp(`(${keyword})`, "gi");
      result = result.replace(regex, "**$1**");
    });
    
    const parts = result.split(/(\*\*.*?\*\*)/g);
    return parts.map((part, i) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return (
          <span key={i} className="font-semibold text-primary bg-primary/10 px-0.5 rounded">
            {part.slice(2, -2)}
          </span>
        );
      }
      return part;
    });
  };

  return (
    <Link href={`/property/${listing.id}`}>
      <Card 
        className="group overflow-visible hover-elevate cursor-pointer"
        data-testid={`card-property-${listing.id}`}
      >
        <CardContent className="p-0">
          {/* Content Section */}
          <div className="p-3 sm:p-4 space-y-2 sm:space-y-3">
            {/* Status, Days on Market, and Signal */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                {listing.status !== "existing" && (
                  <Badge
                    variant={listing.status === "new" ? "default" : "secondary"}
                    className={
                      listing.status === "new" 
                        ? "bg-green-500 hover:bg-green-500 text-white" 
                        : "bg-blue-500 hover:bg-blue-500 text-white"
                    }
                    data-testid={`badge-status-${listing.id}`}
                  >
                    {listing.status === "new" ? "NEW" : "UPDATED"}
                  </Badge>
                )}
                {listing.daysOnMarket !== undefined && listing.daysOnMarket !== null && (
                  <div 
                    className="flex items-center gap-1 text-xs text-muted-foreground bg-muted/50 px-2 py-1 rounded-md"
                    data-testid={`text-dom-${listing.id}`}
                  >
                    <Clock className="h-3 w-3" />
                    <span>{listing.daysOnMarket} days</span>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1.5 bg-muted/50 px-2 py-1 rounded-md">
                {getSignalDots(listing.signalStrength)}
              </div>
            </div>

            {/* Price and Location */}
            <div className="space-y-1">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xl sm:text-2xl font-bold tracking-tight" data-testid={`text-price-${listing.id}`}>
                  {formatPrice(listing.price)}
                </span>
                {getPriceComparison()}
              </div>
              
              <div className="flex items-center gap-1.5 text-muted-foreground">
                <MapPin className="h-3.5 w-3.5 flex-shrink-0" />
                <span className="text-sm font-mono truncate" data-testid={`text-address-${listing.id}`}>
                  {listing.address}
                </span>
              </div>
              
              <span className="text-sm font-medium text-foreground/80" data-testid={`text-town-${listing.id}`}>
                {listing.town}, NJ
              </span>
            </div>

            {/* Property Details */}
            {(listing.bedrooms || listing.bathrooms || listing.sqft) && (
              <div className="flex items-center gap-3 sm:gap-4 text-xs sm:text-sm text-muted-foreground">
                {listing.bedrooms && (
                  <div className="flex items-center gap-1">
                    <Bed className="h-3.5 w-3.5" />
                    <span>{listing.bedrooms} bd</span>
                  </div>
                )}
                {listing.bathrooms && (
                  <div className="flex items-center gap-1">
                    <Bath className="h-3.5 w-3.5" />
                    <span>{listing.bathrooms} ba</span>
                  </div>
                )}
                {listing.sqft && (
                  <div className="flex items-center gap-1">
                    <Square className="h-3.5 w-3.5" />
                    <span className="font-mono">{listing.sqft.toLocaleString()} sqft</span>
                  </div>
                )}
              </div>
            )}

            {/* Heating, Wetlands & Lot Size */}
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs sm:text-sm">
              <div className="flex items-center gap-1 text-muted-foreground">
                <Flame className="h-3.5 w-3.5" />
                <span className="capitalize">{listing.heatingType === "unknown" ? "N/A" : listing.heatingType}</span>
              </div>
              {listing.lotSize && (
                <div className="flex items-center gap-1 text-muted-foreground">
                  <Ruler className="h-3.5 w-3.5" />
                  <span>{listing.lotSize}</span>
                </div>
              )}
              {listing.hasWetlands && (
                <div className="flex items-center gap-1 text-amber-600 dark:text-amber-400">
                  <Droplets className="h-3.5 w-3.5" />
                  <span>Wetlands</span>
                </div>
              )}
            </div>

            {/* Profit Potential */}
            {listing.profitPotential !== undefined && listing.newBuildSaleValue !== undefined && (
              <div className="p-3 bg-primary/5 dark:bg-primary/10 rounded-md border border-primary/20">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <DollarSign className="h-4 w-4 text-primary" />
                    <div>
                      {listing.profitPotential > 0 ? (
                        <>
                          <p className="text-xs text-muted-foreground">Est. Profit Potential</p>
                          <p
                            className="font-bold text-green-600 dark:text-green-400"
                            data-testid={`text-profit-${listing.id}`}
                          >
                            +{formatPrice(listing.profitPotential)}
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="text-xs text-muted-foreground">Financial Screen</p>
                          <p className="font-bold text-muted-foreground" data-testid={`text-profit-${listing.id}`}>
                            Not financially viable
                          </p>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-muted-foreground">New Build Value</p>
                    <p className="font-semibold text-sm" data-testid={`text-newbuild-${listing.id}`}>
                      {formatPrice(listing.newBuildSaleValue)}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Opportunity Reason */}
            <div className="p-3 bg-muted/50 rounded-md">
              <p className="text-sm text-muted-foreground leading-relaxed line-clamp-2" data-testid={`text-reason-${listing.id}`}>
                {highlightKeywords(listing.opportunityReason, listing.matchedKeywords)}
              </p>
            </div>

            {/* Matched Keywords */}
            {listing.matchedKeywords.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {listing.matchedKeywords.slice(0, 4).map((keyword) => (
                  <Badge 
                    key={keyword} 
                    variant="outline" 
                    className="text-xs font-normal"
                  >
                    {keyword}
                  </Badge>
                ))}
                {listing.matchedKeywords.length > 4 && (
                  <Badge variant="outline" className="text-xs font-normal">
                    +{listing.matchedKeywords.length - 4}
                  </Badge>
                )}
              </div>
            )}

            {/* Footer */}
            <div className="flex items-center justify-between pt-2 border-t border-border">
              <span className="text-xs text-muted-foreground">
                {formatDate(listing.dateDetected)}
              </span>
              
              <div className="flex items-center gap-1.5">
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setShowRemovalDialog(true);
                  }}
                  data-testid={`button-remove-${listing.id}`}
                  aria-label="Remove listing"
                  className="h-11 w-11 text-muted-foreground hover:text-destructive"
                >
                  <X className="h-4 w-4" />
                </Button>

                <Button
                  size="icon"
                  variant={listing.isSaved ? "default" : "ghost"}
                  onClick={handleSaveToggle}
                  disabled={saveMutation.isPending}
                  data-testid={`button-save-${listing.id}`}
                  aria-label={listing.isSaved ? "Unsave listing" : "Save listing"}
                  className={`h-11 w-11 ${listing.isSaved ? "bg-primary text-primary-foreground" : ""}`}
                >
                  {listing.isSaved ? (
                    <BookmarkCheck className="h-4 w-4" />
                  ) : (
                    <Bookmark className="h-4 w-4" />
                  )}
                </Button>
                
                <Button
                  className="h-11 px-3"
                  data-testid={`button-view-${listing.id}`}
                  aria-label="View property details"
                >
                  <span className="hidden sm:inline">View Details</span>
                  <span className="sm:hidden">
                    <ExternalLink className="h-4 w-4" />
                  </span>
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <RemovalDialog
        open={showRemovalDialog}
        onOpenChange={setShowRemovalDialog}
        listingId={listing.id}
        address={listing.address}
      />
    </Link>
  );
}
