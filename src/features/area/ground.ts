/** The ground of the area map: land, bright water and pale streets. */
import type maplibregl from "maplibre-gl";
import type { StyleSpecification } from "maplibre-gl";
import type { Look, Part } from "./areaLink";

const COLORS = {
  lotus: {
    land: "#fff3e4",
    green: "#e3ebcf",
    building: "#fbe3d3",
    water: "#2f8f83",
    shore: "#1c6f66",
    small: "#f6cdbb",
    big: "#e8718f",
  },
  romdoul: {
    land: "#fdf5dc",
    green: "#dbe5bd",
    building: "#f3e4bf",
    water: "#6fa79b",
    shore: "#4c867b",
    small: "#ecd9a4",
    big: "#dfa93f",
  },
  krama: {
    land: "#fffaf0",
    green: "#dde8cb",
    building: "#f6eadb",
    water: "#9ccbd8",
    shore: "#6aa9bb",
    small: "#efdfcd",
    big: "#edb9a0",
  },
  light: {
    land: "#150c22",
    green: "#1a1630",
    building: "#251633",
    water: "#43327f",
    shore: "#8a6fd0",
    small: "#8a4a3a",
    big: "#ffc27a",
  },
  night: {
    land: "#3a3f58",
    green: "#3b4d56",
    building: "#464b63",
    water: "#1689b0",
    shore: "#5cc4dc",
    small: "#565a6d",
    big: "#77757c",
  },
  day: {
    land: "#f1ece1",
    green: "#d8e5c4",
    building: "#e3dccd",
    water: "#8fd0e6",
    shore: "#5fb4d2",
    small: "#ffffff",
    big: "#f3cf86",
  },
} as const;

const SOURCE = "map";
export const TILES = "https://tiles.openfreemap.org/planet";
export const BIG = ["motorway", "trunk", "primary", "secondary"];
const SMALL = ["tertiary", "minor"];

/** The layers that go when a part of the map is left out. */
const LAYERS: Partial<Record<Part, string[]>> = {
  roads: ["small", "big", "glow"],
  buildings: ["building"],
  green: ["green"],
};

export function groundStyle(look: Look, hide: readonly Part[] = []): StyleSpecification {
  const style = styleOf(COLORS[look], look === "light");
  const gone = hide.flatMap((part) => LAYERS[part] ?? []);
  return { ...style, layers: style.layers.filter(({ id }) => !gone.includes(id)) };
}

export type Ground = Record<keyof (typeof COLORS)[Look], string>;

/** At dusk the main streets are thin, and glow. */
export function styleOf(color: Ground, dusk = false): StyleSpecification {
  const road = (id: string, classes: string[], stops: number[], ink: string) => ({
    id,
    type: "line" as const,
    source: SOURCE,
    "source-layer": "transportation",
    filter: ["in", ["get", "class"], ["literal", classes]] as maplibregl.FilterSpecification,
    layout: { "line-cap": "round" as const, "line-join": "round" as const },
    paint: {
      "line-color": ink,
      "line-width": [
        "interpolate",
        ["exponential", 1.6],
        ["zoom"],
        ...stops,
      ] as maplibregl.ExpressionSpecification,
    },
  });
  return {
    version: 8,
    sources: { [SOURCE]: { type: "vector", url: TILES } },
    layers: [
      { id: "land", type: "background", paint: { "background-color": color.land } },
      {
        id: "green",
        type: "fill",
        source: SOURCE,
        "source-layer": "landcover",
        filter: ["in", ["get", "class"], ["literal", ["grass", "wood"]]],
        paint: { "fill-color": color.green },
      },
      {
        id: "building",
        type: "fill",
        source: SOURCE,
        "source-layer": "building",
        minzoom: 13,
        paint: { "fill-color": color.building },
      },
      {
        id: "water",
        type: "fill",
        source: SOURCE,
        "source-layer": "water",
        paint: { "fill-color": color.water },
      },
      {
        id: "shore",
        type: "line",
        source: SOURCE,
        "source-layer": "water",
        paint: {
          "line-color": color.shore,
          "line-width": 2,
          "line-opacity": 0.55,
          "line-blur": 1.5,
        },
      },
      ...(dusk
        ? [
            {
              ...road("glow", BIG, [10, 6, 12, 13, 14, 26, 17, 80], "#ff6a3c"),
              paint: {
                ...road("glow", BIG, [10, 6, 12, 13, 14, 26, 17, 80], "#ff6a3c").paint,
                "line-blur": 14,
                "line-opacity": 0.45,
              },
            },
          ]
        : []),
      road("small", SMALL, [11, 0.4, 14, 2.4, 17, 12], color.small),
      road(
        "big",
        BIG,
        dusk ? [10, 0.8, 12, 1.6, 14, 3, 17, 10] : [10, 1, 12, 2.6, 14, 6, 17, 24],
        color.big,
      ),
    ],
  };
}
