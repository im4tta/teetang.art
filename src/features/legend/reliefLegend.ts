/** The legends of the relief map and its studio. */
import type { TFunction } from "@/context/i18n/types";
import { NO_FIGURE, formatValue, type Metric, type RegionData } from "../relief/figures";
import { RAMP_COLORS, SURFACE_COLORS, type Filaments } from "../relief/reliefPaint";
import type { ReliefSettings } from "../relief/reliefSettings";
import type { LegendGroup, LegendItem } from "./legend";

export const metres = (value: number) => `${Math.round(value).toLocaleString("en-US")} m`;

interface Shown {
  settings: ReliefSettings;
  filaments: Filaments;
  data: RegionData | null;
  metric: Metric | null;
  /** Lowest and highest ground; null where a figure raises it instead. */
  ground: { low: number; high: number } | null;
  drawn: { water: boolean; sea: boolean; roads: boolean; cities: boolean; canals: boolean };
  borders: boolean;
}

export function reliefLegend(shown: Shown, t: TFunction): LegendGroup[] {
  const { settings, data, metric, ground, drawn, filaments } = shown;
  const groups: LegendGroup[] = [];
  const own = (hex: string, fallback: string) => (hex ? `#${hex}` : fallback);
  const info = metric && data ? data.info[metric] : undefined;
  if (metric && data && info) {
    const known = data.regions
      .map(({ values }) => values[metric])
      .filter((value) => typeof value === "number");
    const say = (value: number) => formatValue(info, value, settings.captionLang);
    const items: LegendItem[] = [
      {
        kind: "ramp",
        colors: [`#${settings.dataLow}`, `#${settings.dataHigh}`],
        from: say(Math.min(...known)),
        to: say(Math.max(...known)),
      },
    ];
    if (known.length < data.regions.length)
      items.push({ kind: "swatch", color: NO_FIGURE, label: t("legend.noFigure") });
    groups.push({
      id: "figure",
      title: info[settings.captionLang],
      items: known.length ? items : items.slice(1),
      note: t("legend.byRank"),
    });
  } else if (ground && settings.look !== "filament") {
    const look = settings.look === "data" ? "green" : settings.look;
    groups.push({
      id: "elevation",
      title: t("legend.elevation"),
      items:
        look === "satellite"
          ? []
          : [
              {
                kind: "ramp",
                colors:
                  look === "custom"
                    ? settings.ramp.split("-").map((hex) => `#${hex}`)
                    : RAMP_COLORS[look as "green" | "desert"],
                from: metres(ground.low),
                to: metres(ground.high),
                label: t("legend.aboveSea"),
              },
            ],
      note:
        look === "satellite"
          ? `${t("legend.photo")}. ${metres(ground.low)} – ${metres(ground.high)} ${t("legend.aboveSea")}.`
          : undefined,
    });
  }
  const filament = settings.look === "filament" && !metric;
  if (filament) groups.push(filamentLegend(filaments, t));
  const items: LegendItem[] = [];
  if (!filament && !metric) {
    if (drawn.sea)
      items.push({
        kind: "swatch",
        color: own(settings.seaColor, SURFACE_COLORS.sea),
        label: t("legend.sea"),
      });
    if (drawn.water)
      items.push({
        kind: "swatch",
        color: own(settings.waterColor, SURFACE_COLORS.water),
        label: t("legend.water"),
      });
    if (drawn.cities && (settings.look !== "satellite" || settings.cityColor))
      items.push({
        kind: "swatch",
        color: own(settings.cityColor, SURFACE_COLORS.city),
        label: t("legend.cities"),
      });
    if (drawn.roads)
      items.push({
        kind: "line",
        color: own(settings.roadColor, SURFACE_COLORS.road),
        label: t("legend.roads"),
      });
  }
  if (drawn.canals) items.push({ kind: "line", color: "#37b6e9", label: t("legend.canals") });
  if (shown.borders) items.push({ kind: "line", color: "#dedbd3", label: t("legend.borders") });
  if (settings.peaks && data?.peaks.length)
    items.push({ kind: "symbol", symbol: "▲", label: t("legend.peak") });
  if (settings.towns && data?.towns.length)
    items.push({ kind: "symbol", symbol: "●", label: t("legend.town") });
  if (settings.sites && data?.sites.length)
    items.push({ kind: "symbol", symbol: "◆", label: t("legend.site") });
  if (items.length) groups.push({ id: "map", title: t("legend.onMap"), items });
  return groups;
}

/** Which filament prints which part. */
export function filamentLegend(filaments: Filaments, t: TFunction): LegendGroup {
  return {
    id: "filaments",
    title: t("legend.filaments"),
    items: (["base", "land", "city", "water"] as const).map((id) => ({
      kind: "swatch",
      color: filaments[id],
      label: t(`relief.color.${id}`),
    })),
  };
}

/** Colours stacked by height on a print: each one with the heights it covers. */
export function bandLegend(
  colors: string[],
  changes: number[],
  bottomMm: number,
  topMm: number,
  t: TFunction,
): LegendGroup {
  const cuts = [0, ...changes, Math.max(bottomMm, topMm)];
  return {
    id: "bands",
    title: t("legend.filaments"),
    items: colors
      .map((color, k): LegendItem => ({
        kind: "swatch",
        color,
        label: `${cuts[k].toFixed(1)}–${cuts[k + 1].toFixed(1)} mm`,
      }))
      .reverse(),
    note: t("legend.height"),
  };
}
