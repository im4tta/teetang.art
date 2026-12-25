/** What the preview puts around the way: the sky with its sun, moon and stars, and the light they give. */
import type { Map as MaplibreMap } from "maplibre-gl";
import { LANES, pave } from "./pave";
import { shadeAt, skyAt, type Aloft } from "./sun";
import { swing } from "./tour";

const RAD = Math.PI / 180;
const SHADE = "shop-shade";
/** MapLibre ends the ground this far under the true horizon. */
const GROUND_ENDS = -0.75;

/** Always the same stars, so that they do not jump about. */
const STARS = Array.from({ length: 420 }, (_, i) => {
  const loose = (n: number) => Math.abs(Math.sin((i + 1) * n) * 43758.5453) % 1;
  return { azimuth: loose(12.9898) * 360, altitude: loose(78.233) * 70, size: 0.4 + loose(39.425) };
});

/** Fair-weather clouds round the horizon; they are made up, not today's. */
const CLOUDS = Array.from({ length: 22 }, (_, i) => {
  const loose = (n: number) => Math.abs(Math.sin((i + 3) * n) * 43758.5453) % 1;
  return {
    azimuth: i * 16.4 + loose(12.9898) * 14,
    altitude: 3 + loose(78.233) ** 2 * 26,
    size: 0.6 + loose(39.425) * 0.9,
    shape: i % 4,
  };
});

/** Soft heaps with a flat foot, painted once: white, to be tinted by the light. */
function cloudShapes() {
  return Array.from({ length: 4 }, (_, n) => {
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [360, 130];
    const context = canvas.getContext("2d")!;
    for (let i = 0; i < 46; i++) {
      const loose = (k: number) => Math.abs(Math.sin((n * 50 + i + 1) * k) * 43758.5453) % 1;
      const across = loose(12.9898);
      const heap = Math.sin(across * Math.PI);
      const r = 12 + heap * 26 * (0.5 + loose(39.425));
      const [x, y] = [30 + across * 300, 96 - heap * loose(78.233) * 52];
      const puff = context.createRadialGradient(x, y - r * 0.2, 0, x, y, r);
      puff.addColorStop(0, "rgb(255 255 255 / 42%)");
      puff.addColorStop(1, "rgb(255 255 255 / 0%)");
      context.fillStyle = puff;
      context.fillRect(x - r, y - r, r * 2, r * 2);
    }
    return canvas;
  });
}

/** Every house keeps its own paint, told by its number on the map. */
const painted = ([plain, ...others]: string[]) => [
  "match",
  ["%", ["to-number", ["id"], 0], others.length + 1],
  ...others.flatMap((paint, i) => [i + 1, paint]),
  plain,
];

/** The painted sky, and the haze that lies over the map along the horizon. */
export interface Air {
  canvas: HTMLCanvasElement;
  horizon: number;
  haze: string;
}

type Sky = ReturnType<typeof skyAt>;
type SymbolLayer = { id: string; paint?: object; "source-layer"?: string };

/** Where on the screen something in the sky is seen, or nothing when it is behind the camera. */
function lens(map: MaplibreMap) {
  const { clientHeight } = map.getContainer();
  const middle = map.project(map.getCenter());
  const far = clientHeight / 2 / Math.tan((map.getVerticalFieldOfView() * RAD) / 2);
  const facing = map.getBearing();
  const down = (map.getPitch() - 90) * RAD;
  return ({ azimuth, altitude }: Aloft) => {
    const aside = swing(facing, azimuth) * RAD;
    const up = Math.sin(altitude * RAD);
    const level = Math.cos(altitude * RAD);
    const depth = level * Math.cos(aside) * Math.cos(down) + up * Math.sin(down);
    if (depth <= 0.05) return null;
    const rise = up * Math.cos(down) - level * Math.cos(aside) * Math.sin(down);
    return {
      x: middle.x + (far * level * Math.sin(aside)) / depth,
      y: middle.y - (far * rise) / depth,
    };
  };
}

