import { useEffect, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ExternalLink, MapPin } from "lucide-react";
import type { BuyerSearchCriteria } from "@shared/schema";
import type { BuyerSearchResultRow } from "@/hooks/use-buyer-searches";
import { evaluateBuyerFit, type BuyerFitGrade } from "@/lib/buyer-fit-score";

delete (L.Icon.Default.prototype as unknown as { _getIconUrl?: () => void })._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png",
  iconUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png",
  shadowUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png",
});

const gradeColors: Record<BuyerFitGrade, string> = {
  A: "#10b981",
  B: "#22c55e",
  C: "#3b82f6",
  D: "#f59e0b",
  F: "#f43f5e",
};

function createCustomIcon(grade: BuyerFitGrade) {
  const color = gradeColors[grade];
  return L.divIcon({
    className: "custom-marker",
    html: `<div style="
      background-color: ${color};
      width: 24px;
      height: 24px;
      border-radius: 50%;
      border: 3px solid white;
      box-shadow: 0 2px 4px rgba(0,0,0,0.3);
    "></div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    popupAnchor: [0, -12],
  });
}

const anchorIcon = L.divIcon({
  className: "buyer-search-anchor",
  html: `<div style="width:22px;height:22px;border-radius:4px;background:#0f172a;border:4px solid white;box-shadow:0 0 0 2px #0f172a,0 4px 10px rgba(0,0,0,.28)"></div>`,
  iconSize: [22, 22],
  iconAnchor: [11, 11],
  popupAnchor: [0, -12],
});

function isAdministrativeWardLabel(value?: string | null) {
  return Boolean(value && /^\s*(?:\d+(?:st|nd|rd|th)\s+ward|ward\s+\d+)\s*$/i.test(value));
}

function MapBoundsHandler({ data, anchor }: { data: BuyerSearchResultRow[]; anchor?: [number, number] }) {
  const map = useMap();
  const hasFit = useRef(false);
  
  useEffect(() => {
    if (hasFit.current) return;
    const validData = data.filter(d => Number.isFinite(d.candidate.latitude) && Number.isFinite(d.candidate.longitude));
    if (validData.length === 0) return;
    
    const points = validData.map(
      d => [d.candidate.latitude!, d.candidate.longitude!] as [number, number],
    );
    if (anchor) points.push(anchor);
    const bounds = L.latLngBounds(points);
    
    map.fitBounds(bounds, { padding: [50, 50] });
    hasFit.current = true;
  }, [data, anchor, map]);
  
  return null;
}

export function CandidateMap({
  data,
  criteria,
  searchId,
}: {
  data: BuyerSearchResultRow[];
  criteria: BuyerSearchCriteria;
  searchId: string;
}) {
  const validData = data.filter(d => Number.isFinite(d.candidate.latitude) && Number.isFinite(d.candidate.longitude));
  const unmappedCount = data.length - validData.length;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedRoute, setSelectedRoute] = useState<{
    resultId: string;
    geometry: Array<[number, number]> | null;
  } | null>(null);
  const [routeStatus, setRouteStatus] = useState<{
    resultId: string;
    state: "loading" | "loaded" | "error";
    message?: string;
  } | null>(null);
  const routeCache = useRef(new Map<string, Array<[number, number]> | null>());
  const anchor = Number.isFinite(criteria.anchorLatitude) && Number.isFinite(criteria.anchorLongitude)
    ? [criteria.anchorLatitude, criteria.anchorLongitude] as [number, number]
    : undefined;
  const selectedDistanceEvaluation = selectedId
    ? data.find(row => row.result.id === selectedId)?.result.evaluations.find(
        evaluation => evaluation.requirement === "drivingDistance",
      )
    : undefined;
  const selectedStraightLinePrefilter = selectedDistanceEvaluation?.evidence &&
    typeof selectedDistanceEvaluation.evidence === "object" &&
    (selectedDistanceEvaluation.evidence as { status?: unknown }).status === "straight_line_prefilter";
  
  const formatPrice = (price: number | null) => {
    if (!price) return "Unknown Price";
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(price);
  };

  const defaultCenter: [number, number] = anchor || [40.7749, -74.4194];

  useEffect(() => {
    if (!selectedId) {
      setSelectedRoute(null);
      setRouteStatus(null);
      return;
    }
    if (selectedStraightLinePrefilter) {
      routeCache.current.set(selectedId, null);
      setSelectedRoute({ resultId: selectedId, geometry: null });
      setRouteStatus({
        resultId: selectedId,
        state: "error",
        message: "Straight-line lower bound exceeds the target; no road route was requested.",
      });
      return;
    }
    const cached = routeCache.current.get(selectedId);
    if (cached !== undefined) {
      setSelectedRoute({ resultId: selectedId, geometry: cached });
      setRouteStatus({
        resultId: selectedId,
        state: cached?.length ? "loaded" : "error",
        ...(cached?.length ? {} : { message: "Actual road route geometry is unavailable." }),
      });
      return;
    }
    const controller = new AbortController();
    setRouteStatus({ resultId: selectedId, state: "loading" });
    void fetch(
      `/api/buyer-searches/${encodeURIComponent(searchId)}/results/${encodeURIComponent(selectedId)}/route`,
      { credentials: "include", signal: controller.signal },
    )
      .then(async response => {
        if (!response.ok) throw new Error(`Route request failed (${response.status})`);
        return response.json() as Promise<{ routeGeometry: Array<[number, number]> | null }>;
      })
      .then(({ routeGeometry }) => {
        const geometry = Array.isArray(routeGeometry)
          ? routeGeometry.filter(point =>
              Array.isArray(point) &&
              point.length >= 2 &&
              Number.isFinite(point[0]) &&
              Number.isFinite(point[1]),
            ).map(point => [point[0], point[1]] as [number, number])
          : null;
        routeCache.current.set(selectedId, geometry);
        setSelectedRoute({ resultId: selectedId, geometry });
        setRouteStatus({
          resultId: selectedId,
          state: geometry?.length ? "loaded" : "error",
          ...(geometry?.length ? {} : { message: "Actual road route geometry is unavailable." }),
        });
      })
      .catch(error => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        routeCache.current.set(selectedId, null);
        setSelectedRoute({ resultId: selectedId, geometry: null });
        setRouteStatus({
          resultId: selectedId,
          state: "error",
          message: error instanceof Error ? error.message : "Road route request failed.",
        });
      });
    return () => controller.abort();
  }, [searchId, selectedId, selectedStraightLinePrefilter]);
  
  if (validData.length === 0) {
    return (
     <div className="h-full w-full flex flex-col items-center justify-center bg-muted/30 p-4 text-center">
        <MapPin className="h-12 w-12 mx-auto mb-3 text-muted-foreground/50" />
        <p className="text-sm text-muted-foreground">No properties with location data available.</p>
        <p className="text-xs text-muted-foreground mt-1">{data.length} candidate{data.length === 1 ? "" : "s"} could not be mapped.</p>
      </div>
    );
  }

  return (
    <MapContainer
      center={defaultCenter}
      zoom={10}
      className="h-full w-full"
      style={{ minHeight: "400px" }}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <MapBoundsHandler data={validData} anchor={anchor} />
      {anchor && (
        <Marker
          position={anchor}
          icon={anchorIcon}
          title={`Search anchor: ${criteria.anchorAddress}`}
          zIndexOffset={-1000}
        >
          <Popup>
            <div className="min-w-[180px]">
              <strong>Search anchor</strong>
              <p className="mt-1 text-sm">{criteria.anchorAddress}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Routes shown are actual road paths; no straight-line radius is implied.
              </p>
            </div>
          </Popup>
        </Marker>
      )}
      {validData.filter(d => d.result.id === selectedId).map(d => {
        const fit = evaluateBuyerFit(d, criteria);
        return selectedRoute?.resultId === d.result.id && selectedRoute.geometry?.length ? (
        <Polyline
          key={`route:${d.candidate.id}`}
          positions={selectedRoute.geometry}
          pathOptions={{ color: gradeColors[fit.grade], weight: 3, opacity: 0.55 }}
        />
        ) : null;
      })}
      
      {validData.map((d) => {
        const fit = evaluateBuyerFit(d, criteria);
        const industrialEvaluation = d.result.evaluations.find(item => item.requirement === "industrialSuitability");
        const industrialSignal = industrialEvaluation?.detail;
        const industrialEvidence = industrialEvaluation?.evidence && typeof industrialEvaluation.evidence === "object"
          ? industrialEvaluation.evidence as { confidence?: string; source?: string }
          : undefined;
        const zoningEvaluation = d.result.evaluations.find(item => item.requirement === "businessZoningCompatibility");
        const zoning = zoningEvaluation?.evidence && typeof zoningEvaluation.evidence === "object"
          ? zoningEvaluation.evidence as { compatibility?: string; designation?: string; source?: string; observedAt?: string }
          : undefined;
        const siteProgram = d.result.evaluations.find(item => item.requirement === "completeSiteProgram");
        const distanceEvaluation = d.result.evaluations.find(item => item.requirement === "drivingDistance");
        const straightLinePrefilter = distanceEvaluation?.evidence &&
          typeof distanceEvaluation.evidence === "object" &&
          (distanceEvaluation.evidence as { status?: unknown }).status === "straight_line_prefilter"
          ? distanceEvaluation.evidence as { lowerBoundMiles?: number }
          : undefined;
        const rank = data.findIndex(row => row.candidate.id === d.candidate.id) + 1;
        const isSelected = d.result.id === selectedId;
        const selectedRouteStatus = routeStatus?.resultId === d.result.id ? routeStatus : undefined;
        return (
          <Marker
            key={d.candidate.id}
            position={[d.candidate.latitude!, d.candidate.longitude!]}
            icon={createCustomIcon(fit.grade)}
            title={`#${rank} ${d.candidate.address} — Grade ${fit.grade}, score ${fit.score}`}
            zIndexOffset={(data.length - rank + 1) * 1000}
            riseOnHover
            riseOffset={1_000_000}
            eventHandlers={{
              click: (event: L.LeafletMouseEvent) => {
                setSelectedId(d.result.id);
                event.target.openPopup();
              },
            }}
          >
            <Popup>
              <div className="min-w-[200px] p-1">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <span className="font-bold text-lg">{formatPrice(d.candidate.askingPrice)}</span>
                  <Badge variant="outline" className="text-xs">
                    Grade {fit.grade} · {fit.score}
                  </Badge>
                </div>
                <p className="text-sm font-medium mb-1">#{rank} {d.candidate.address}</p>
                <p className="text-xs font-medium mb-1">{fit.label}</p>
                <div className="text-xs text-muted-foreground mb-3 flex flex-col gap-0.5">
                  <span>{d.candidate.normalizedClass || 'Unknown Type'}</span>
                   <span>
                     <strong>Road distance:</strong>{" "}
                     {d.result.drivingMiles == null ? "Not confirmed" : `${d.result.drivingMiles.toFixed(1)} miles`}
                   </span>
                   {isSelected && straightLinePrefilter && (
                     <span className="text-amber-700 dark:text-amber-300">
                       Straight-line lower bound {straightLinePrefilter.lowerBoundMiles?.toFixed(1) || "—"} miles exceeds the target; no road route requested. Retained as Grade F.
                     </span>
                   )}
                   {isSelected && !straightLinePrefilter && selectedRouteStatus?.state === "loading" && (
                     <span className="text-primary">Loading actual road route…</span>
                   )}
                   {isSelected && !straightLinePrefilter && selectedRouteStatus?.state === "loaded" && (
                     <span className="text-emerald-700 dark:text-emerald-300">Actual road route shown on map.</span>
                   )}
                   {isSelected && !straightLinePrefilter && selectedRouteStatus?.state === "error" && (
                     <span className="text-amber-700 dark:text-amber-300">
                       {selectedRouteStatus.message || "Road route geometry is unavailable."}
                     </span>
                   )}
                  <span>{d.candidate.buildingSqft ? `${d.candidate.buildingSqft.toLocaleString()} sqft` : ''}</span>
                  <span><strong>Zoning:</strong> {isAdministrativeWardLabel(zoning?.designation || d.candidate.zoning)
                     ? `Administrative label (${zoning?.designation || d.candidate.zoning}); district unconfirmed`
                     : zoning?.designation || d.candidate.zoning || "Not provided"}</span>
                  <span><strong>Intended-use compatibility:</strong> {zoning?.compatibility || "unknown"}</span>
                   {fit.residentialReview && (
                     <span className="font-medium text-amber-700 dark:text-amber-300">
                       <strong>Residential review:</strong> {fit.residentialWarning}
                     </span>
                   )}
                  <span><strong>Use:</strong> {zoningEvaluation?.detail || industrialSignal || "No authoritative use evidence."}</span>
                  <span>
                    <strong>Evidence source/date:</strong> {zoning?.source || d.candidate.source || "Not identified"} · {
                      zoning?.observedAt || d.candidate.freshnessAt
                        ? new Date(zoning?.observedAt || d.candidate.freshnessAt!).toLocaleDateString()
                        : "Date not provided"
                    }
                  </span>
                  <span><strong>Building program:</strong> {criteria.plannedBuildingSqft.toLocaleString()} sqft, single story</span>
                  <span><strong>Parking program:</strong> At least {criteria.siteCapacityMinVehicles} vehicles with {criteria.parkingProgramSqft.toLocaleString()} sqft reserved for parking and circulation</span>
                  <span><strong>Capacity status:</strong> {siteProgram?.status || "unknown"} · {siteProgram?.detail || "Not screened."}</span>
                  {fit.excluded && <span className="font-medium text-rose-700 dark:text-rose-300"><strong>Current criteria:</strong> Excluded — {fit.exclusionReasons[0]}</span>}
                  <span className="hidden">
                    {industrialEvidence?.source ? `${industrialEvidence.confidence || "low"} · ${industrialEvidence.source}` : ""}
                  </span>
                </div>

                {d.candidate.listingUrl && (
                  <a href={d.candidate.listingUrl} target="_blank" rel="noopener noreferrer">
                    <Button size="sm" variant="outline" className="w-full text-xs gap-1">
                      View Source <ExternalLink className="h-3 w-3" />
                    </Button>
                  </a>
                )}
              </div>
            </Popup>
          </Marker>
        );
      })}
      {unmappedCount > 0 && (
        <div className="leaflet-bottom leaflet-left">
          <div className="leaflet-control bg-background/95 border border-border rounded px-2 py-1 text-xs shadow">
            {unmappedCount} candidate{unmappedCount === 1 ? "" : "s"} not mapped (missing coordinates)
          </div>
        </div>
      )}
    </MapContainer>
  );
}