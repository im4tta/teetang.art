/** The whole neighbourhood in a corner, north up, with where the tour is and which way it faces. */
import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { FROM_COLOR, STYLE_URL } from "./ShopMap";
import type { Point } from "./tour";

interface MiniMapProps {
  points: Point[];
  spot: Point;
  heading: number;
  label: string;
}

export default function MiniMap({ points, spot, heading, label }: MiniMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const first = useRef(spot);

  useEffect(() => {
    const made = new maplibregl.Map({
      container: box.current!,
      style: STYLE_URL,
      center: first.current,
      zoom: 14.5,
      interactive: false,
      attributionControl: false,
      pixelRatio: 1,
    });
    made.once("style.load", () => {
      for (const { id, type } of made.getStyle().layers) {
        if (type === "symbol" || type === "fill-extrusion") made.removeLayer(id);
      }
      made.addSource("way", {
        type: "geojson",
        data: {
          type: "Feature",
          properties: {},
          geometry: { type: "LineString", coordinates: points },
        },
      });
      made.addLayer({
        id: "way",
        type: "line",
        source: "way",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": FROM_COLOR, "line-width": 4 },
      });
    });
    map.current = made;
    return () => {
      map.current = null;
      made.remove();
    };
  }, [points]);

  const [lon, lat] = spot;
  useEffect(() => {
    map.current?.jumpTo({ center: [lon, lat] });
  }, [lon, lat]);

  return (
    <div className="shop-mini" role="img" aria-label={label}>
      <div ref={box} />
      <svg viewBox="0 0 44 44" style={{ rotate: `${heading}deg` }} aria-hidden="true">
        <path d="M22 22 8 4A23 23 0 0 1 36 4Z" fill="#1a73e8" opacity="0.35" />
        <path d="m22 12 8 18-8-4-8 4Z" fill="#1a73e8" stroke="#fff" strokeWidth="2" />
      </svg>
    </div>
  );
}