function drawMoon(context: CanvasRenderingContext2D, x: number, y: number, phase: number) {
  const r = 13;
  const halo = context.createRadialGradient(x, y, r, x, y, r * 5);
  halo.addColorStop(0, "rgb(210 222 255 / 30%)");
  halo.addColorStop(1, "rgb(210 222 255 / 0%)");
  context.fillStyle = halo;
  context.fillRect(x - r * 5, y - r * 5, r * 10, r * 10);
  context.fillStyle = "rgb(120 132 170 / 35%)";
  context.beginPath();
  context.arc(x, y, r, 0, Math.PI * 2);
  context.fill();
  // The lit side: half a disc, then the curve between day and night on the moon.
  const side = phase < 0.5 ? 1 : -1;
  const inner = Math.cos(phase * 2 * Math.PI) * side;
  context.fillStyle = "#f4f1e4";
  context.beginPath();
  context.arc(x, y, r, -Math.PI / 2, Math.PI / 2, side < 0);
  context.ellipse(x, y, Math.abs(inner) * r, r, 0, Math.PI / 2, -Math.PI / 2, inner > 0);
  context.fill();
}

/**
 * Dresses the map for the hour of the day. `restore` leaves it as it was.
 * MapLibre draws nothing above the horizon, so the sky is a picture behind the map.
 */
