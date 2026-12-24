/** The real map for a design, drawn out of sight and handed over as a picture. */
import { useCallback, useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { styleOf } from "@/features/area/ground";
import { worldWidth } from "./drawDesign";
import type { Design, GroundColors, MapItem } from "./model";

/** CSS pixels for a unit: fewer make thicker streets. */
const SCALE = 0.6;

const copyOf = (map: maplibregl.Map) => {
  const from = map.getCanvas();
  const canvas = Object.assign(document.createElement("canvas"), {
    width: from.width,
    height: from.height,
  });
  canvas.getContext("2d")!.drawImage(from, 0, 0);
  return canvas;
};

const settled = (map: maplibregl.Map) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 8_000);
    map.once("idle", () => {
      clearTimeout(timer);
      resolve();
    });
    map.triggerRepaint();
  });

export function useGround(design: Design) {
  const item = design.items.find((one): one is MapItem => one.type === "map" && !one.hidden);
  const [ground, setGround] = useState<HTMLCanvasElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  /** The sharp picture is being taken: the screen's own must wait. */
  const busy = useRef(false);
  const wanted = item !== undefined;

  useEffect(() => {
    if (!wanted) return;
    const box = document.createElement("div");
    box.setAttribute("aria-hidden", "true");
    box.style.cssText = "position:fixed;left:-9999px;top:0;width:600px;height:600px";
    document.body.append(box);
    const map = new maplibregl.Map({
      container: box,
      style: { version: 8, sources: {}, layers: [] },
      attributionControl: false,
      interactive: false,
      fadeDuration: 0,
      pixelRatio: 1.7,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    });
    map.on("idle", () => {
      if (!busy.current && map.getStyle().layers.length) setGround(copyOf(map));
    });
    mapRef.current = map;
    return () => {
      mapRef.current = null;
      map.remove();
      box.remove();
      setGround(null);
    };
  }, [wanted]);

  const colors = item && JSON.stringify(item.colors);
  useEffect(() => {
    if (!colors) return;
    const ground = JSON.parse(colors) as GroundColors;
    mapRef.current?.setStyle(styleOf({ ...ground, shore: ground.water }));
  }, [colors, wanted]);

  const { lat, lon, radius } = design;
  const [w, h] = item ? [item.w, item.h] : [0, 0];
  useEffect(() => {
    if (!w || !h) return;
    // Not on every step of a drag.
    const timer = setTimeout(() => {
      const map = mapRef.current;
      if (!map) return;
      Object.assign(map.getContainer().style, {
        width: `${w * SCALE}px`,
        height: `${h * SCALE}px`,
      });
      map.resize();
      const world = worldWidth({ lat, radius }, { w, h }) * SCALE;
      map.jumpTo({ center: [lon, lat], zoom: Math.log2(world / 512) });
    }, 120);
    return () => clearTimeout(timer);
  }, [w, h, lat, lon, radius, wanted]);

  /** The same map with this many pixels to a unit. */
  const sharp = useCallback(async (pixels: number): Promise<HTMLCanvasElement | null> => {
    const map = mapRef.current;
    if (!map) return null;
    const before = map.getPixelRatio();
    busy.current = true;
    try {
      map.setPixelRatio(pixels / SCALE);
      await settled(map);
      return copyOf(map);
    } finally {
      map.setPixelRatio(before);
      busy.current = false;
    }
  }, []);
  return { ground, sharp };
}
