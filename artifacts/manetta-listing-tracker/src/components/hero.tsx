import { Building2, TrendingUp, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface HeroProps {
  totalOpportunities: number;
  newCount: number;
  lastRunTimestamp: string;
}

export function Hero({ totalOpportunities, newCount, lastRunTimestamp }: HeroProps) {
  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: "America/New_York",
    });
  };

  return (
    <div className="relative overflow-hidden bg-gradient-to-br from-primary/90 via-primary to-primary/80 dark:from-primary/80 dark:via-primary/70 dark:to-primary/60">
      <div className="absolute inset-0 bg-[url('data:image/svg+xml,%3Csvg%20width%3D%2260%22%20height%3D%2260%22%20viewBox%3D%220%200%2060%2060%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cg%20fill%3D%22none%22%20fill-rule%3D%22evenodd%22%3E%3Cg%20fill%3D%22%23ffffff%22%20fill-opacity%3D%220.05%22%3E%3Cpath%20d%3D%22M36%2034v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6%2034v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6%204V0H4v4H0v2h4v4h2V6h4V4H6z%22%2F%3E%3C%2Fg%3E%3C%2Fg%3E%3C%2Fsvg%3E')] opacity-40" />
      
      {/* Mobile: Ultra-compact single row */}
      <div className="relative max-w-7xl mx-auto px-3 py-2.5 sm:hidden">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 bg-white/20 rounded-md backdrop-blur-sm shrink-0">
              <Building2 className="h-4 w-4 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-bold text-white truncate">
                Manetta Listing Tracker
              </h1>
              <p className="text-[10px] text-white/70 truncate">
                Teardowns in premium NJ towns
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 bg-white/15 backdrop-blur-sm rounded-md px-2 py-1 shrink-0">
            <TrendingUp className="h-3.5 w-3.5 text-white" />
            <span className="text-xs font-semibold text-white">{totalOpportunities}</span>
            {newCount > 0 && (
              <Badge variant="secondary" className="bg-white text-primary font-semibold text-[10px] px-1 py-0 h-4">
                +{newCount}
              </Badge>
            )}
          </div>
        </div>
      </div>
      
      {/* Desktop: Full layout */}
      <div className="relative max-w-7xl mx-auto px-6 py-8 hidden sm:block">
        <div className="flex flex-col gap-4">
          {/* Title Row */}
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white/20 rounded-md backdrop-blur-sm shrink-0">
              <Building2 className="h-6 w-6 text-white" />
            </div>
            <div>
              <h1 className="text-2xl lg:text-3xl font-bold text-white tracking-tight">
                Manetta Listing Tracker
              </h1>
              <p className="text-sm text-white/80 mt-0.5">
                Teardown and investment opportunities in premium NJ towns
              </p>
            </div>
          </div>
          
          {/* Stats Row */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 bg-white/15 backdrop-blur-sm rounded-md px-2.5 py-1.5 min-h-[36px]">
              <TrendingUp className="h-4 w-4 text-white shrink-0" />
              <span className="text-sm font-medium text-white">
                {totalOpportunities} Active
              </span>
              {newCount > 0 && (
                <Badge variant="secondary" className="bg-white text-primary font-semibold text-xs ml-1">
                  +{newCount}
                </Badge>
              )}
            </div>
            
            <div className="flex items-center gap-1.5 bg-white/10 backdrop-blur-sm rounded-md px-2.5 py-1.5 min-h-[36px]">
              <Clock className="h-4 w-4 text-white/80 shrink-0" />
              <span className="text-xs text-white/70">Updated:</span>
              <span className="text-xs text-white/90 font-medium">
                {formatDate(lastRunTimestamp)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
