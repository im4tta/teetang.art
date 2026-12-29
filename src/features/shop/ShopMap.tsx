import { useEffect, useRef, useState, type RefObject } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { ShopIcon, Spot } from "./shopLink";
import { iconOf } from "./signs";
import { measure, nearestOn } from "./tour";

/** Streets, names and 3D buildings from OpenFreeMap. */
export const STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";
const PHNOM_PENH: [number, number] = [104.9282, 11.5564];
export const TILT = 55;

export const SHOP_COLOR = "#d23f31";
export const FROM_COLOR = "#1a73e8";

export type PinKind = "shop" | "from";
/** Finger room round the thin line of the way. */
const GRIP = "shop-way-grip";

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
  /** Points the way is led through; the line can be dragged to make more. */
  via: Spot[];
  /** While the way is being played, a touch looks round instead of changing it. */
  locked: boolean;
  icon: ShopIcon;
  viaLabel: string;
  onVia: (via: Spot[]) => void;
  onPick: (spot: Spot) => void;
  onMove: (kind: PinKind, spot: Spot) => void;
}

/** MapLibre cannot shape Khmer letters, so names on the map are shown in Latin where OSM has one. */
export function latinNames(map: maplibregl.Map) {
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

function pinElement(kind: PinKind, color: string, label: string, icon: ShopIcon) {
  const element = document.createElement("div");
  element.className = "shop-pin";
  element.dataset.kind = kind;
  element.style.setProperty("--pin", color);
  const text = document.createElement("span");
  text.className = "shop-pin__label";
  if (kind === "shop") text.append(iconOf(icon, 15));
  text.append(label);
  const dot = document.createElement("span");
  dot.className = "shop-pin__dot";
  element.append(text, dot);
  return element;
}

/** Pulling the line itself leads the way through where it is let go. */
function dragWay(map: maplibregl.Map, now: () => ShopMapProps) {
  const start = (event: maplibregl.MapMouseEvent | maplibregl.MapTouchEvent) => {
    const { locked, way, via, straight } = now();
    if (locked || straight || way.length < 2 || event.originalEvent.defaultPrevented) return;
    if ("touches" in event.originalEvent && event.originalEvent.touches.length > 1) return;
    // Keeps the map from being dragged along.
    event.preventDefault();
    const marks = measure(way);
    const along = ({ lat, lon }: Spot) => nearestOn(way, marks, [lon, lat]).at;
    const held = nearestOn(way, marks, event.lngLat.toArray()).at;
    const place = via.filter((spot) => along(spot) < held).length;
    const from = event.point;
    const dot = document.createElement("div");
    dot.className = "shop-via";
    dot.append(document.createElement("i"));
    const marker = new maplibregl.Marker({ element: dot }).setLngLat(event.lngLat).addTo(map);
    let last = event.lngLat;
    let moved = false;
    const move = (next: maplibregl.MapMouseEvent | maplibregl.MapTouchEvent) => {
      last = next.lngLat;
      moved ||= next.point.dist(from) > 6;
      marker.setLngLat(last);
    };
    const drop = () => {
      map.off("mousemove", move);
      map.off("touchmove", move);
      marker.remove();
      const spot = { lat: last.lat, lon: last.lng };
      if (moved) now().onVia([...via.slice(0, place), spot, ...via.slice(place)]);
    };
    map.on("mousemove", move);
    map.on("touchmove", move);
    window.addEventListener("mouseup", drop, { once: true });
    window.addEventListener("touchend", drop, { once: true });
  };
  map.on("mousedown", GRIP, start);
  map.on("touchstart", GRIP, start);
  map.on("mouseenter", GRIP, () => {
    if (!now().locked) map.getCanvas().style.cursor = "grab";
  });
  map.on("mouseleave", GRIP, () => {
    map.getCanvas().style.cursor = "";
  });
}

export default function ShopMap(props: ShopMapProps) {
  const { mapRef, shop, from, shopLabel, fromLabel, way, straight, tilted } = props;
  const { via, icon, viaLabel } = props;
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
      attributionControl: {
        compact: true,
        customAttribution:
          'Building heights: <a href="https://sites.research.google/gr/open-buildings/temporal/" target="_blank" rel="noopener">Google Open Buildings</a> (CC BY 4.0)',
      },
      maxPitch: 85,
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
      // Near the ground the way is as wide as a lane.
      const wide = (width: number): maplibregl.ExpressionSpecification => [
        "interpolate",
        ["exponential", 2],
        ["zoom"],
        17,
        width,
        20,
        width * 5,
      ];
      const line = { "line-cap": "round", "line-join": "round" } as const;
      map.addLayer({
        id: "shop-way-edge",
        type: "line",
        source: "shop-way",
        layout: line,
        paint: { "line-color": "#ffffff", "line-width": wide(9) },
      });
      map.addLayer({
        id: "shop-way",
        type: "line",
        source: "shop-way",
        layout: line,
        paint: { "line-color": FROM_COLOR, "line-width": wide(5) },
      });
      map.addLayer({
        id: GRIP,
        type: "line",
        source: "shop-way",
        layout: line,
        paint: { "line-color": "#ffffff", "line-width": 28, "line-opacity": 0 },
      });
      dragWay(map, () => handlers.current);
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
  const pinKey = JSON.stringify([pins, icon]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const [wanted, drawing] = JSON.parse(pinKey) as [typeof pins, ShopIcon];
    const markers = wanted
      .filter(([, spot]) => spot)
      .map(([kind, spot, color, label]) => {
        const marker = new maplibregl.Marker({
          element: pinElement(kind, color, label, drawing),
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

  const viaKey = JSON.stringify([via, viaLabel]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const [spots, label] = JSON.parse(viaKey) as [Spot[], string];
    const markers = spots.map((spot, index) => {
      const element = document.createElement("button");
      element.type = "button";
      element.className = "shop-via";
      element.setAttribute("aria-label", `${label} ${index + 1}`);
      element.append(document.createElement("i"));
      const marker = new maplibregl.Marker({ element, draggable: true })
        .setLngLat([spot.lon, spot.lat])
        .addTo(map);
      const others = (put: Spot[]) =>
        handlers.current.onVia([...spots.slice(0, index), ...put, ...spots.slice(index + 1)]);
      let dragged = false;
      marker.on("dragstart", () => {
        dragged = true;
      });
      marker.on("dragend", () => {
        const { lat, lng } = marker.getLngLat();
        others([{ lat, lon: lng }]);
      });
      element.addEventListener("click", (event) => {
        // The map would take it for a new point.
        event.stopPropagation();
        if (!dragged) others([]);
      });
      return marker;
    });
    return () => markers.forEach((marker) => marker.remove());
  }, [mapRef, viaKey]);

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
  const endsKey = JSON.stringify([shop, from]);
  const fitted = useRef("");
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const points = [...way, ...[shop, from].flatMap((s) => (s ? [[s.lon, s.lat]] : []))] as [
      number,
      number,
    ][];
    // Leading the way another way round leaves the map where the hand is.
    if (points.length === 0 || fitted.current === endsKey) return;
    if (way.length > 0) fitted.current = endsKey;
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
  }, [mapRef, way, endsKey]);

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
