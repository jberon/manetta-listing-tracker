import type { CSSProperties, ReactNode } from "react";
import type {
  DivIcon,
  Icon,
  LatLngExpression,
  LeafletEventHandlerFnMap,
} from "leaflet";

declare module "react-leaflet" {
  interface MapContainerProps {
    center?: LatLngExpression;
    zoom?: number;
    className?: string;
    style?: CSSProperties;
    children?: ReactNode;
  }

  interface TileLayerProps {
    attribution?: string;
    url: string;
  }

  interface MarkerProps {
    icon?: Icon | DivIcon;
    position: LatLngExpression;
    title?: string;
    zIndexOffset?: number;
    riseOnHover?: boolean;
    riseOffset?: number;
    eventHandlers?: LeafletEventHandlerFnMap;
    children?: ReactNode;
  }
}