export function makeScene(map: MaplibreMap, low = false) {
  const canvas = document.createElement("canvas");
  canvas.className = "shop-sky";
  map.getContainer().prepend(canvas);
  const haze = document.createElement("div");
  haze.className = "shop-haze";
  map.getCanvas().after(haze);

  const { layers } = map.getStyle();
  const walls = layers.filter((layer) => layer.type === "fill-extrusion").map((layer) => layer.id);
  const words = layers.filter((layer) => layer.type === "symbol");
  const signs = words.filter((layer) => layer["source-layer"] === "poi").map((layer) => layer.id);
  const before = new Map(
    [...walls.map((id) => [id, "fill-extrusion-color"] as const)]
      .concat(walls.map((id) => [id, "fill-extrusion-opacity"] as never))
      .map(([id, property]) => [`${id} ${property}`, map.getPaintProperty(id, property)]),
  );
  const light = map.getLight();

  map.addLayer(
    { id: SHADE, type: "background", paint: { "background-opacity": 0 } },
    walls[0] ?? "shop-way-edge",
  );
  // Names of places are signs along the way instead.
  for (const id of signs) map.setLayoutProperty(id, "visibility", "none");
  for (const id of walls) map.setPaintProperty(id, "fill-extrusion-opacity", 1);

  const unpave = pave(map, layers, walls[0] ?? "shop-way-edge");
  // Along a street its number plates would stand every few metres, and in the way of the signals;
  // from down there the names written on the asphalt are only streaks.
  const plates = layers
    .filter(
      (layer) =>
        layer.id.includes("shield") ||
        (low && layer.type === "symbol" && layer["source-layer"] === "transportation_name"),
    )
    .map(({ id }) => id);
  const showPlates = (shown: boolean) => {
    for (const id of plates)
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", shown ? "visible" : "none");
  };
  showPlates(false);
  const clouds = cloudShapes();

  let sky: Sky | null = null;
  let shade = shadeAt(90);
  let night: boolean | null = null;

  const namesFor = (dark: boolean, leaving = false) => {
    if (dark === night && !leaving) return;
    night = dark;
    for (const { id, paint, "source-layer": from } of words as SymbolLayer[]) {
      // Road numbers keep their dark ink: their plates stay white.
      if (id.includes("shield")) continue;
      const old = paint as Record<string, unknown> | undefined;
      // Street names are written on asphalt now.
      const street = !leaving && from === "transportation_name";
      map.setPaintProperty(
        id,
        "text-color",
        dark ? "#e7ecff" : street ? "#f7f4ec" : old?.["text-color"],
      );
      map.setPaintProperty(
        id,
        "text-halo-color",
        dark ? "#121a3a" : street ? "#55565a" : old?.["text-halo-color"],
      );
      if (from === "transportation_name")
        map.setPaintProperty(
          id,
          "text-halo-width",
          leaving ? (old?.["text-halo-width"] ?? 0) : 1.2,
        );
    }
  };

  return {
    /** The light at a moment; asked for once a second or when the hour is changed, not every frame. */
    setTime(time: number) {
      const { lat, lng } = map.getCenter();
      sky = skyAt(time, lat, lng);
      shade = shadeAt(sky.sun.altitude);
      const lamp = sky.sun.altitude > -4 ? sky.sun : sky.moon;
      map.setLight({
        anchor: "map",
        position: [1.5, lamp.azimuth, Math.min(80, Math.max(15, 90 - lamp.altitude))],
        color: shade.night ? "#c4ceff" : "#ffffff",
        // A low sun leaves the shaded walls darker.
        intensity: shade.night ? 0.2 : sky.sun.altitude < 12 ? 0.35 : 0.22,
      });
      map.setPaintProperty(SHADE, "background-color", shade.cast);
      map.setPaintProperty(SHADE, "background-opacity", shade.dark);
      for (const id of walls)
        map.setPaintProperty(id, "fill-extrusion-color", painted(shade.walls));
      if (map.getLayer(LANES)) map.setPaintProperty(LANES, "line-opacity", shade.night ? 0.25 : 1);
      namesFor(shade.night);
      return sky;
    },

    /** Paints the sky, finer than the screen for a film; tells where the haze lies, if any is seen. */
    draw(ratio = 1): Air | null {
      if (!sky) return null;
      const { clientWidth: width, clientHeight: height } = map.getContainer();
      const see = lens(map);
      const horizon = see({ azimuth: map.getBearing(), altitude: GROUND_ENDS })?.y ?? -1;
      haze.style.display = horizon > -60 ? "" : "none";
      if (horizon <= 0) return null;
      haze.style.top = `${horizon}px`;
      haze.style.setProperty("--haze", shade.low);
      const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)];
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const context = canvas.getContext("2d")!;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const air = context.createLinearGradient(0, Math.min(0, horizon - height * 0.45), 0, horizon);
      air.addColorStop(0, shade.top);
      air.addColorStop(1, shade.low);
      context.fillStyle = air;
      context.fillRect(0, 0, width, horizon + 4);

      const { sun, moon, phase } = sky;
      const starlight = Math.min(1, Math.max(0, (-4 - sun.altitude) / 8));
      if (starlight > 0) {
        context.fillStyle = "#ffffff";
        for (const star of STARS) {
          const at = see(star);
          if (!at || at.y > horizon) continue;
          context.globalAlpha = starlight * Math.min(1, star.size);
          context.fillRect(at.x, at.y, star.size * 1.6, star.size * 1.6);
        }
        context.globalAlpha = 1;
      }
      const moonAt = moon.altitude > -1 && see(moon);
      if (moonAt) {
        context.globalAlpha = 0.35 + starlight * 0.65;
        drawMoon(context, moonAt.x, moonAt.y, phase);
        context.globalAlpha = 1;
      }
      // Thin at night, and warm when the sun is low.
      const lit = Math.min(1, Math.max(0.1, (sun.altitude + 8) / 14));
      for (const { azimuth, altitude, size, shape } of CLOUDS) {
        const at = see({ azimuth, altitude });
        const wide = height * 0.62 * size;
        if (!at || at.x < -wide || at.x > width + wide || at.y > horizon) continue;
        context.globalAlpha = lit * 0.85;
        context.drawImage(clouds[shape]!, at.x - wide / 2, at.y - wide * 0.22, wide, wide * 0.36);
      }
      context.globalAlpha = 1;
      const sunAt = sun.altitude > -8 && see(sun);
      if (sunAt) {
        const reach = height * 0.5;
        const glow = context.createRadialGradient(sunAt.x, sunAt.y, 0, sunAt.x, sunAt.y, reach);
        glow.addColorStop(0, "rgb(255 244 214 / 90%)");
        glow.addColorStop(0.12, "rgb(255 220 150 / 45%)");
        glow.addColorStop(1, "rgb(255 190 110 / 0%)");
        context.fillStyle = glow;
        context.fillRect(0, 0, width, horizon + 4);
        context.fillStyle = "#fffaf0";
        context.beginPath();
        context.arc(sunAt.x, sunAt.y, 17, 0, Math.PI * 2);
        context.fill();
      }
      return { canvas, horizon, haze: shade.low };
    },

    restore() {
      canvas.remove();
      haze.remove();
      // The map itself may be gone already, when the page is left mid-way.
      if (!map.style?._loaded) return;
      map.removeLayer(SHADE);
      map.setLight(light);
      for (const id of signs) map.setLayoutProperty(id, "visibility", "visible");
      for (const [key, value] of before) {
        const [id, property] = key.split(" ") as [string, "fill-extrusion-color"];
        map.setPaintProperty(id, property, value);
      }
      namesFor(false, true);
      unpave();
      showPlates(true);
    },
  };
}
