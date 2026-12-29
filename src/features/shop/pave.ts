/** Turns the drawn map into ground: asphalt as wide as real streets, pavements, grass and lanes. */
import type { ExpressionSpecification, LayerSpecification, Map as MaplibreMap } from "maplibre-gl";

/** Metres of asphalt for the classes of the map's streets; likely ones, as few are surveyed. */
export const WIDTHS: Record<string, number> = {
  motorway: 16,
  trunk: 14,
  primary: 13,
  secondary: 11,
  tertiary: 9,
  minor: 6.5,
  service: 3.6,
  track: 3,
};
/** Metres of pavement on each side. */
const PAVEMENT = 1.8;
const KERB = 0.35;
const KERBS = "shop-kerbs";
export const LANES = "shop-lanes";
/** Metres that one pixel covers at zoom 0, in the middle of Cambodia. */
const PIXEL = 76_400;

const wide = (extra: number) =>
  [
    "interpolate",
    ["exponential", 2],
    ["zoom"],
    ...[13, 22].flatMap((zoom) => {
      const pixels = (metres: number) => ((metres + extra) * 2 ** zoom) / PIXEL;
      return [
        zoom,
        [
          "match",
          ["get", "class"],
          ...Object.entries(WIDTHS).flatMap(([kind, metres]) => [kind, pixels(metres)]),
          pixels(4),
        ],
      ];
    }),
  ] as unknown as ExpressionSpecification;

const GROUND: Record<string, string> = {
  background: "#cdc6b8",
  landuse_residential: "#c9c1b2",
  park: "#9db878",
  landcover_wood: "#86a562",
  landcover_grass: "#98b571",
  landuse_pitch: "#8fb06a",
  landuse_track: "#b5765a",
  landuse_cemetery: "#a3b384",
  landuse_hospital: "#cfc6bd",
  landuse_school: "#cbc6b0",
  landcover_sand: "#d8cba6",
  waterway_river: "#7d958f",
  waterway_other: "#7d958f",
  water: "#7d958f",
  building: "#b3aca0",
};

/** Paints the ground; what comes back puts the old colours back. */
export function pave(map: MaplibreMap, layers: LayerSpecification[], above?: string) {
  const old: [id: string, property: string, value: unknown][] = [];
  const paint = (id: string, property: string, value: unknown) => {
    old.push([id, property, map.getPaintProperty(id, property as never)]);
    map.setPaintProperty(id, property as never, value as never);
  };
  for (const { id, type } of layers) {
    const colour = GROUND[id];
    if (colour && (type === "fill" || type === "line" || type === "background"))
      paint(id, `${type}-color`, colour);
    if (id === "road_area_pattern") {
      paint(id, "fill-pattern", undefined);
      paint(id, "fill-color", "#c4b9a6");
    }
    if (type !== "line" || !/^(road|bridge)_/.test(id) || /rail/.test(id)) continue;
    if (/path/.test(id)) {
      paint(id, "line-color", "#bfb39f");
      continue;
    }
    const kerb = id.includes("casing");
    paint(id, "line-color", kerb ? "#c3b9a8" : /service/.test(id) ? "#989389" : "#65676b");
    paint(id, "line-width", wide(kerb ? PAVEMENT * 2 : 0));
    paint(id, "line-opacity", 1);
  }

  const lanes = map.getSource("openmaptiles")?.type === "vector";
  // The kerb stones lie on the pavement, and under the asphalt so that crossings stay open.
  const first = layers.find(
    ({ id, type }) => type === "line" && /^road_/.test(id) && !/casing|path|rail/.test(id),
  );
  if (lanes)
    map.addLayer(
      {
        id: KERBS,
        type: "line",
        source: "openmaptiles",
        "source-layer": "transportation",
        minzoom: 15,
        filter: [
          "all",
          ["==", ["geometry-type"], "LineString"],
          [
            "match",
            ["get", "class"],
            ["trunk", "primary", "secondary", "tertiary", "minor"],
            true,
            false,
          ],
          ["!", ["has", "brunnel"]],
        ],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#e6dfd1", "line-width": wide(KERB * 2) },
      },
      first?.id,
    );
  if (lanes)
    map.addLayer(
      {
        id: LANES,
        type: "line",
        source: "openmaptiles",
        "source-layer": "transportation",
        minzoom: 15,
        filter: [
          "all",
          ["==", ["geometry-type"], "LineString"],
          ["match", ["get", "class"], ["trunk", "primary", "secondary", "tertiary"], true, false],
          ["!=", ["get", "brunnel"], "tunnel"],
        ],
        paint: {
          "line-color": "#ece7da",
          "line-width": [
            "interpolate",
            ["exponential", 2],
            ["zoom"],
            15,
            (0.22 * 2 ** 15) / PIXEL,
            22,
            (0.22 * 2 ** 22) / PIXEL,
          ],
          "line-dasharray": [14, 18],
        },
      },
      above,
    );
  return () => {
    if (lanes) for (const id of [LANES, KERBS]) map.removeLayer(id);
    for (const [id, property, value] of old)
      map.setPaintProperty(id, property as never, value as never);
  };
}
