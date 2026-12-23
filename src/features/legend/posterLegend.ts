/** The legend of the poster map: the theme's colours for what the map includes. */
import type { TFunction } from "@/context/i18n/types";
import type { PosterForm } from "@/context/posterReducer";
import type { Route } from "@/services/routes/types";
import type { ThemeColors } from "@/services/theme/types";
import { TILE_PROVIDERS } from "@/services/config";
import type { LegendGroup, LegendItem } from "./legend";
import { POI_COLORS } from "./poiColors";

type Included = Partial<
  Pick<
    PosterForm,
    | "includeWater"
    | "includeParks"
    | "includeLandcover"
    | "includeBuildings"
    | "includeRoads"
    | "includeRoadPath"
    | "includeRoadMinorLow"
    | "includeRail"
    | "includeAeroway"
  >
>;

/** Whatever is not said to be left out is on the map. */
export function themeItems({ map }: ThemeColors, form: Included, t: TFunction): LegendItem[] {
  const items: LegendItem[] = [{ kind: "swatch", color: map.land, label: t("legend.land") }];
  const add = (
    shown: boolean | undefined,
    kind: "swatch" | "line",
    color: string,
    label: Parameters<TFunction>[0],
  ) => {
    if (shown !== false && color) items.push({ kind, color, label: t(label) });
  };
  add(form.includeWater, "swatch", map.water, "legend.waterAll");
  add(form.includeParks, "swatch", map.parks, "legend.parks");
  add(form.includeLandcover, "swatch", map.landcover, "legend.landcover");
  add(form.includeBuildings, "swatch", map.buildings, "legend.buildings");
  const roads = form.includeRoads;
  add(roads, "line", map.roads.major, "legend.majorRoads");
  add(roads, "line", map.roads.minor_high, "legend.minorRoads");
  add(roads !== false && form.includeRoadPath !== false, "line", map.roads.path, "legend.paths");
  add(form.includeRail, "line", map.rail, "legend.rail");
  add(form.includeAeroway, "swatch", map.aeroway, "legend.airport");
  return items;
}

export function posterLegend(
  form: PosterForm,
  themes: { colors: ThemeColors; name: string }[],
  routes: Route[],
  markers: { color: string }[],
  t: TFunction,
): LegendGroup[] {
  const provider = TILE_PROVIDERS.find(({ id }) => id === form.tileProvider);
  const groups: LegendGroup[] =
    provider && provider.type !== "vector"
      ? [{ id: "map", title: t("legend.map"), items: [], note: t("legend.providerStyle") }]
      : themes.map(({ colors, name }, k) => ({
          id: `map-${k}`,
          title: themes.length > 1 ? name : t("legend.map"),
          items: themeItems(colors, form, t),
        }));
  const own: LegendItem[] = [];
  if (form.showRoutes)
    for (const route of routes)
      if (route.visible)
        own.push({
          kind: route.lineStyle === "solid" ? "line" : "dash",
          color: route.color,
          label: route.label || t("legend.route"),
        });
  if (form.showMarkers)
    for (const color of [...new Set(markers.map((marker) => marker.color))].slice(0, 4))
      own.push({ kind: "dot", color, label: t("legend.marker") });
  const radius = Number(form.radiusMeters) || 0;
  if (radius > 0 && form.layoutMode !== "dual-city")
    own.push({
      kind: "dash",
      color: "#8a8a8a",
      label: t("legend.radius").replace("{n}", String(Math.round(radius / 100) / 10)),
    });
  if (own.length) groups.push({ id: "own", title: t("legend.onMap"), items: own });
  if (form.showPois) {
    const kinds = [
      ["poiSchools", "legend.school"],
      ["poiHospitals", "legend.hospital"],
      ["poiMarkets", "legend.market"],
      ["poiBanks", "legend.bank"],
      ["poiRestaurants", "legend.restaurant"],
    ] as const;
    const items = kinds
      .filter(([key]) => form[key])
      .map(([key, label]): LegendItem => ({
        kind: "dot",
        color: POI_COLORS[key],
        label: t(label),
      }));
    if (items.length) groups.push({ id: "places", title: t("legend.places"), items });
  }
  return groups;
}
