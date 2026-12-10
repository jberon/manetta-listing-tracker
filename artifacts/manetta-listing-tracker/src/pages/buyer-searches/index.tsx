import { Link, useLocation } from "wouter";
import { Plus, Target, CheckCircle2, PauseCircle, Clock, Trash2, Copy, Play } from "lucide-react";
import { useBuyerSearches, useDeleteBuyerSearch, useDuplicateBuyerSearch, useRunBuyerSearch, useSetBuyerSearchStatus, useCreateBuyerSearch } from "@/hooks/use-buyer-searches";
import { formatDistanceToNow } from "date-fns";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DEFAULT_BUYER_SEARCH, BuyerSearch } from "@shared/schema";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useState } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";

export default function BuyerSearchesIndex() {
  const { data: searches, isLoading, isError, refetch } = useBuyerSearches();
  const deleteSearch = useDeleteBuyerSearch();
  const duplicateSearch = useDuplicateBuyerSearch();
  const runSearch = useRunBuyerSearch();
  const setStatus = useSetBuyerSearchStatus();
  const createSearch = useCreateBuyerSearch();
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newSearchName, setNewSearchName] = useState("");

  const handleCreate = () => {
    if (!newSearchName.trim() || createSearch.isPending) return;
    createSearch.mutate({
      name: newSearchName,
      criteria: DEFAULT_BUYER_SEARCH.criteria,
    }, {
      onSuccess: (res) => {
        setIsCreateOpen(false);
        setNewSearchName("");
        setLocation(`/buyer-searches/${res.id}`);
        toast({ title: "Workspace created", description: "Your new workspace is ready." });
      },
      onError: (err) => {
        toast({ title: "Error", description: err.message, variant: "destructive" });
      }
    });
  };

  const handleRun = (search: BuyerSearch, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (search.status === 'paused' || runSearch.isPending) {
      toast({ title: "Workspace Paused", description: "Resume the workspace to run screening.", variant: "destructive" });
      return;
    }
    runSearch.mutate(search.id, {
      onSuccess: () => toast({ title: "Screening completed", description: "Results have been updated." }),
      onError: (err) => toast({ title: "Error", description: err.message, variant: "destructive" })
    });
  };

  const activeSearches = searches?.filter(s => s.status === 'active') || [];
  const pausedSearches = searches?.filter(s => s.status === 'paused') || [];

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-50 bg-background/95 backdrop-blur-sm border-b border-border">
        <div className="max-w-7xl mx-auto px-6 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link href="/">
              <span className="font-semibold text-lg cursor-pointer hover:opacity-80">
                Manetta
              </span>
            </Link>
            <span className="text-muted-foreground">/</span>
            <span className="font-semibold text-lg flex items-center gap-2">
              <Target className="w-5 h-5 text-primary" />
              Acquisition Screening
            </span>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Buyer Requirements</h1>
            <p className="text-muted-foreground mt-1 text-sm">
              Define strict criteria and screen off-market & on-market commercial targets.
            </p>
          </div>
          <Button onClick={() => setIsCreateOpen(true)} className="shrink-0 gap-2">
            <Plus className="w-4 h-4" />
            New Workspace
          </Button>
        </div>

        {isError && (
          <div role="alert" className="mb-6 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm flex flex-wrap items-center justify-between gap-3">
            <span className="text-destructive">Workspaces could not be refreshed. Showing the last available data.</span>
            <Button variant="outline" size="sm" onClick={() => refetch()}>Retry</Button>
          </div>
        )}
        {isLoading && !searches ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map(i => (
              <Card key={i} className="h-64 animate-pulse bg-muted/20" />
            ))}
          </div>
        ) : (
          <div className="space-y-10">
            {activeSearches.length > 0 && (
              <section>
                <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-4">Active Searches</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {activeSearches.map(search => (
                    <SearchCard 
                      key={search.id} 
                      search={search} 
                       onRun={(e) => handleRun(search, e)}
                       busy={deleteSearch.isPending || duplicateSearch.isPending || runSearch.isPending || setStatus.isPending}
                      onDuplicate={() => {
                        duplicateSearch.mutate({ id: search.id, name: `${search.name} (Copy)` }, {
                          onSuccess: () => toast({ title: "Workspace duplicated" }),
                          onError: (err) => toast({ title: "Error", description: err.message, variant: "destructive" })
                        })
                      }}
                      onPause={() => {
                        setStatus.mutate({ id: search.id, status: "paused" }, {
                          onSuccess: () => toast({ title: "Workspace paused", description: "Alerts and automatic runs stopped." }),
                          onError: (err) => toast({ title: "Error", description: err.message, variant: "destructive" })
                        })
                      }}
                      onDelete={() => {
                        if (confirm("Are you sure you want to delete this workspace? This cannot be undone.")) {
                          deleteSearch.mutate(search.id, {
                            onSuccess: () => toast({ title: "Workspace deleted" }),
                            onError: (err) => toast({ title: "Error", description: err.message, variant: "destructive" })
                          })
                        }
                      }}
                    />
                  ))}
                </div>
              </section>
            )}

            {pausedSearches.length > 0 && (
              <section>
                <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-4">Paused Searches</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {pausedSearches.map(search => (
                    <SearchCard 
                      key={search.id} 
                      search={search} 
                       onRun={(e) => handleRun(search, e)}
                       busy={deleteSearch.isPending || duplicateSearch.isPending || runSearch.isPending || setStatus.isPending}
                      onDuplicate={() => {
                        duplicateSearch.mutate({ id: search.id, name: `${search.name} (Copy)` }, {
                          onSuccess: () => toast({ title: "Workspace duplicated" }),
                          onError: (err) => toast({ title: "Error", description: err.message, variant: "destructive" })
                        })
                      }}
                      onResume={() => {
                        setStatus.mutate({ id: search.id, status: "active" }, {
                          onSuccess: () => toast({ title: "Workspace active", description: "Alerts and automatic runs resumed." }),
                          onError: (err) => toast({ title: "Error", description: err.message, variant: "destructive" })
                        })
                      }}
                      onDelete={() => {
                        if (confirm("Are you sure you want to delete this workspace? This cannot be undone.")) {
                          deleteSearch.mutate(search.id, {
                            onSuccess: () => toast({ title: "Workspace deleted" }),
                            onError: (err) => toast({ title: "Error", description: err.message, variant: "destructive" })
                          })
                        }
                      }}
                    />
                  ))}
                </div>
              </section>
            )}

            {searches && activeSearches.length === 0 && pausedSearches.length === 0 && (
              <div className="text-center py-20 border-2 border-dashed border-border rounded-lg">
                <Target className="w-12 h-12 text-muted-foreground/50 mx-auto mb-4" />
                <h3 className="text-lg font-medium">No workspaces yet</h3>
                <p className="text-muted-foreground text-sm mt-1 mb-4">Create a buyer requirement workspace to begin screening.</p>
                <Button onClick={() => setIsCreateOpen(true)} variant="outline">
                  Create Workspace
                </Button>
              </div>
            )}
          </div>
        )}
      </main>

      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>New Buyer Workspace</DialogTitle>
            <DialogDescription>
              Name this requirement profile (e.g., "Midland Park Electric Co."). You can configure exact criteria inside.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Input
              placeholder="Workspace Name"
              value={newSearchName}
              onChange={(e) => setNewSearchName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleCreate()}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCreateOpen(false)}>Cancel</Button>
             <Button onClick={handleCreate} disabled={!newSearchName.trim() || createSearch.isPending}>
               {createSearch.isPending ? "Creating…" : "Create"}
             </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SearchCard({ 
  search, 
  onRun, 
  onDuplicate, 
  onPause, 
  onResume, 
  onDelete,
  busy
}: { 
  search: BuyerSearch;
  onRun: (e: React.MouseEvent) => void;
  onDuplicate: () => void;
  onPause?: () => void;
  onResume?: () => void;
  onDelete: () => void;
  busy?: boolean;
}) {
  const [, setLocation] = useLocation();

  return (
    <Card 
      onClick={() => setLocation(`/buyer-searches/${search.id}`)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          setLocation(`/buyer-searches/${search.id}`);
        }
      }}
      role="link"
      tabIndex={0}
      aria-label={`Open workspace ${search.name}`}
      className="hover-elevate cursor-pointer transition-all border-border hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none group h-full flex flex-col"
    >
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between">
            <div className="flex flex-col gap-1.5">
              <Badge variant={search.status === 'active' ? "default" : "secondary"} className="w-fit text-[10px] uppercase font-bold tracking-widest px-1.5 py-0">
                {search.status}
              </Badge>
              <CardTitle className="text-lg leading-tight line-clamp-2">
                {search.name}
              </CardTitle>
            </div>
            
            <DropdownMenu>
              <DropdownMenuTrigger asChild onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
                <Button variant="ghost" size="icon" aria-label={`Actions for ${search.name}`} disabled={busy} className="h-8 w-8 -mr-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                  <span className="sr-only">Open menu</span>
                  <div className="flex gap-0.5">
                    <span className="w-1 h-1 bg-foreground/70 rounded-full" />
                    <span className="w-1 h-1 bg-foreground/70 rounded-full" />
                    <span className="w-1 h-1 bg-foreground/70 rounded-full" />
                  </div>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-[160px]">
                <DropdownMenuItem onClick={(e) => { e.preventDefault(); e.stopPropagation(); onDuplicate(); }}>
                  <Copy className="w-4 h-4 mr-2" /> Duplicate
                </DropdownMenuItem>
                {onPause && (
                  <DropdownMenuItem onClick={(e) => { e.preventDefault(); e.stopPropagation(); onPause(); }}>
                    <PauseCircle className="w-4 h-4 mr-2" /> Pause Alerts
                  </DropdownMenuItem>
                )}
                {onResume && (
                  <DropdownMenuItem onClick={(e) => { e.preventDefault(); e.stopPropagation(); onResume(); }}>
                    <CheckCircle2 className="w-4 h-4 mr-2" /> Resume Alerts
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem 
                  className="text-destructive focus:text-destructive" 
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); onDelete(); }}
                >
                  <Trash2 className="w-4 h-4 mr-2" /> Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </CardHeader>
        <CardContent className="pb-4 flex-1">
          <div className="space-y-3">
            <div className="text-sm font-mono bg-muted/30 p-2 rounded-md border border-border/50 text-muted-foreground break-words">
              <div className="line-clamp-2">{search.criteria.anchorAddress}</div>
              {search.criteria.maxDrivingMiles && <div className="mt-1">&le; {search.criteria.maxDrivingMiles}mi driving</div>}
            </div>
            <div className="flex flex-wrap gap-1">
              {search.criteria.allowedClasses.map(cls => (
                <Badge key={cls} variant="outline" className="text-[10px] text-muted-foreground/80 border-border/50 capitalize">
                  {cls}
                </Badge>
              ))}
            </div>
          </div>
        </CardContent>
        <CardFooter className="pt-0 flex items-center justify-between border-t border-border/50 bg-muted/10 p-3 mt-auto">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock className="w-3.5 h-3.5" />
            {search.lastRunAt ? (
              <span>Ran {formatDistanceToNow(new Date(search.lastRunAt), { addSuffix: true })}</span>
            ) : (
              <span>Never run</span>
            )}
          </div>
          <Button 
            size="sm" 
            variant="secondary" 
            className="h-7 text-xs font-semibold"
            onClick={onRun}
             disabled={search.status === 'paused' || busy}
            title={search.status === 'paused' ? "Resume workspace to run" : "Run screening"}
          >
            {search.status === 'paused' ? (
              <>Paused</>
            ) : (
              <><Play className="w-3.5 h-3.5 mr-1" /> Run</>
            )}
          </Button>
        </CardFooter>
      </Card>
  );
}