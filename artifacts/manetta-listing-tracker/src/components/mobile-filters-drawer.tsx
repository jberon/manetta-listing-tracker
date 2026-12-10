import { useState } from "react";
import { Filter } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { FiltersSidebar } from "./filters-sidebar";
import { type ListingFilter } from "@shared/schema";

interface MobileFiltersDrawerProps {
  filters: ListingFilter;
  onFilterChange: (filters: ListingFilter) => void;
  isLoading?: boolean;
}

export function MobileFiltersDrawer({ 
  filters, 
  onFilterChange,
  isLoading 
}: MobileFiltersDrawerProps) {
  const [open, setOpen] = useState(false);

  const activeFilterCount = [
    filters.towns?.length ? 1 : 0,
    filters.minPrice || filters.maxPrice ? 1 : 0,
    filters.signalStrength && filters.signalStrength !== "all" ? 1 : 0,
    filters.status && filters.status !== "all" ? 1 : 0,
    filters.heatingType && filters.heatingType !== "all" ? 1 : 0,
    filters.wetlands && filters.wetlands !== "all" ? 1 : 0,
  ].reduce((a, b) => a + b, 0);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button 
          variant="outline" 
          className="md:hidden"
          data-testid="button-mobile-filters"
        >
          <Filter className="h-4 w-4 mr-2" />
          Filters
          {activeFilterCount > 0 && (
            <Badge 
              variant="secondary" 
              className="ml-2 bg-primary text-primary-foreground"
            >
              {activeFilterCount}
            </Badge>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-80 p-0">
        <SheetHeader className="p-4 border-b">
          <SheetTitle>Filters</SheetTitle>
        </SheetHeader>
        <div className="h-[calc(100vh-5rem)]">
          <FiltersSidebar
            filters={filters}
            onFilterChange={(newFilters) => {
              onFilterChange(newFilters);
            }}
            isLoading={isLoading}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
