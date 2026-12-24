/** The ground of the area map: land, bright water and pale streets. */
import type maplibregl from "maplibre-gl";
import type { StyleSpecification } from "maplibre-gl";
import type { Look } from "./areaLink";

const COLORS = {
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

export function groundStyle(look: Look): StyleSpecification {
  const color = COLORS[look];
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
      road("small", SMALL, [11, 0.4, 14, 2.4, 17, 12], color.small),
      road("big", BIG, [10, 1, 12, 2.6, 14, 6, 17, 24], color.big),
    ],
  };
}
