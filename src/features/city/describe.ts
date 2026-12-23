/** What each layer says: its line of figures, its place in the legend, and the totals. */
import type { TranslationKey } from "@/context/i18n/types";
import type { LegendGroup, LegendItem } from "../legend/legend";
import type { CitySettings, LayerId } from "./citySettings";
import { contourStep, groundRange } from "./contourStep";
import { COLORS, RAIN_FULL_M, heightTop, viewTop, type Findings } from "./paint";
import { PLACE_KINDS, RAIN_STEPS, STREET_KINDS, type CityData, type StreetKind } from "./types";

export type Translate = (key: TranslationKey) => string;

export const count = (n: number) => Math.round(n).toLocaleString("en-US");
const metres = (n: number) => (n < 10 ? n.toFixed(1) : String(Math.round(n)));
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole);

export interface Note {
  id: LayerId;
  title: string;
  lines: string[];
  /** Shares of buildings by height, for a small chart. */
  bars?: number[];
  color: string;
}

export interface Totals {
  id: "buildings" | "streets" | "trees" | "places" | "people" | "area";
  value: string;
  label: string;
}

const kmOf = (data: CityData, kinds?: StreetKind[]) =>
  data.streets.reduce(
    (sum, { length, inside, kind }) =>
      inside && (!kinds || kinds.includes(kind)) ? sum + length : sum,
    0,
  ) / 1000;

export const greenShare = (data: CityData, mask: Uint8Array) => {
  if (!data.canopy) return null;
  let green = 0;
  let all = 0;
  data.canopy.forEach((height, k) => {
    if (!mask[k]) return;
    all++;
    if (height >= 3) green++;
  });
  return all ? green / all : null;
};

function heightsOf(data: CityData) {
  const heights = data.buildings.map(({ height }) => height).sort((a, b) => a - b);
  const top = heightTop(data);
  const bars = new Array<number>(10).fill(0);
  for (const height of heights) bars[Math.min(9, Math.floor((height / top) * 10))]++;
  const most = Math.max(1, ...bars);
  return {
    middle: heights[heights.length >> 1] ?? 0,
    highest: heights[heights.length - 1] ?? 0,
    bars: bars.map((n) => n / most),
  };
}

export function notesFor(
  data: CityData,
  found: Findings,
  settings: CitySettings,
  mask: Uint8Array,
  t: Translate,
): Note[] {
  const { low, high } = groundRange(data.ground, data.shape);
  const { middle, highest, bars } = heightsOf(data);
  const share = (n: number) => `${Math.round(n * 100)}%`;
  const say = (key: TranslationKey, values: Record<string, string>) => fill(t(key), values);
  const lines: Record<LayerId, () => string[]> = {
    terrain: () => [
      say("city.note.ground", { low: metres(low), high: metres(high) }),
      say("city.note.relief", { n: metres(high - low) }),
    ],
    rain: () =>
      found.rain
        ? [
            `${settings.mm} mm`,
            say("city.note.reached", {
              n: count(found.rain.counts[1] + found.rain.counts[2] + found.rain.counts[3]),
            }),
          ]
        : [`${settings.mm} mm`],
    space: () =>
      settings.space === "shade"
        ? found.shade
          ? [say("city.note.shade", { n: share(found.shade.share) })]
          : []
        : found.open
          ? [
              settings.space === "sky"
                ? say("city.note.sky", { n: share(found.open.meanSky) })
                : say("city.note.view", { n: count(found.open.longest) }),
            ]
          : [],
    streets: () => [
      `${kmOf(data).toFixed(1)} km`,
      say("city.note.segments", { n: count(data.streets.filter((s) => s.inside).length) }),
    ],
    green: () => {
      const green = greenShare(data, mask);
      return [
        say("city.note.trees", { n: count(data.treeCount) }),
        ...(green === null ? [] : [say("city.note.cover", { n: share(green) })]),
      ];
    },
    places: () => [say("city.note.places", { n: count(data.places.length) })],
    buildings: () => [
      say("city.note.buildings", { n: count(data.buildings.length + data.leftOut) }),
      say("city.note.heights", { middle: metres(middle), highest: metres(highest) }),
    ],
  };
  const color: Record<LayerId, string> = {
    terrain: COLORS.contour,
    rain: COLORS.rain[2],
    space:
      settings.space === "shade"
        ? COLORS.shade
        : settings.space === "sky"
          ? COLORS.sky[1]
          : COLORS.view[2],
    streets: COLORS.street.main,
    green: COLORS.tree[1],
    places: COLORS.place.food,
    buildings: COLORS.wet[0],
  };
  return settings.layers.map((id) => ({
    id,
    title: t(`city.layer.${id}`),
    lines: lines[id](),
    color: color[id],
    ...(id === "buildings" && { bars }),
  }));
}

