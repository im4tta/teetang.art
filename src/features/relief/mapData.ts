/** The figures and names for whatever is on the map: Cambodia's own, or the world's. */
import { yToLat } from "../plate/geo";
import { isSpread, onPiece, type Arrangement } from "./arrange";
import { isCambodian, isProvince, loadCambodia } from "./cambodia";
import type { Metric, Region, RegionData } from "./figures";
import { isGroup, isOsmId, type ReliefPlace } from "./places";
import { WORLD_METRICS, loadNames, loadWorldFigures } from "./world";

const isCountryId = (id: string) => !isOsmId(id) && /^[A-Z]{2,3}$/.test(id) && !isGroup(id);

/** Which figures these places can be shown by, if any. */
export function figuresFor(place: string, others: string): "world" | "cambodia" | null {
  const ids = [place, ...others.split(",").filter(Boolean)];
  if (isGroup(place)) return "world";
  if (ids.length === 1) return place === "KH" || isProvince(place) ? "cambodia" : null;
  if (ids.every(isProvince)) return "cambodia";
  return ids.filter(isCountryId).length > 1 ? "world" : null;
}

const GAPS = { cambodia: 0.0125, world: 0.003 };

export async function loadMapData(
  map: Arrangement,
  names: { peaks: boolean; towns: boolean; sites: boolean },
): Promise<RegionData> {
  const { pieces, view } = map;
  const ids = pieces.map(({ place }) => place.id);
  const single = pieces.length === 1;
  const spread = isSpread(view);
  const kind = single
    ? figuresFor(ids[0], "")
    : ids.every(isProvince)
      ? "cambodia"
      : ids.some(isCountryId)
        ? "world"
        : null;
  const own = ids.some(isCambodian);
  const [cambodia, figures, world] = await Promise.all([
    own ? loadCambodia(single ? ids[0] : "KH") : null,
    kind === "world" || spread ? loadWorldFigures() : null,
    names.towns || (names.peaks && !ids.every(isCambodian)) ? loadNames() : null,
  ]);

  const moved = (piece: Arrangement["pieces"][number], at: [number, number]) =>
    onPiece(map, piece, at);
  const regionOf = (piece: Arrangement["pieces"][number]): Region | null => {
    const { place, rings } = piece;
    const known =
      kind === "world"
        ? figures!.countries.get(place.id)
        : cambodia?.regions.find((region) => region.id === place.id);
    if (!known) return null;
    const middle: [number, number] = [
      (piece.frame.west + piece.frame.east) / 2,
      (piece.frame.north + piece.frame.south) / 2,
    ];
    return {
      id: place.id,
      name: place.name,
      nameKm: place.nameKm ?? place.name,
      rings,
      at: moved(piece, known.at) ?? moved(piece, middle) ?? known.at,
      values: known.values,
    };
  };

  /** Points on the map, each with the piece it is on when they are set apart. */
  const spots = <T extends [number, number, ...unknown[]]>(
    list: (place: ReliefPlace) => T[] | undefined,
  ): T[] =>
    (spread ? pieces : pieces.slice(0, 1)).flatMap((piece) =>
      (list(piece.place) ?? []).flatMap(([lon, lat, ...rest]) => {
        const at = moved(piece, [lon, lat]);
        return at ? [[...at, ...rest] as unknown as T] : [];
      }),
    );
  const allCambodian = ids.every(isCambodian);
  const peaks = names.peaks
    ? spots((place) =>
        (spread ? isCambodian(place.id) : allCambodian) ? cambodia?.peaks : world?.peaks,
      )
    : [];
  const span = map.bounds.x1 - map.bounds.x0;

  return {
    regions: single
      ? (cambodia?.regions ?? [])
      : kind
        ? pieces.map(regionOf).filter((region) => region !== null)
        : [],
    metrics: kind === "world" ? WORLD_METRICS : (cambodia?.metrics ?? []),
    info: kind === "world" ? figures!.info : (cambodia?.info ?? {}),
    sliver: GAPS[kind ?? "world"],
    peaks: spread ? peaks.sort((a, b) => b[3] - a[3]) : peaks,
    // Set apart, places outside Cambodia have none of its sites.
    sites: names.sites
      ? spots((place) => (!spread || isCambodian(place.id) ? cambodia?.sites : undefined))
      : [],
    towns: names.towns ? spots(() => world?.towns) : [],
    pieces: spread
      ? pieces.map(({ place, box, area }) => {
          // Outlines are simplified: the official figure is better, where there is one.
          const official = figures!.countries.get(place.id)?.values.area;
          const size = Number((official ?? area).toPrecision(3)).toLocaleString("en-US");
          return {
            at: [
              (map.bounds.x0 + ((box[0] + box[2]) / 2) * span) * 360 - 180,
              yToLat(map.bounds.y0 + Math.min(0.995, box[3] + 0.02) * span),
            ] as [number, number],
            name: place.name,
            nameKm: place.nameKm ?? place.name,
            detail: [`${size} km²`, `${size} គ.ម.²`] as [string, string],
          };
        })
      : [],
  };
}

export interface FactSheet {
  metrics: readonly Metric[];
  info: RegionData["info"];
  columns: {
    id: string;
    values: Region["values"];
    /** Where a figure is for another year than the rest. */
    years: Partial<Record<Metric, number>>;
    /** Place among all with a figure, the highest first. */
    ranks: Partial<Record<Metric, [rank: number, of: number]>>;
  }[];
  world: boolean;
}

/** Figures for each of these places, with their rank in the world or in Cambodia. */
export async function loadFacts(ids: string[]): Promise<FactSheet | null> {
  const provinces = ids.length > 0 && ids.every(isProvince);
  const wanted = provinces ? ids : ids.filter(isCountryId);
  if (!wanted.length) return null;
  let all: Map<string, { values: Region["values"]; years?: FactSheet["columns"][number]["years"] }>;
  let metrics: readonly Metric[];
  let info: RegionData["info"];
  if (provinces) {
    const cambodia = await loadCambodia("KH");
    all = new Map(cambodia.regions.map((region) => [region.id, region]));
    ({ metrics, info } = cambodia);
  } else {
    const world = await loadWorldFigures();
    all = world.countries;
    metrics = WORLD_METRICS;
    info = world.info;
  }
  const sorted = new Map(
    metrics.map((metric) => [
      metric,
      [...all.values()]
        .map(({ values }) => values[metric])
        .filter((value) => typeof value === "number")
        .sort((a, b) => b - a),
    ]),
  );
  return {
    metrics,
    info,
    world: !provinces,
    columns: wanted
      .filter((id) => all.has(id))
      .map((id) => {
        const { values, years = {} } = all.get(id)!;
        const ranks: FactSheet["columns"][number]["ranks"] = {};
        for (const metric of metrics) {
          const value = values[metric];
          const list = sorted.get(metric)!;
          if (typeof value === "number") ranks[metric] = [list.indexOf(value) + 1, list.length];
        }
        return { id, values, years, ranks };
      }),
  };
}
