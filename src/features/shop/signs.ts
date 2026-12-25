/** Name boards that stand up along the way as it is travelled, like signs beside a road. */
import maplibregl from "maplibre-gl";
import { DRAWINGS, type Drawing } from "@/features/design/drawings";
import { nearestOn, type Point } from "./tour";

export interface Place {
  name: string;
  /** What it is, in OpenStreetMap's words: "food fast_food". */
  kind: string;
  spot: Point;
}

/** A board as it stands on the screen: the foot of its pole, the pole's height and its size. */
export interface Board {
  key: string;
  name: string;
  drawing: Drawing;
  colour: string;
  spot: Point;
  high: number;
  size: number;
}

interface Found extends Place {
  at: number;
}

/** Drawing and colour for what OpenMapTiles calls a place. */
const LOOKS: [words: RegExp, drawing: Drawing, colour: string][] = [
  [/cafe|ice_cream|bakery/, "coffee", "#8a5a2b"],
  [/restaurant|food|bar|beer/, "utensils", "#d9602a"],
  [/lodging|hotel/, "bed-double", "#7a4fc0"],
  [/shop|grocery|clothing|store|mall|market/, "shopping-bag", "#2f6fd6"],
  [/hospital|pharmacy|doctor|dentist|clinic/, "heart", "#cf3040"],
  [/school|college|university|library|kindergarten/, "building-2", "#1f8a70"],
  [/worship|monument|museum|attraction|castle|bank|town_hall/, "landmark", "#b8860b"],
  [/park|garden|zoo|golf/, "trees", "#3b8f3e"],
  [/sport|gym|stadium|pitch|swimming/, "dumbbell", "#c2447a"],
  [/fuel|car|parking|bus|garage/, "car", "#48566b"],
];
const lookOf = (kind: string) =>
  LOOKS.find(([words]) => words.test(kind)) ?? ([/./, "map-pin", "#48566b"] as const);

/** What nobody finds a shop by; a bus stop also has the name of what it stands at. */
const PASSED_OVER =
  /bus|gate|barrier|bollard|entrance|parking|toilet|post|recycl|waste|atm|crossing/;

/** How far off the road a place may stand, and how far ahead its sign comes up. */
const BESIDE = 90;
const AHEAD = 420;

export function iconOf(drawing: Drawing, size: number) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("shop-drawing");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", DRAWINGS[drawing]);
  svg.append(path);
  return svg;
}

function board(place: Place, onChoose: (place: Place) => void) {
  const [, drawing, colour] = lookOf(place.kind);
  const element = document.createElement("div");
  element.className = "shop-sign";
  element.style.setProperty("--sign", colour);
  const button = document.createElement("button");
  button.type = "button";
  const badge = document.createElement("span");
  badge.className = "shop-sign__badge";
  badge.append(iconOf(drawing, 16));
  const name = document.createElement("span");
  name.className = "shop-sign__name";
  name.textContent = place.name;
  button.append(badge, name);
  button.addEventListener("click", () => onChoose(place));
  const pole = document.createElement("i");
  pole.className = "shop-sign__pole";
  element.append(button, pole);
  return element;
}

export function makeSigns(
  map: maplibregl.Map,
  points: Point[],
  marks: number[],
  onChoose: (place: Place) => void,
) {
  const found = new Map<string, Found>();
  const standing = new Map<string, maplibregl.Marker>();
  let boards: Board[] = [];

  const look = () => {
    if (!map.getSource("openmaptiles")) return;
    for (const { geometry, properties } of map.querySourceFeatures("openmaptiles", {
      sourceLayer: "poi",
    })) {
      const name = String(properties["name"] ?? "").trim();
      if (!name || geometry.type !== "Point") continue;
      const spot = geometry.coordinates as Point;
      // The same place comes with every tile and zoom it is in, a little shifted.
      const key = `${name} ${spot[0].toFixed(3)} ${spot[1].toFixed(3)}`;
      if (found.has(key)) continue;
      const kind = `${properties["class"]} ${properties["subclass"]}`;
      if (PASSED_OVER.test(kind)) continue;
      const { at, off } = nearestOn(points, marks, spot);
      if (off < BESIDE) found.set(key, { name, kind, spot, at });
    }
  };

  return {
    /** What stands now, the farthest first. */
    standing: () => boards,
    update(at: number, shown: boolean) {
      look();
      const { clientWidth } = map.getContainer();
      const most = clientWidth < 600 ? 4 : 8;
      const room = clientWidth < 600 ? 120 : 150;
      const taken: { x: number; y: number }[] = [];
      const wanted = new Map<string, { high: number; near: number }>();
      const coming = [...found]
        .filter(([, place]) => shown && place.at > at - 10 && place.at < at + AHEAD)
        .sort(([, a], [, b]) => a.at - b.at);
      for (const [key, place] of coming) {
        if (wanted.size >= most) break;
        const { x, y } = map.project(place.spot);
        if (x < 0 || x > clientWidth) continue;
        // One in the way of another stands on a taller pole, or stays down.
        const high = [34, 78, 122].find((pole) =>
          taken.every((other) => Math.abs(other.x - x) > room || Math.abs(other.y - y + pole) > 40),
        );
        if (!high) continue;
        taken.push({ x, y: y - high });
        wanted.set(key, { high, near: 1 - Math.max(0, place.at - at) / AHEAD });
      }
      boards = [];
      for (const [key, marker] of standing) {
        if (wanted.has(key)) continue;
        marker.remove();
        standing.delete(key);
      }
      for (const [key, { high, near }] of wanted) {
        let marker = standing.get(key);
        if (!marker) {
          const place = found.get(key)!;
          marker = new maplibregl.Marker({ element: board(place, onChoose), anchor: "bottom" })
            .setLngLat(place.spot)
            .addTo(map);
          standing.set(key, marker);
        }
        const { style } = marker.getElement();
        const { name, kind, spot } = found.get(key)!;
        const [, drawing, colour] = lookOf(kind);
        const size = 0.72 + near * 0.33;
        // The nearest comes first, and is drawn last.
        boards.unshift({ key, name, drawing, colour, spot, high, size });
        style.setProperty("--pole", `${high}px`);
        style.setProperty("--near", size.toFixed(2));
        style.zIndex = String(Math.round(near * 100));
      }
    },
    remove() {
      for (const marker of standing.values()) marker.remove();
      standing.clear();
    },
  };
}