export function legendFor(
  data: CityData,
  found: Findings,
  settings: CitySettings,
  t: Translate,
): LegendGroup[] {
  const swatch = (color: string, label: string, amount?: number): LegendItem => ({
    kind: "swatch",
    color,
    label,
    ...(amount !== undefined && { count: count(amount) }),
  });
  const line = (color: string, label: string, amount?: string): LegendItem => ({
    kind: "line",
    color,
    label,
    ...(amount && { count: amount }),
  });
  const groups: Record<LayerId, () => LegendGroup> = {
    terrain: () => {
      const items: LegendItem[] = [
        line(
          COLORS.contour,
          fill(t("city.legend.contour"), {
            n: String(Number(contourStep(data.ground, data.shape).toFixed(1))),
          }),
        ),
      ];
      if (data.waters.length + data.streams.length)
        items.push(swatch(COLORS.water, t("city.legend.water")));
      return { id: "terrain", title: t("city.layer.terrain"), items };
    },
    rain: () => ({
      id: "rain",
      title: `${t("city.layer.rain")} · ${settings.mm} mm`,
      items: [
        {
          kind: "ramp",
          colors: COLORS.rain,
          from: t("city.legend.shallow"),
          to: `${RAIN_FULL_M * 100}+ cm`,
          label: t("city.legend.depth"),
        },
      ],
    }),
    space: () => {
      if (settings.space === "shade")
        return {
          id: "space",
          title: `${t("city.space.shade")} · ${settings.hour}:00`,
          items: [
            swatch(COLORS.shade, t("city.legend.inShade")),
            swatch(COLORS.sun, t("city.legend.inSun")),
          ],
        };
      const sky = settings.space === "sky";
      return {
        id: "space",
        title: t(sky ? "city.space.sky" : "city.space.view"),
        items: [
          {
            kind: "ramp",
            colors: sky ? COLORS.sky : COLORS.view,
            from: sky ? "0%" : "0 m",
            to: sky ? "100%" : `${count(viewTop(data))}+ m`,
            label: t(sky ? "city.legend.sky" : "city.legend.view"),
          },
        ],
      };
    },
    streets: () => {
      const mode = settings.streets;
      const title = `${t("city.layer.streets")} · ${t(`city.streets.${mode}`)}`;
      if (mode === "routes")
        return {
          id: "streets",
          title,
          items: [
            line(COLORS.routes[4], t("city.legend.route4")),
            line(COLORS.routes[3], t("city.legend.route3")),
            line(COLORS.routes[2], t("city.legend.route2")),
            line(COLORS.routes[1], t("city.legend.route1")),
            line(COLORS.routes[0], t("city.legend.route0")),
          ],
        };
      if (mode === "walk")
        return {
          id: "streets",
          title,
          items: [
            { kind: "dot", color: COLORS.accent, label: t("city.legend.start") },
            ...[5, 10, 15].map((n, k) =>
              line(COLORS.walk[k], fill(t("city.legend.minutes"), { n: String(n) })),
            ),
            line(COLORS.walk[3], t("city.legend.farther")),
          ],
        };
      if (mode === "shade")
        return {
          id: "streets",
          title: `${title} · ${settings.hour}:00`,
          items: [
            {
              kind: "ramp",
              colors: [COLORS.sun, "#b9995f", COLORS.shade],
              from: t("city.legend.allSun"),
              to: t("city.legend.allShade"),
            },
          ],
        };
      return {
        id: "streets",
        title,
        items: STREET_KINDS.map((kind) =>
          line(
            COLORS.street[kind],
            t(`city.street.${kind}`),
            `${kmOf(data, [kind]).toFixed(1)} km`,
          ),
        ),
      };
    },
    green: () => ({
      id: "green",
      title: t("city.layer.green"),
      items: [
        swatch(COLORS.park, t("city.legend.park")),
        ...(data.canopy
          ? [
              {
                kind: "ramp" as const,
                colors: COLORS.tree,
                from: "3 m",
                to: "20+ m",
                label: t("city.legend.canopy"),
              },
            ]
          : []),
      ],
      note: t("city.legend.treesNote"),
    }),
    places: () => ({
      id: "places",
      title: t("city.layer.places"),
      items: PLACE_KINDS.filter((kind) => settings.kinds.includes(kind)).map((kind) => ({
        kind: "dot",
        color: COLORS.place[kind],
        label: t(`city.place.${kind}`),
        count: count(data.places.filter((place) => place.kind === kind).length),
      })),
    }),
    buildings: () => {
      const title = t("city.layer.buildings");
      if (settings.buildings === "rain") {
        const [a, b, c] = RAIN_STEPS.map((n) => String(Math.round(n * 100)));
        const labels = [
          t("city.legend.dry"),
          `${a}–${b} cm`,
          `${b}–${c} cm`,
          fill(t("city.legend.over"), { n: c }),
        ];
        return {
          id: "buildings",
          title: `${title} · ${t("city.buildings.rain")}`,
          items: labels.map((label, k) => swatch(COLORS.wet[k], label, found.rain?.counts[k])),
        };
      }
      return {
        id: "buildings",
        title,
        items:
          settings.buildings === "height"
            ? [
                {
                  kind: "ramp",
                  colors: COLORS.height,
                  from: "0 m",
                  to: `${heightTop(data)}+ m`,
                  label: t("city.buildings.height"),
                },
              ]
            : [swatch(COLORS.building, title, data.buildings.length)],
      };
    },
  };
  return settings.layers
    .map((id) => groups[id]())
    .filter(({ items }) => items.length)
    .reverse();
}

