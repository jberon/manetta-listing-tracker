import {
  Activity,
  Bell,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit,
  Filter,
  LayoutList,
  Map as MapIcon,
  Moon,
  Play,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import "./_group.css";

const candidates = [
  {
    address: "7 Industrial Road, Pequannock, NJ",
    source: "commercial",
    price: "$895,000",
    miles: "6.7 road mi",
    type: "industrial",
    zoning: "business use unconfirmed",
    grade: "C",
    label: "Possible",
    color: "sky",
    why: "Official zoning evidence is still needed to confirm electrical contractor operations; the listed building and lot appear large enough for the complete site program.",
  },
  {
    address: "80 Oak Street, Norwood, NJ",
    source: "commercial",
    price: "$1,100,000",
    miles: "Route not confirmed",
    type: "commercial",
    zoning: "zoning unknown",
    grade: "D",
    label: "Long shot",
    color: "amber",
    why: "The route and intended-use compatibility are unconfirmed, so this property cannot qualify as a top pick yet.",
  },
  {
    address: "39 Godwin Avenue, Ridgewood, NJ",
    source: "on-market",
    price: "$999,000",
    miles: "2.3 road mi",
    type: "mixed-use",
    zoning: "conditional",
    grade: "D",
    label: "Long shot",
    color: "amber",
    why: "Mixed-use classification is allowed, but contractor storage and fleet parking require municipal confirmation.",
  },
];

function CandidateRow({ candidate, rank }: { candidate: typeof candidates[number]; rank: number }) {
  const isSky = candidate.color === "sky";
  return (
    <div className="group w-full border-b border-border bg-background last:border-0">
      <div className="relative flex cursor-pointer items-stretch transition-colors hover:bg-muted/30">
        <div className={`w-1 shrink-0 ${isSky ? "bg-sky-500" : "bg-amber-500"}`} />
        <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-2 px-5 py-4">
          <div className="min-w-0">
            <div className="flex min-w-0 items-baseline gap-2">
              <span className="shrink-0 text-[11px] font-semibold tabular-nums text-muted-foreground">#{rank}</span>
              <h4 className="truncate text-[15px] font-semibold text-foreground">{candidate.address}</h4>
              <span className="hidden shrink-0 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground sm:inline">{candidate.source}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
              <span className="font-semibold text-foreground">{candidate.price}</span><span>·</span>
              <span>{candidate.miles}</span><span>·</span>
              <span className="capitalize">{candidate.type}</span><span>·</span>
              <span className="font-medium text-foreground">{candidate.zoning}</span>
            </div>
            <p className="mt-2 line-clamp-1 text-xs leading-5 text-muted-foreground">
              <span className="font-medium text-foreground">Why: </span>{candidate.why}
            </p>
          </div>
          <span className={`h-fit rounded-full border px-2.5 py-1 text-xs font-semibold ${
            isSky
              ? "border-sky-500/25 bg-sky-500/10 text-sky-700"
              : "border-amber-500/25 bg-amber-500/10 text-amber-800"
          }`}>Grade {candidate.grade} · {candidate.label}</span>
          <div className="flex items-center justify-end gap-1 text-xs font-semibold text-foreground">
            <span>Review</span><ChevronRight className="h-4 w-4" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function Current() {
  return (
    <div className="buyer-criteria-current min-h-screen bg-background text-foreground flex flex-col">
      <header className="sticky top-0 z-50 border-b border-border bg-background/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-2 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-4">
            <Button variant="ghost" size="icon" aria-label="Back to workspaces" className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="truncate text-lg font-semibold">Midland Park Electrical Company</h1>
              <Badge className="hidden text-[10px] uppercase sm:inline-flex">active</Badge>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="outline" size="sm" className="gap-1.5"><Activity className="h-3.5 w-3.5" /><span className="hidden sm:inline">Health</span></Button>
            <Button variant="outline" size="sm" aria-label="View notifications" className="relative gap-1.5">
              <Bell className="h-3.5 w-3.5" /><span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-destructive" />
            </Button>
            <Button size="sm" className="min-w-[90px] gap-1.5">
              <Play className="h-3.5 w-3.5" /><span className="hidden sm:inline">Run</span>
            </Button>
            <div className="ml-2 hidden border-l border-border pl-4 sm:block">
              <Button variant="ghost" size="icon" className="h-8 w-8"><Moon className="h-4 w-4" /></Button>
            </div>
          </div>
        </div>
      </header>

      <div className="flex items-center justify-center gap-2 border-b border-primary/20 bg-primary/5 px-4 py-2 text-center text-xs text-primary">
        <div className="h-3 w-3 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        Screening in progress. Results will appear automatically.
      </div>

      <main className="mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 gap-6 p-4 sm:p-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-3">
          <Card className="border-border">
            <CardHeader className="bg-muted/10 pb-3">
              <div className="flex items-center justify-between gap-3">
                <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                  <Filter className="h-4 w-4 text-primary" />Current Criteria
                </CardTitle>
                <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs"><Edit className="h-3 w-3" />Edit</Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 pt-4 text-sm">
              <div>
                <span className="mb-1 block text-xs uppercase tracking-wider text-muted-foreground">Anchor</span>
                <span className="font-medium">135 Greenwood Ave, Midland Park, NJ</span>
                <div className="mt-0.5 text-muted-foreground">≤ 7 miles</div>
              </div>
              <div>
                <span className="mb-1 block text-xs uppercase tracking-wider text-muted-foreground">Classes</span>
                <div className="flex flex-wrap gap-1">
                  {["commercial", "industrial", "mixed-use", "land"].map(item => <Badge key={item} variant="secondary" className="text-[10px] capitalize">{item}</Badge>)}
                </div>
                <div className="mt-2 text-xs text-muted-foreground">Single-unit properties only</div>
                <div className="mt-3 grid gap-2 border-t border-border/50 pt-3 text-xs">
                  <div><span className="text-muted-foreground">Location/use preference</span><div className="font-medium text-foreground">Business-compatible sites required</div></div>
                  <div><span className="text-muted-foreground">Residential fallback</span><div className="font-medium text-foreground">Excluded</div></div>
                </div>
                <div className="mt-3 rounded-md border border-border/60 p-3 text-xs leading-5 text-muted-foreground">
                  <div className="font-medium text-foreground">2,000 sqft single-story building + 7,000 sqft parking/circulation</div>
                  <div>35% additional site reserve. Screening only; final zoning and engineered site-plan review required.</div>
                </div>
              </div>
              <div className="border-t border-border/50 pt-2">
                <span className="mb-1 block text-xs uppercase tracking-wider text-muted-foreground">Budgets</span>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div><span className="text-muted-foreground">All-in Max</span><div className="font-mono">$1.2M</div></div>
                  <div><span className="text-muted-foreground">Land Allow.</span><div className="font-mono">$300k</div></div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-border bg-primary/5">
            <CardContent className="p-4">
              <h3 className="mb-1 text-sm font-semibold">Feasibility Grades</h3>
              <p className="mb-3 text-xs text-muted-foreground">A–B grades require identified evidence that the intended business use is permitted and the complete site program fits.</p>
              <div className="space-y-4">
                <div><div className="mb-1 flex justify-between text-sm"><span className="font-medium">Top Picks · A–B</span><span className="font-mono">0</span></div><Progress value={0} className="h-1.5" /></div>
                <div><div className="mb-1 flex justify-between text-sm"><span className="text-muted-foreground">Possible · C</span><span className="font-mono text-muted-foreground">3</span></div><Progress value={25} className="h-1.5 bg-muted" /></div>
                <div><div className="mb-1 flex justify-between text-sm"><span className="text-muted-foreground">Long Shots · D–F</span><span className="font-mono text-muted-foreground">9</span></div><Progress value={75} className="h-1.5 bg-muted" /></div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="flex min-h-[500px] flex-col lg:col-span-9 lg:h-[calc(100vh-100px)] lg:min-h-[600px]">
          <Tabs defaultValue="ranked" className="flex flex-1 flex-col">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <TabsList className="grid h-10 w-full grid-cols-4 sm:flex sm:w-auto">
                <TabsTrigger value="ranked" className="px-2 text-xs sm:px-4 sm:text-sm">Ranked <Badge variant="secondary" className="ml-1 bg-background sm:ml-2">12</Badge></TabsTrigger>
                <TabsTrigger value="top" className="px-2 text-xs sm:px-4 sm:text-sm">A–B <Badge variant="secondary" className="ml-1 bg-background sm:ml-2">0</Badge></TabsTrigger>
                <TabsTrigger value="possible" className="px-2 text-xs sm:px-4 sm:text-sm">C <Badge variant="secondary" className="ml-1 bg-background sm:ml-2">3</Badge></TabsTrigger>
                <TabsTrigger value="long" className="px-2 text-xs sm:px-4 sm:text-sm">D–F <Badge variant="secondary" className="ml-1 bg-background sm:ml-2">9</Badge></TabsTrigger>
              </TabsList>
              <div className="flex items-center gap-4 self-end sm:self-auto">
                <div className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex"><Clock className="h-3.5 w-3.5" />Last run: 18 minutes ago</div>
                <ToggleGroup type="single" defaultValue="list" size="sm" className="h-9">
                  <ToggleGroupItem value="list" aria-label="List view"><LayoutList className="h-4 w-4" /></ToggleGroupItem>
                  <ToggleGroupItem value="map" aria-label="Map view"><MapIcon className="h-4 w-4" /></ToggleGroupItem>
                </ToggleGroup>
              </div>
            </div>
            <div className="flex flex-1 flex-col overflow-hidden rounded-md border border-border bg-card">
              <TabsContent value="ranked" className="m-0 min-h-0 flex-1 overflow-hidden p-0">
                <div className="h-full overflow-auto divide-y divide-border">
                  {candidates.map((candidate, index) => <CandidateRow key={candidate.address} candidate={candidate} rank={index + 1} />)}
                </div>
              </TabsContent>
              <TabsContent value="top" className="m-0 p-8 text-center text-sm text-muted-foreground">No properties currently grade A or B.</TabsContent>
              <TabsContent value="possible" className="m-0 p-0">{candidates.slice(0, 1).map((candidate, index) => <CandidateRow key={candidate.address} candidate={candidate} rank={index + 1} />)}</TabsContent>
              <TabsContent value="long" className="m-0 p-0">{candidates.slice(1).map((candidate, index) => <CandidateRow key={candidate.address} candidate={candidate} rank={index + 1} />)}</TabsContent>
            </div>
          </Tabs>
        </div>
      </main>
    </div>
  );
}