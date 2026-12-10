import { useEffect, useRef } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { type ApiListing } from "@shared/schema";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ExternalLink, MapPin } from "lucide-react";

delete (L.Icon.Default.prototype as unknown as { _getIconUrl?: () => void })._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png",
  iconUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png",
  shadowUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png",
});

const signalColors = {
  high: "#22c55e",
  medium: "#eab308",
  low: "#f97316",
};

function createCustomIcon(signalStrength: "high" | "medium" | "low") {
  const color = signalColors[signalStrength];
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

interface PropertyMapProps {
  listings: ApiListing[];
  onPropertyClick?: (listing: ApiListing) => void;
}

function MapBoundsHandler({ listings }: { listings: ApiListing[] }) {
  const map = useMap();
  
  useEffect(() => {
    const validListings = listings.filter(l => l.latitude && l.longitude);
    if (validListings.length === 0) return;
    
    const bounds = L.latLngBounds(
      validListings.map(l => [l.latitude!, l.longitude!] as [number, number])
    );
    
    map.fitBounds(bounds, { padding: [50, 50] });
  }, [listings, map]);
  
  return null;
}

export function PropertyMap({ listings, onPropertyClick }: PropertyMapProps) {
  const validListings = listings.filter(l => l.latitude && l.longitude);
  
  const formatPrice = (price: number) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(price);
  };

  const defaultCenter: [number, number] = [40.7749, -74.4194];
  
  if (validListings.length === 0) {
    return (
      <div className="h-full w-full flex items-center justify-center bg-muted/30 rounded-md">
        <div className="text-center text-muted-foreground p-6">
          <MapPin className="h-12 w-12 mx-auto mb-3 opacity-50" />
          <p className="text-sm">No properties with location data available</p>
          <p className="text-xs mt-1">Location data will be added when properties are imported</p>
        </div>
      </div>
    );
  }

  return (
    <MapContainer
      center={defaultCenter}
      zoom={10}
      className="h-full w-full rounded-md"
      style={{ minHeight: "400px" }}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <MapBoundsHandler listings={validListings} />
      
      {validListings.map((listing) => (
        <Marker
          key={listing.id}
          position={[listing.latitude!, listing.longitude!]}
          icon={createCustomIcon(listing.signalStrength)}
        >
          <Popup>
            <div className="min-w-[200px] p-1">
              <div className="flex items-start justify-between gap-2 mb-2">
                <span className="font-bold text-lg">{formatPrice(listing.price)}</span>
                <Badge 
                  variant="outline" 
                  className={`text-xs ${
                    listing.signalStrength === "high" 
                      ? "border-green-500 text-green-700 dark:text-green-400" 
                      : listing.signalStrength === "medium"
                      ? "border-yellow-500 text-yellow-700 dark:text-yellow-400"
                      : "border-orange-500 text-orange-700 dark:text-orange-400"
                  }`}
                >
                  {listing.signalStrength === "high" ? "Prime" : listing.signalStrength === "medium" ? "Good" : "Watch"}
                </Badge>
              </div>
              <p className="text-sm font-medium mb-1">{listing.address}</p>
              <p className="text-xs text-muted-foreground mb-2">{listing.town}, NJ</p>
              {listing.lotSize && (
                <p className="text-xs text-muted-foreground mb-2">Lot: {listing.lotSize}</p>
              )}
              <div className="flex gap-2">
                <Button 
                  size="sm" 
                  variant="outline" 
                  className="text-xs"
                  onClick={() => onPropertyClick?.(listing)}
                >
                  View Details
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-xs"
                  onClick={() => window.open(listing.listingUrl, "_blank")}
                >
                  <ExternalLink className="h-3 w-3" />
                </Button>
              </div>
            </div>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