export function totalsFor(data: CityData, t: Translate): Totals[] {
  const all: [Totals["id"], string | null][] = [
    ["buildings", count(data.buildings.length + data.leftOut)],
    ["streets", `${kmOf(data).toFixed(1)} km`],
    ["trees", count(data.treeCount)],
    ["places", count(data.places.length)],
    ["people", data.people === null ? null : `≈ ${count(Number(data.people.toPrecision(3)))}`],
    ["area", `${data.areaKm2.toFixed(data.areaKm2 < 10 ? 2 : 1)} km²`],
  ];
  return all.flatMap(([id, value]) =>
    value === null ? [] : [{ id, value, label: t(`city.total.${id}`) }],
  );
}

/** Rows for two cities side by side. */
export function compareRows(
  cities: { data: CityData; found: Findings; mask: Uint8Array }[],
  t: Translate,
): { id: string; label: string; values: string[] }[] {
  const percent = (n: number | null) => (n === null ? "–" : `${Math.round(n * 100)}%`);
  const each = (id: string, label: string, value: (city: (typeof cities)[number]) => string) => ({
    id,
    label,
    values: cities.map(value),
  });
  return [
    each("area", t("city.total.area"), ({ data }) => `${data.areaKm2.toFixed(2)} km²`),
    each("people", t("city.compare.density"), ({ data }) =>
      data.people === null ? "–" : count(Number((data.people / data.areaKm2).toPrecision(3))),
    ),
    each("buildings", t("city.compare.buildings"), ({ data }) =>
      count((data.buildings.length + data.leftOut) / data.areaKm2),
    ),
    each("height", t("city.compare.height"), ({ data }) => `${metres(heightsOf(data).middle)} m`),
    each(
      "streets",
      t("city.compare.streets"),
      ({ data }) => `${(kmOf(data) / data.areaKm2).toFixed(1)} km`,
    ),
    each("green", t("city.compare.green"), ({ data, mask }) => percent(greenShare(data, mask))),
    each("places", t("city.compare.places"), ({ data }) =>
      count(data.places.length / data.areaKm2),
    ),
    each("rain", t("city.compare.rain"), ({ found }) => {
      if (!found.rain) return "–";
      const [dry, ...wet] = found.rain.counts;
      const sum = wet.reduce((a, b) => a + b, 0);
      return percent(dry + sum ? sum / (dry + sum) : null);
    }),
    each("shade", t("city.compare.shade"), ({ found }) => percent(found.shade?.share ?? null)),
  ];
}
