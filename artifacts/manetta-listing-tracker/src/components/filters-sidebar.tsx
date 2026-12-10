import { NJ_TOWNS, type NJTown, type ListingFilter } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { 
  Filter, 
  MapPin, 
  DollarSign, 
  Sparkles, 
  Clock, 
  ArrowUpDown,
  X,
  Flame,
  Droplets,
  TrendingUp
} from "lucide-react";

interface FiltersSidebarProps {
  filters: ListingFilter;
  onFilterChange: (filters: ListingFilter) => void;
  isLoading?: boolean;
}

const formatPrice = (value: number) => {
  if (value >= 1000000) {
    return `$${(value / 1000000).toFixed(1)}M`;
  }
  return `$${(value / 1000).toFixed(0)}K`;
};

export function FiltersSidebar({ filters, onFilterChange, isLoading }: FiltersSidebarProps) {
  // Only show price values if explicitly set, otherwise show full range as display
  const displayPriceRange = [filters.minPrice || 100000, filters.maxPrice || 3000000];
  const hasPriceFilter = filters.minPrice !== undefined || filters.maxPrice !== undefined;

  const handleTownToggle = (town: NJTown) => {
    const currentTowns = filters.towns || [];
    const newTowns = currentTowns.includes(town)
      ? currentTowns.filter((t) => t !== town)
      : [...currentTowns, town];
    onFilterChange({ ...filters, towns: newTowns.length > 0 ? newTowns : undefined });
  };

  const handlePriceChange = (values: number[]) => {
    // Only apply filter if values are different from full range
    const minPrice = values[0] > 100000 ? values[0] : undefined;
    const maxPrice = values[1] < 3000000 ? values[1] : undefined;
    onFilterChange({
      ...filters,
      minPrice,
      maxPrice,
    });
  };

  const handleSignalChange = (value: string) => {
    onFilterChange({
      ...filters,
      signalStrength: value as ListingFilter["signalStrength"],
    });
  };

  const handleStatusChange = (value: string) => {
    onFilterChange({
      ...filters,
      status: value as ListingFilter["status"],
    });
  };

  const handleSortChange = (value: string) => {
    onFilterChange({
      ...filters,
      sortBy: value as ListingFilter["sortBy"],
    });
  };

  const handleHeatingChange = (value: string) => {
    onFilterChange({
      ...filters,
      heatingType: value as ListingFilter["heatingType"],
    });
  };

  const handleWetlandsChange = (value: string) => {
    onFilterChange({
      ...filters,
      wetlands: value as ListingFilter["wetlands"],
    });
  };

  const clearAllFilters = () => {
    onFilterChange({});
  };

  const hasActiveFilters = 
    (filters.towns && filters.towns.length > 0) ||
    filters.minPrice ||
    filters.maxPrice ||
    (filters.signalStrength && filters.signalStrength !== "all") ||
    (filters.status && filters.status !== "all") ||
    (filters.heatingType && filters.heatingType !== "all") ||
    (filters.wetlands && filters.wetlands !== "all") ||
    filters.minProfit !== undefined;

  return (
    <div className="w-full h-full flex flex-col bg-card rounded-md border border-card-border">
      <div className="flex items-center justify-between gap-2 p-4 border-b border-card-border">
        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-muted-foreground" />
          <span className="font-semibold text-sm">Filters</span>
        </div>
        {hasActiveFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={clearAllFilters}
            className="text-xs text-muted-foreground"
            data-testid="button-clear-filters"
          >
            <X className="h-3 w-3 mr-1" />
            Clear
          </Button>
        )}
      </div>

      <ScrollArea className="flex-1">
        <div className="p-4 space-y-6">
          {/* Towns Filter */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-muted-foreground" />
              <Label className="text-sm font-medium">Towns</Label>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {NJ_TOWNS.map((town) => (
                <label
                  key={town}
                  className="flex items-center gap-2 cursor-pointer group"
                >
                  <Checkbox
                    checked={filters.towns?.includes(town) || false}
                    onCheckedChange={() => handleTownToggle(town)}
                    disabled={isLoading}
                    data-testid={`checkbox-town-${town.toLowerCase().replace(/\s+/g, "-")}`}
                  />
                  <span className="text-sm text-muted-foreground group-hover:text-foreground transition-colors">
                    {town}
                  </span>
                </label>
              ))}
            </div>
          </div>

          <Separator />

          {/* Price Range */}
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <DollarSign className="h-4 w-4 text-muted-foreground" />
              <Label className="text-sm font-medium">Price Range</Label>
            </div>
            <div className="px-1">
              <Slider
                value={displayPriceRange}
                onValueChange={handlePriceChange}
                min={100000}
                max={3000000}
                step={50000}
                disabled={isLoading}
                data-testid="slider-price-range"
              />
              <div className="flex justify-between mt-2 text-xs text-muted-foreground font-mono">
                <span>{formatPrice(displayPriceRange[0])}</span>
                <span>{formatPrice(displayPriceRange[1])}</span>
              </div>
              {hasPriceFilter && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onFilterChange({ ...filters, minPrice: undefined, maxPrice: undefined })}
                  className="w-full mt-2 text-xs"
                  data-testid="button-clear-price"
                >
                  Clear price filter
                </Button>
              )}
            </div>
          </div>

          <Separator />

          {/* Signal Strength */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-muted-foreground" />
              <Label className="text-sm font-medium">Signal Strength</Label>
            </div>
            <RadioGroup
              value={filters.signalStrength || "all"}
              onValueChange={handleSignalChange}
              disabled={isLoading}
            >
              <div className="flex items-center gap-2">
                <RadioGroupItem value="all" id="signal-all" data-testid="radio-signal-all" />
                <Label htmlFor="signal-all" className="text-sm text-muted-foreground cursor-pointer">
                  All Signals
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="high" id="signal-high" data-testid="radio-signal-high" />
                <Label htmlFor="signal-high" className="text-sm text-muted-foreground cursor-pointer">
                  High (Primary Keywords)
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="medium" id="signal-medium" data-testid="radio-signal-medium" />
                <Label htmlFor="signal-medium" className="text-sm text-muted-foreground cursor-pointer">
                  Medium
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="low" id="signal-low" data-testid="radio-signal-low" />
                <Label htmlFor="signal-low" className="text-sm text-muted-foreground cursor-pointer">
                  Low (Secondary Signals)
                </Label>
              </div>
            </RadioGroup>
          </div>

          <Separator />

          {/* Status Filter */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-muted-foreground" />
              <Label className="text-sm font-medium">Status</Label>
            </div>
            <RadioGroup
              value={filters.status || "all"}
              onValueChange={handleStatusChange}
              disabled={isLoading}
            >
              <div className="flex items-center gap-2">
                <RadioGroupItem value="all" id="status-all" data-testid="radio-status-all" />
                <Label htmlFor="status-all" className="text-sm text-muted-foreground cursor-pointer">
                  All Listings
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="new" id="status-new" data-testid="radio-status-new" />
                <Label htmlFor="status-new" className="text-sm text-muted-foreground cursor-pointer">
                  New Only
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="updated" id="status-updated" data-testid="radio-status-updated" />
                <Label htmlFor="status-updated" className="text-sm text-muted-foreground cursor-pointer">
                  Recently Updated
                </Label>
              </div>
            </RadioGroup>
          </div>

          <Separator />

          {/* Heating Type */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-muted-foreground" />
              <Label className="text-sm font-medium">Heating Type</Label>
            </div>
            <RadioGroup
              value={filters.heatingType || "all"}
              onValueChange={handleHeatingChange}
              disabled={isLoading}
            >
              <div className="flex items-center gap-2">
                <RadioGroupItem value="all" id="heating-all" data-testid="radio-heating-all" />
                <Label htmlFor="heating-all" className="text-sm text-muted-foreground cursor-pointer">
                  All Types
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="gas" id="heating-gas" data-testid="radio-heating-gas" />
                <Label htmlFor="heating-gas" className="text-sm text-muted-foreground cursor-pointer">
                  Gas Only
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="oil" id="heating-oil" data-testid="radio-heating-oil" />
                <Label htmlFor="heating-oil" className="text-sm text-muted-foreground cursor-pointer">
                  Oil Only
                </Label>
              </div>
            </RadioGroup>
          </div>

          <Separator />

          {/* Wetlands */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Droplets className="h-4 w-4 text-muted-foreground" />
              <Label className="text-sm font-medium">Wetlands</Label>
            </div>
            <RadioGroup
              value={filters.wetlands || "all"}
              onValueChange={handleWetlandsChange}
              disabled={isLoading}
            >
              <div className="flex items-center gap-2">
                <RadioGroupItem value="all" id="wetlands-all" data-testid="radio-wetlands-all" />
                <Label htmlFor="wetlands-all" className="text-sm text-muted-foreground cursor-pointer">
                  All Properties
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="no" id="wetlands-no" data-testid="radio-wetlands-no" />
                <Label htmlFor="wetlands-no" className="text-sm text-muted-foreground cursor-pointer">
                  No Wetlands
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="yes" id="wetlands-yes" data-testid="radio-wetlands-yes" />
                <Label htmlFor="wetlands-yes" className="text-sm text-muted-foreground cursor-pointer">
                  Has Wetlands
                </Label>
              </div>
            </RadioGroup>
          </div>

          <Separator />

          {/* Profit Potential */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
              <Label className="text-sm font-medium">Profit Potential</Label>
            </div>
            <RadioGroup
              value={
                filters.minProfit === 0 ? "positive" :
                filters.minProfit === 100000 ? "100k" :
                filters.minProfit === 200000 ? "200k" :
                filters.minProfit === 500000 ? "500k" :
                "all"
              }
              onValueChange={(value) => {
                const minProfit = 
                  value === "positive" ? 0 :
                  value === "100k" ? 100000 :
                  value === "200k" ? 200000 :
                  value === "500k" ? 500000 :
                  undefined;
                onFilterChange({ ...filters, minProfit });
              }}
              disabled={isLoading}
            >
              <div className="flex items-center gap-2">
                <RadioGroupItem value="all" id="profit-all" data-testid="radio-profit-all" />
                <Label htmlFor="profit-all" className="text-sm text-muted-foreground cursor-pointer">
                  All Properties
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="positive" id="profit-positive" data-testid="radio-profit-positive" />
                <Label htmlFor="profit-positive" className="text-sm text-muted-foreground cursor-pointer">
                  Positive Profit Only
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="100k" id="profit-100k" data-testid="radio-profit-100k" />
                <Label htmlFor="profit-100k" className="text-sm text-muted-foreground cursor-pointer">
                  $100K+ Profit
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="200k" id="profit-200k" data-testid="radio-profit-200k" />
                <Label htmlFor="profit-200k" className="text-sm text-muted-foreground cursor-pointer">
                  $200K+ Profit
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="500k" id="profit-500k" data-testid="radio-profit-500k" />
                <Label htmlFor="profit-500k" className="text-sm text-muted-foreground cursor-pointer">
                  $500K+ Profit
                </Label>
              </div>
            </RadioGroup>
          </div>

          <Separator />

          {/* Sort By */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <ArrowUpDown className="h-4 w-4 text-muted-foreground" />
              <Label className="text-sm font-medium">Sort By</Label>
            </div>
            <RadioGroup
              value={filters.sortBy || "profit"}
              onValueChange={handleSortChange}
              disabled={isLoading}
            >
              <div className="flex items-center gap-2">
                <RadioGroupItem value="profit" id="sort-profit" data-testid="radio-sort-profit" />
                <Label htmlFor="sort-profit" className="text-sm text-muted-foreground cursor-pointer">
                  Highest Profit
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="newest" id="sort-newest" data-testid="radio-sort-newest" />
                <Label htmlFor="sort-newest" className="text-sm text-muted-foreground cursor-pointer">
                  Newest First
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="price-asc" id="sort-price-asc" data-testid="radio-sort-price-asc" />
                <Label htmlFor="sort-price-asc" className="text-sm text-muted-foreground cursor-pointer">
                  Price: Low to High
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="price-desc" id="sort-price-desc" data-testid="radio-sort-price-desc" />
                <Label htmlFor="sort-price-desc" className="text-sm text-muted-foreground cursor-pointer">
                  Price: High to Low
                </Label>
              </div>
            </RadioGroup>
          </div>
        </div>
      </ScrollArea>
    </div>
  );
}
