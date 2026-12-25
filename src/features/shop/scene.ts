/** What the preview puts around the way: the sky with its sun, moon and stars, and the light they give. */
import type { Map as MaplibreMap } from "maplibre-gl";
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

/** Every house keeps its own paint, told by its number on the map. */
const painted = ([plain, ...others]: string[]) => [
  "match",
  ["%", ["to-number", ["id"], 0], others.length + 1],
  ...others.flatMap((paint, i) => [i + 1, paint]),
  plain,
];

type Sky = ReturnType<typeof skyAt>;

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
export function makeScene(map: MaplibreMap) {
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

  let sky: Sky | null = null;
  let shade = shadeAt(90);
  let night: boolean | null = null;

  const namesFor = (dark: boolean) => {
    if (dark === night) return;
    night = dark;
    for (const { id, paint } of words) {
      // Road numbers keep their dark ink: their plates stay white.
      if (id.includes("shield")) continue;
      const old = paint as Record<string, unknown> | undefined;
      map.setPaintProperty(id, "text-color", dark ? "#e7ecff" : old?.["text-color"]);
      map.setPaintProperty(id, "text-halo-color", dark ? "#121a3a" : old?.["text-halo-color"]);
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
      namesFor(shade.night);
      return sky;
    },

    draw() {
      if (!sky) return;
      const { clientWidth: width, clientHeight: height } = map.getContainer();
      const see = lens(map);
      const horizon = see({ azimuth: map.getBearing(), altitude: GROUND_ENDS })?.y ?? -1;
      haze.style.display = horizon > -60 ? "" : "none";
      if (horizon <= 0) return;
      haze.style.top = `${horizon}px`;
      haze.style.setProperty("--haze", shade.low);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const context = canvas.getContext("2d")!;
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
      namesFor(false);
    },
  };
}
