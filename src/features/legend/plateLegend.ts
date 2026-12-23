/** The legend of the contour plate: whatever its style and layers show just now. */
import type { TFunction, TranslationKey } from "@/context/i18n/types";
import { contourInterval } from "../plate/geometry";
import { RELIEF_PALETTES } from "../plate/palettes";
import { DENSITY_LINES, type PlateSettings } from "../plate/plateSettings";
import { SLOPE_COLORS, TRAIL_COLORS, trackColor } from "../plate/routes";
import type { ThemeColors } from "@/services/theme/types";
import type { LegendGroup, LegendItem } from "./legend";
import { metres } from "./reliefLegend";
import { themeItems } from "./posterLegend";

interface Shown {
  plate: PlateSettings;
  /** Lowest and highest ground. */
  ground: { min: number; max: number };
  /** The poster theme of the Map style, once it has loaded. */
  theme: ThemeColors | null;
  tracks: number;
  graded: boolean;
  measuring: boolean;
  lakes: boolean;
  roads: boolean;
  buildings: boolean;
  rain: boolean;
  view: boolean;
}

const VINTAGE = { ink: "#5c3d24", water: "#adccd4" };
const WATER = "#6ba3cc";

/** Two colours mixed, `share` of the second. */
function mix(a: string, b: string, share: number): string {
  const at = (hex: string, k: number) => parseInt(hex.slice(k, k + 2), 16);
  return `#${[1, 3, 5]
    .map((k) =>
      Math.round(at(a, k) * (1 - share) + at(b, k) * share)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

export function plateLegend(shown: Shown, t: TFunction): LegendGroup[] {
  const { plate, ground } = shown;
  const { style } = plate;
  const range = `${metres(ground.min)} – ${metres(ground.max)} ${t("legend.aboveSea")}`;
  const groups: LegendGroup[] = [];
  const ground_: LegendItem[] = [];
  if (style === "elevation")
    ground_.push({
      kind: "ramp",
      colors: RELIEF_PALETTES[plate.palette],
      from: metres(ground.min),
      to: metres(ground.max),
      label: t("legend.aboveSea"),
    });
  // Pulled apart, the plate is stacked sheets without lines.
  if (style !== "satellite" && style !== "map" && !plate.layers)
    ground_.push({
      kind: "line",
      color: style === "vintage" ? VINTAGE.ink : plate.ink,
      label: t("legend.contour").replace(
        "{n}",
        contourInterval(ground.min, ground.max, DENSITY_LINES[plate.density]).toLocaleString(
          "en-US",
        ),
      ),
    });
  groups.push({
    id: "elevation",
    title: t("legend.elevation"),
    items: ground_,
    note: [
      style === "satellite" ? `${t("legend.photo")}.` : "",
      style === "elevation" ? "" : `${range}.`,
      style === "print" ? t("legend.shading") : "",
    ]
      .filter(Boolean)
      .join(" "),
  });
  if (style === "map" && shown.theme)
    groups.push({ id: "theme", title: t("legend.map"), items: themeItems(shown.theme, {}, t) });
  if (plate.slope)
    groups.push({
      id: "slope",
      title: t("legend.steepness"),
      items: (["gentle", "moderate", "steep", "verySteep"] as const).map((id, k) => ({
        kind: "swatch",
        color: `rgb(${SLOPE_COLORS[k + 1].slice(0, 3).join(" ")})`,
        label: t(`plate.slope.${id}`),
      })),
    });

  const map: LegendItem[] = [];
  const water =
    style === "vintage"
      ? VINTAGE.water
      : style === "drawing" || style === "print"
        ? mix(plate.paper, "#8cb8db", 0.32)
        : WATER;
  const imagery = style === "satellite" || style === "map" || style === "topo";
  if (plate.flood > 0)
    map.push({
      kind: "swatch",
      color: water,
      label: t("legend.flood").replace("{n}", metres(ground.min + plate.flood).replace(" m", "")),
    });
  if (shown.lakes) map.push({ kind: "swatch", color: water, label: t("legend.water") });
  else if (plate.water && ground.min < 0.5 && !imagery)
    map.push({ kind: "swatch", color: water, label: t("legend.sea") });
  if (plate.snow > 0) map.push({ kind: "swatch", color: "#f7faff", label: t("legend.snow") });
  if (shown.roads) map.push({ kind: "line", color: plate.ink, label: t("legend.roads") });
  if (plate.pin) map.push({ kind: "symbol", symbol: "▲", label: t("legend.peak") });
  if (plate.markers.length) map.push({ kind: "dot", color: plate.ink, label: t("legend.pin") });
  if (shown.measuring) map.push({ kind: "dash", color: plate.ink, label: t("legend.measure") });
  if (shown.rain)
    map.push(
      { kind: "line", color: "#1d4ed8", label: t("legend.rainPath") },
      { kind: "swatch", color: "#93b4f5", label: t("legend.catchment") },
    );
  if (shown.view)
    map.push(
      { kind: "swatch", color: "#ffe278", label: t("legend.seen") },
      { kind: "swatch", color: "#3a3a44", label: t("legend.hidden") },
    );
  if (map.length || shown.buildings)
    groups.push({
      id: "map",
      title: t("legend.onMap"),
      items: map,
      note: shown.buildings ? t("legend.raisedBuildings") : undefined,
    });

  if (shown.tracks) {
    const items: LegendItem[] = shown.graded
      ? TRAIL_COLORS.map((color, level) => ({
          kind: "line",
          color,
          label: t(`plate.trail.level${level}` as TranslationKey),
        }))
      : Array.from({ length: shown.tracks }, (_, day) => ({
          kind: "line",
          color: trackColor(day, plate.routeColor),
          label: shown.tracks > 1 ? `${t("plate.route.day")} ${day + 1}` : t("legend.route"),
        }));
    items.push(
      { kind: "dot", color: "#2f9e44", label: t("legend.start") },
      { kind: "dot", color: "#c92a2a", label: t("legend.finish") },
    );
    groups.push({
      id: "route",
      title: t(shown.graded ? "legend.steepRoute" : "legend.route"),
      items,
    });
  }
  return groups;
}
