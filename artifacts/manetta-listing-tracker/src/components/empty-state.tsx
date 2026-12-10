import { Search, FilterX, Home } from "lucide-react";
import { Button } from "@/components/ui/button";

interface EmptyStateProps {
  hasFilters: boolean;
  onClearFilters: () => void;
}

export function EmptyState({ hasFilters, onClearFilters }: EmptyStateProps) {
  return (
    <div 
      className="flex flex-col items-center justify-center py-16 px-6 text-center"
      data-testid="empty-state"
    >
      <div className="p-4 bg-muted rounded-full mb-6">
        {hasFilters ? (
          <FilterX className="h-10 w-10 text-muted-foreground" />
        ) : (
          <Search className="h-10 w-10 text-muted-foreground" />
        )}
      </div>
      
      <h3 className="text-xl font-semibold mb-2">
        {hasFilters ? "No matching opportunities" : "No opportunities found"}
      </h3>
      
      <p className="text-muted-foreground max-w-md mb-6">
        {hasFilters
          ? "Try adjusting your filters to see more investment opportunities. You can broaden the price range, add more towns, or change the signal strength filter."
          : "We haven't detected any investment opportunities in the target towns yet. Check back soon as we scan for new listings daily."}
      </p>
      
      {hasFilters ? (
        <Button onClick={onClearFilters} data-testid="button-clear-filters-empty">
          <FilterX className="h-4 w-4 mr-2" />
          Clear All Filters
        </Button>
      ) : (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Home className="h-4 w-4" />
          <span>Scanning 14 premium NJ towns daily</span>
        </div>
      )}
    </div>
  );
}
