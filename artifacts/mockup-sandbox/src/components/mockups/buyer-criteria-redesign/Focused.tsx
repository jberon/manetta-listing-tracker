import { useState } from "react";
import {
  Activity,
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Edit3,
  LayoutList,
  Map as MapIcon,
  Play,
  Route,
  X,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import "./_group.css";

type Filter = "ranked" | "top" | "possible" | "long";

const candidates = [
  {
    address: "7 Industrial Road",
    town: "Pequannock, NJ",
    source: "Commercial listing",
    price: "$895,000",
    miles: "6.7 mi",
    type: "Industrial",
    zoning: "Business use unconfirmed",
    grade: "C",
    label: "Possible",
    why: "The building and lot appear large enough for the complete site program. Official zoning evidence is still needed to confirm electrical contractor operations.",
  },
  {
    address: "80 Oak Street",
    town: "Norwood, NJ",
    source: "Commercial listing",
    price: "$1,100,000",
    miles: "Route not confirmed",
    type: "Commercial",
    zoning: "Zoning unknown",
    grade: "D",
    label: "Long shot",
    why: "The route and intended-use compatibility are unconfirmed, so this property cannot qualify as a top pick yet.",
  },
  {
    address: "39 Godwin Avenue",
    town: "Ridgewood, NJ",
    source: "On market",
    price: "$999,000",
    miles: "2.3 mi",
    type: "Mixed-use",
    zoning: "Conditional",
    grade: "D",
    label: "Long shot",
    why: "Mixed-use classification is allowed, but contractor storage and fleet parking require municipal confirmation.",
  },
] as const;

const filters: { id: Filter; label: string; count: number }[] = [
  { id: "ranked", label: "Ranked", count: 12 },
  { id: "top", label: "A–B", count: 0 },
  { id: "possible", label: "C", count: 3 },
  { id: "long", label: "D–F", count: 9 },
];

export function Focused() {
  const [filter, setFilter] = useState<Filter>("ranked");
  const [criteriaOpen, setCriteriaOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [view, setView] = useState<"list" | "map">("list");

  const visible = filter === "possible"
    ? candidates.slice(0, 1)
    : filter === "long"
      ? candidates.slice(1)
      : filter === "top"
        ? []
        : candidates;

  return (
    <div className="min-h-[100dvh] bg-[#f4f7fa] font-['Geist'] text-[#122131]">
      <header className="sticky top-0 z-30 border-b border-[#d9e1e8] bg-[#f8fafc]/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1500px] items-center justify-between px-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-[#637487] transition-colors hover:bg-[#e9eff4] hover:text-[#102338]" aria-label="Back to searches">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="truncate text-[15px] font-semibold tracking-[-0.015em] sm:text-base">Midland Park Electrical Company</div>
              <div className="hidden text-[10px] font-medium uppercase tracking-[0.15em] text-[#738396] sm:block">Buyer search · Active</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Button variant="ghost" size="sm" className="hidden h-8 gap-1.5 text-xs text-[#526579] sm:flex"><Activity className="h-3.5 w-3.5" />Health</Button>
            <Button variant="ghost" size="icon" className="relative h-8 w-8 text-[#526579]" aria-label="Notifications">
              <Bell className="h-4 w-4" /><span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#c75245]" />
            </Button>
            <Button size="sm" className="h-8 gap-1.5 rounded-md bg-[#075b9f] px-3 text-xs text-[#f7fbff] shadow-none hover:bg-[#064d86]">
              <Play className="h-3.5 w-3.5 fill-current" />Run
            </Button>
          </div>
        </div>
      </header>

      <div className="border-b border-[#b9d4e8] bg-[#e8f3fa] px-4 py-1.5 text-center text-[11px] font-medium text-[#075b9f]">
        <span className="mr-2 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-[#1673b8]" />
        Screening in progress · results update automatically
      </div>

      <main className="mx-auto max-w-[1500px] px-3 pb-8 pt-4 sm:px-6 sm:pt-5">
        <section className="mb-5 overflow-hidden rounded-lg border border-[#d3dde6] bg-[#fbfcfd]">
          <div className="flex min-h-14 items-center gap-3 px-3 py-2.5 sm:px-4">
            <div className="hidden h-8 w-8 shrink-0 place-items-center rounded-md bg-[#e6f0f7] text-[#075b9f] sm:grid"><Route className="h-4 w-4" /></div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="text-[13px] font-semibold">135 Greenwood Ave, Midland Park</span>
                <span className="text-xs text-[#65778a]">within 7 road miles</span>
              </div>
              <div className="mt-0.5 truncate text-[11px] text-[#65778a] sm:text-xs">
                Commercial, industrial, mixed-use, land · single-unit · business use required · residential excluded
              </div>
            </div>
            <div className="hidden items-center gap-5 border-l border-[#dce4eb] pl-5 md:flex">
              <div><div className="text-[10px] uppercase tracking-wider text-[#7a8999]">All-in max</div><div className="font-['Geist_Mono'] text-xs font-semibold">$1.2M</div></div>
              <div><div className="text-[10px] uppercase tracking-wider text-[#7a8999]">Site program</div><div className="font-['Geist_Mono'] text-xs font-semibold">9,000 sqft + 35%</div></div>
            </div>
            <button onClick={() => setCriteriaOpen(!criteriaOpen)} className="flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-semibold text-[#075b9f] transition-colors hover:bg-[#e8f2f9]" aria-expanded={criteriaOpen}>
              Criteria <ChevronDown className={`h-3.5 w-3.5 transition-transform ${criteriaOpen ? "rotate-180" : ""}`} />
            </button>
            <button onClick={() => setEditing(true)} className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-[#cfd9e2] text-[#526579] transition-colors hover:border-[#8eb8d6] hover:bg-[#edf5fa] hover:text-[#075b9f]" aria-label="Edit criteria">
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          </div>
          {criteriaOpen && (
            <div className="grid gap-4 border-t border-[#dce4eb] bg-[#f6f9fb] px-4 py-3 text-xs sm:grid-cols-3">
              <div><div className="mb-1 font-semibold text-[#26394c]">Property</div><p className="leading-5 text-[#65778a]">Commercial, industrial, mixed-use, or land. Single-unit properties only.</p></div>
              <div><div className="mb-1 font-semibold text-[#26394c]">Use test</div><p className="leading-5 text-[#65778a]">Business-compatible site required. Residential fallback excluded.</p></div>
              <div><div className="mb-1 font-semibold text-[#26394c]">Development test</div><p className="leading-5 text-[#65778a]">2,000 sqft building + 7,000 sqft parking/circulation + 35% reserve. Land allowance $300k.</p></div>
            </div>
          )}
        </section>

        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-[-0.03em] sm:text-2xl">Ranked properties</h2>
            <p className="mt-0.5 text-xs text-[#6b7c8e]">Best available fit first. Evidence gaps lower the grade.</p>
          </div>
          <div className="hidden items-center gap-1 text-[11px] text-[#738396] sm:flex"><Clock3 className="h-3.5 w-3.5" />Last run 18 min ago</div>
        </div>

        <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#d3dde6]">
          <div className="flex min-w-0 overflow-x-auto">
            {filters.map(item => (
              <button key={item.id} onClick={() => setFilter(item.id)} className={`relative flex h-10 shrink-0 items-center gap-1.5 px-3 text-xs font-semibold transition-colors sm:px-4 ${filter === item.id ? "text-[#075b9f]" : "text-[#6a7b8c] hover:text-[#26394c]"}`}>
                {item.label}<span className={`font-['Geist_Mono'] text-[10px] ${filter === item.id ? "text-[#075b9f]" : "text-[#8794a1]"}`}>{item.count}</span>
                {filter === item.id && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-[#075b9f]" />}
              </button>
            ))}
          </div>
          <div className="flex shrink-0 rounded-md border border-[#cfd9e2] bg-[#fbfcfd] p-0.5">
            <button onClick={() => setView("list")} className={`grid h-7 w-7 place-items-center rounded ${view === "list" ? "bg-[#e4eef5] text-[#075b9f]" : "text-[#718294]"}`} aria-label="List view"><LayoutList className="h-3.5 w-3.5" /></button>
            <button onClick={() => setView("map")} className={`grid h-7 w-7 place-items-center rounded ${view === "map" ? "bg-[#e4eef5] text-[#075b9f]" : "text-[#718294]"}`} aria-label="Map view"><MapIcon className="h-3.5 w-3.5" /></button>
          </div>
        </div>

        {view === "map" ? (
          <div className="grid min-h-[430px] place-items-center rounded-lg border border-[#d3dde6] bg-[#eaf0f4] text-center">
            <div><MapIcon className="mx-auto mb-3 h-6 w-6 text-[#53758f]" /><p className="text-sm font-semibold">Map view</p><p className="mt-1 text-xs text-[#6b7c8e]">12 parcels within the Midland Park search area</p></div>
          </div>
        ) : visible.length === 0 ? (
          <div className="grid min-h-60 place-items-center rounded-lg border border-[#d3dde6] bg-[#fbfcfd] p-8 text-center">
            <div><div className="text-sm font-semibold">No proven fits yet</div><p className="mt-1 max-w-sm text-xs leading-5 text-[#6b7c8e]">No property has enough zoning and site evidence for an A or B grade. Screening is still in progress.</p></div>
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border border-[#d3dde6] bg-[#fbfcfd]">
            {visible.map((candidate, index) => {
              const possible = candidate.grade === "C";
              return (
                <button key={candidate.address} className="group grid w-full grid-cols-[32px_minmax(0,1fr)_auto] gap-x-2 border-b border-[#e0e6ec] px-3 py-3 text-left transition-colors last:border-0 hover:bg-[#f0f6fa] sm:grid-cols-[42px_minmax(0,1fr)_170px_28px] sm:gap-x-3 sm:px-4 sm:py-4">
                  <div className="pt-0.5 font-['Geist_Mono'] text-[11px] font-medium text-[#83909e]">{String(index + 1).padStart(2, "0")}</div>
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-baseline gap-2"><span className="truncate text-sm font-semibold tracking-[-0.01em] sm:text-[15px]">{candidate.address}</span><span className="hidden text-xs text-[#738396] md:inline">{candidate.town}</span></div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-[#65778a] sm:text-xs">
                      <span className="font-['Geist_Mono'] font-semibold text-[#26394c]">{candidate.price}</span><span>·</span><span>{candidate.miles}</span><span>·</span><span>{candidate.type}</span>
                    </div>
                    <p className="mt-2 line-clamp-2 max-w-4xl text-[11px] leading-[1.45] text-[#6a7b8c] sm:text-xs sm:leading-5"><span className="font-semibold text-[#3a4d60]">Decision note: </span>{candidate.why}</p>
                  </div>
                  <div className="col-start-2 mt-2 flex items-center gap-2 self-start sm:col-start-3 sm:row-start-1 sm:mt-0 sm:block sm:text-right">
                    <Badge className={`border px-2 py-0.5 text-[10px] font-semibold shadow-none ${possible ? "border-[#9bc4df] bg-[#e6f2f9] text-[#075b9f]" : "border-[#dccd9f] bg-[#f7f2e4] text-[#79621f]"}`}>Grade {candidate.grade} · {candidate.label}</Badge>
                    <div className="mt-0 text-[10px] text-[#7a8999] sm:mt-2">{candidate.zoning}</div>
                  </div>
                  <ChevronRight className="hidden h-4 w-4 self-center text-[#8796a5] transition-transform group-hover:translate-x-0.5 sm:block" />
                </button>
              );
            })}
          </div>
        )}
      </main>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#102338]/30 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Edit criteria">
          <div className="w-full max-w-lg rounded-t-xl bg-[#fbfcfd] p-5 shadow-2xl sm:rounded-xl">
            <div className="flex items-start justify-between"><div><h3 className="text-lg font-semibold tracking-tight">Edit search criteria</h3><p className="mt-1 text-xs text-[#6b7c8e]">Changes will mark current grades for review.</p></div><button onClick={() => setEditing(false)} className="grid h-8 w-8 place-items-center rounded-md hover:bg-[#e9eff4]" aria-label="Close"><X className="h-4 w-4" /></button></div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="text-xs font-semibold">Driving radius<input defaultValue="7" className="mt-1.5 h-10 w-full rounded-md border border-[#cbd7e1] bg-[#f7f9fb] px-3 font-['Geist_Mono'] text-sm outline-none focus:border-[#2776ad]" /></label>
              <label className="text-xs font-semibold">All-in maximum<input defaultValue="$1,200,000" className="mt-1.5 h-10 w-full rounded-md border border-[#cbd7e1] bg-[#f7f9fb] px-3 font-['Geist_Mono'] text-sm outline-none focus:border-[#2776ad]" /></label>
              <label className="text-xs font-semibold sm:col-span-2">Anchor address<input defaultValue="135 Greenwood Ave, Midland Park, NJ" className="mt-1.5 h-10 w-full rounded-md border border-[#cbd7e1] bg-[#f7f9fb] px-3 text-sm outline-none focus:border-[#2776ad]" /></label>
            </div>
            <div className="mt-6 flex justify-end gap-2"><Button variant="outline" onClick={() => setEditing(false)}>Cancel</Button><Button className="bg-[#075b9f] text-[#f7fbff] hover:bg-[#064d86]" onClick={() => setEditing(false)}>Save criteria</Button></div>
          </div>
        </div>
      )}
    </div>
  );
}