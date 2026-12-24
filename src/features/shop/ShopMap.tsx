import { useEffect, useRef, useState, type RefObject } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Spot } from "./shopLink";

/** Streets, names and 3D buildings from OpenFreeMap. */
const STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";
const PHNOM_PENH: [number, number] = [104.9282, 11.5564];
export const TILT = 55;

export const SHOP_COLOR = "#d23f31";
export const FROM_COLOR = "#1a73e8";

export type PinKind = "shop" | "from";

interface ShopMapProps {
  mapRef: RefObject<maplibregl.Map | null>;
  shop: Spot | null;
  from: Spot | null;
  shopLabel: string;
  fromLabel: string;
  /** The way from the landmark to the shop, as [lon, lat]; dashed when it is only a straight line. */
  way: [number, number][];
  straight: boolean;
  tilted: boolean;
  onPick: (spot: Spot) => void;
  onMove: (kind: PinKind, spot: Spot) => void;
}

/** MapLibre cannot shape Khmer letters, so names on the map are shown in Latin where OSM has one. */
function latinNames(map: maplibregl.Map) {
  for (const layer of map.getStyle().layers) {
    if (layer.type !== "symbol") continue;
    if (!JSON.stringify(layer.layout?.["text-field"] ?? "").includes("name")) continue;
    map.setLayoutProperty(layer.id, "text-field", [
      "coalesce",
      ["get", "name:latin"],
      ["get", "name"],
    ]);
  }
}

function showBuildings(map: maplibregl.Map, tilted: boolean) {
  for (const layer of map.getStyle().layers) {
    if (layer.type === "fill-extrusion") {
      map.setLayoutProperty(layer.id, "visibility", tilted ? "visible" : "none");
    } else if (layer.type === "fill" && layer["source-layer"] === "building") {
      // Flat buildings stop where the 3D ones begin; seen from above they carry on.
      map.setLayerZoomRange(layer.id, layer.minzoom ?? 13, tilted ? (layer.maxzoom ?? 14) : 24);
    }
  }
}

function pinElement(color: string, label: string) {
  const element = document.createElement("div");
  element.className = "shop-pin";
  element.style.setProperty("--pin", color);
  const text = document.createElement("span");
  text.className = "shop-pin__label";
  text.textContent = label;
  const dot = document.createElement("span");
  dot.className = "shop-pin__dot";
  element.append(text, dot);
  return element;
}

export default function ShopMap(props: ShopMapProps) {
  const { mapRef, shop, from, shopLabel, fromLabel, way, straight, tilted } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const handlers = useRef(props);
  const flatBuildingZoom = useRef(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    handlers.current = props;
  });

  useEffect(() => {
    const start = handlers.current.shop ?? handlers.current.from;
    const map = new maplibregl.Map({
      container: containerRef.current!,
      style: STYLE_URL,
      center: start ? [start.lon, start.lat] : PHNOM_PENH,
      zoom: start ? 15.5 : 12,
      pitch: handlers.current.tilted ? TILT : 0,
      attributionControl: { compact: true },
      maxPitch: 75,
      // Kept, so that the card can copy the picture.
      canvasContextAttributes: { preserveDrawingBuffer: true },
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    map.on("click", (event) =>
      handlers.current.onPick({ lat: event.lngLat.lat, lon: event.lngLat.lng }),
    );
    map.once("style.load", () => {
      latinNames(map);
      map.addSource("shop-way", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      const line = { "line-cap": "round", "line-join": "round" } as const;
      map.addLayer({
        id: "shop-way-edge",
        type: "line",
        source: "shop-way",
        layout: line,
        paint: { "line-color": "#ffffff", "line-width": 9 },
      });
      map.addLayer({
        id: "shop-way",
        type: "line",
        source: "shop-way",
        layout: line,
        paint: { "line-color": FROM_COLOR, "line-width": 5 },
      });
      setReady(true);
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [mapRef]);

  // Pins are elements, not map layers, so that Khmer names are written properly.
  const pins: [PinKind, Spot | null, string, string][] = [
    ["from", from, FROM_COLOR, fromLabel],
    ["shop", shop, SHOP_COLOR, shopLabel],
  ];
  const pinKey = JSON.stringify(pins);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = (JSON.parse(pinKey) as typeof pins)
      .filter(([, spot]) => spot)
      .map(([kind, spot, color, label]) => {
        const marker = new maplibregl.Marker({
          element: pinElement(color, label),
          anchor: "bottom",
          offset: [0, 8],
          draggable: true,
        })
          .setLngLat([spot!.lon, spot!.lat])
          .addTo(map);
        marker.on("dragend", () => {
          const { lat, lng } = marker.getLngLat();
          handlers.current.onMove(kind, { lat, lon: lng });
        });
        return marker;
      });
    return () => markers.forEach((marker) => marker.remove());
  }, [mapRef, pinKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    (map.getSource("shop-way") as maplibregl.GeoJSONSource).setData({
      type: "Feature",
      properties: {},
      geometry: { type: "LineString", coordinates: way },
    });
    map.setPaintProperty("shop-way", "line-dasharray", straight ? [1.5, 2] : undefined);
  }, [mapRef, ready, way, straight]);

  // Both pins and the way between them are kept in view.
  const viewKey = JSON.stringify([way, shop, from]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const points = [...way, ...[shop, from].flatMap((s) => (s ? [[s.lon, s.lat]] : []))] as [
      number,
      number,
    ][];
    if (points.length === 0) return;
    if (!shop || !from) {
      const [lon, lat] = points[0]!;
      map.easeTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 15.5), duration: 500 });
      return;
    }
    const bounds = points.reduce((box, point) => box.extend(point), new maplibregl.LngLatBounds());
    const padding = { top: 90, bottom: 40, left: 100, right: 100 };
    map.fitBounds(bounds, { padding, maxZoom: 17, pitch: map.getPitch(), duration: 500 });
    // Only a changed way or pin should move the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapRef, viewKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    // Left alone on the first 3D view, where the style is already right.
    if (!tilted) flatBuildingZoom.current = true;
    if (flatBuildingZoom.current) showBuildings(map, tilted);
    // Only when it changes: a needless move would stop the one that fits both pins in.
    const pitch = tilted ? TILT : 0;
    if (Math.abs(map.getPitch() - pitch) > 0.5) map.easeTo({ pitch, duration: 500 });
  }, [mapRef, ready, tilted]);

  return <div ref={containerRef} className="shop-map" data-ready={ready} />;
}
