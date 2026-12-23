/**
 * The layers as flat plates to print: a card in the shape of the area, with
 * what the layer shows standing on it in its own colour.
 */
import { ShapeUtils, Vector2 } from "three";
import type { TranslationKey } from "@/context/i18n/types";
import type { PrintPart } from "../studio/meshJobs";
import { sampleGrid } from "./analysis";
import type { CitySettings, LayerId } from "./citySettings";
import { autoTall, stretchOf } from "./CityScene";
import { groundRange } from "./contourStep";
import { COLORS, RAIN_FULL_M, RAIN_LEAST_M, TREE_FULL_M, viewTop, type Findings } from "./paint";
import { ringsOf } from "./shape";
import { PLACE_KINDS, GRID, type CityData } from "./types";

const CARD_MM = 1.6;
const GROUND_MM = 2;
/** What stands on a card starts a little inside it, so the two fuse. */
const SINK_MM = 0.2;
const APART_MM = 8;
/** Narrower lines than this do not print. */
const LEAST_MM = 0.8;

export interface PlatePart extends PrintPart {
  layer: LayerId;
}

/** Coverage 0..1 at the points of a `size × size` grid, drawn by `draw` in grid units. */
function coverage(size: number, draw: (ctx: CanvasRenderingContext2D) => void): Float32Array {
  const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = ctx.strokeStyle = "#ffffff";
  ctx.lineCap = ctx.lineJoin = "round";
  draw(ctx);
  const { data } = ctx.getImageData(0, 0, size, size);
  const out = new Float32Array(size * size);
  for (let k = 0; k < out.length; k++) {
    const edge = k % size === 0 || k % size === size - 1 || k < size || k >= size * (size - 1);
    out[k] = edge ? 0 : data[k * 4 + 3] / 255;
  }
  return out;
}

function trace(ctx: CanvasRenderingContext2D, rings: number[][], size: number, scale = 1) {
  for (const ring of rings) {
    for (let k = 0; k < ring.length; k += 2)
      ctx.lineTo(
        ((ring[k] - 0.5) * scale + 0.5) * size,
        ((ring[k + 1] - 0.5) * scale + 0.5) * size,
      );
    ctx.closePath();
  }
}

/** A closed solid over the covered part of a grid, from `bottom` up to `top(k)`, in millimetres. */
export function solidOver(
  cover: Float32Array,
  size: number,
  widthMm: number,
  bottom: number,
  top: (k: number) => number,
): Float32Array {
  const out: number[] = [];
  const x = (i: number) => (i / (size - 1) - 0.5) * widthMm;
  const y = (j: number) => (0.5 - j / (size - 1)) * widthMm;
  type Point = [number, number, number];
  const inside = (k: number) => cover[k] > 0.5;
  const crossing = (a: number, b: number): Point => {
    const [from, to] = a < b ? [a, b] : [b, a];
    const t = Math.min(0.94, Math.max(0.06, (cover[from] - 0.5) / (cover[from] - cover[to])));
    const [i, j] = [from % size, Math.floor(from / size)];
    const across = to - from === 1;
    return [x(i + (across ? t : 0)), y(j + (across ? 0 : t)), top(inside(from) ? from : to)];
  };
  for (let j = 0; j < size - 1; j++) {
    for (let i = 0; i < size - 1; i++) {
      const a = j * size + i;
      // Counter-clockwise from above, with y to the north.
      const corners = [a, a + size, a + size + 1, a + 1];
      const polygon: { point: Point; leaves: boolean }[] = [];
      for (let c = 0; c < 4; c++) {
        const [here, next] = [corners[c], corners[(c + 1) % 4]];
        if (inside(here))
          polygon.push({
            point: [x(here % size), y(Math.floor(here / size)), top(here)],
            leaves: false,
          });
        if (inside(here) !== inside(next))
          polygon.push({ point: crossing(here, next), leaves: inside(here) });
      }
      for (let c = 1; c + 1 < polygon.length; c++) {
        const [p, q, r] = [polygon[0].point, polygon[c].point, polygon[c + 1].point];
        out.push(...p, ...q, ...r);
        out.push(p[0], p[1], bottom, r[0], r[1], bottom, q[0], q[1], bottom);
      }
      polygon.forEach(({ point: p, leaves }, c) => {
        if (!leaves) return;
        // The outline runs from where it leaves the area to where it comes back.
        const q = polygon[(c + 1) % polygon.length].point;
        out.push(p[0], p[1], bottom, q[0], q[1], bottom, ...q);
        out.push(p[0], p[1], bottom, ...q, ...p);
      });
    }
  }
  return new Float32Array(out);
}

/** Every building as its own closed block, a hair smaller than it is so that neighbours stay apart. */
function blocks(data: CityData, widthMm: number, tall: number): Float32Array {
  const out: number[] = [];
  const size = data.bounds.sizeMeters;
  const mm = widthMm / size;
  for (const { rings, u, v, height } of data.buildings) {
    const outlines = rings.map((ring) => {
      const line: Vector2[] = [];
      for (let k = 0; k < ring.length; k += 2) {
        const px = u + (ring[k] - u) * 0.985;
        const py = v + (ring[k + 1] - v) * 0.985;
        const point = new Vector2((px - 0.5) * widthMm, (0.5 - py) * widthMm);
        if (!line.length || point.distanceTo(line[line.length - 1]) > 0.01) line.push(point);
      }
      while (line.length > 1 && line[0].distanceTo(line[line.length - 1]) < 0.01) line.pop();
      return line;
    });
    if (outlines[0].length < 3 || Math.abs(ShapeUtils.area(outlines[0])) < 0.12) continue;
    const solid = outlines.filter((line) => line.length > 2);
    solid.forEach((line, k) => {
      if (ShapeUtils.isClockWise(line) !== k > 0) line.reverse();
    });
    const [z0, z1] = [CARD_MM - SINK_MM, CARD_MM + Math.max(0.4, height * tall * mm)];
    const all = solid.flat();
    for (const [a, b, c] of ShapeUtils.triangulateShape(solid[0], solid.slice(1))) {
      const [p, q, r] = [all[a], all[b], all[c]];
      out.push(p.x, p.y, z1, q.x, q.y, z1, r.x, r.y, z1);
      out.push(p.x, p.y, z0, r.x, r.y, z0, q.x, q.y, z0);
    }
    for (const line of solid) {
      line.forEach((p, k) => {
        const q = line[(k + 1) % line.length];
        out.push(p.x, p.y, z0, q.x, q.y, z0, q.x, q.y, z1);
        out.push(p.x, p.y, z0, q.x, q.y, z1, p.x, p.y, z1);
      });
    }
  }
  return new Float32Array(out);
}

export function plateParts(
  data: CityData,
  found: Findings,
  settings: CitySettings,
  widthMm: number,
  t: (key: TranslationKey) => string,
): PlatePart[] {
  // Three points to a millimetre, as fine as a nozzle draws.
  const size = Math.min(700, Math.max(240, Math.round(widthMm * 3)));
  const rings = ringsOf(data.shape);
  const area = coverage(size, (ctx) => {
    ctx.beginPath();
    trace(ctx, rings, size, 0.985);
    ctx.fill("evenodd");
  });
  const within = (cover: Float32Array) => cover.map((value, k) => Math.min(value, area[k]));
  const at = (k: number): [number, number] => [
    ((k % size) + 0.5) / size,
    (Math.floor(k / size) + 0.5) / size,
  ];
  const fineAt = (grid: ArrayLike<number>, k: number) => {
    const [u, v] = at(k);
    return grid[Math.floor(v * data.fine) * data.fine + Math.floor(u * data.fine)];
  };
  const pixel = size / widthMm;
  const metre = size / data.bounds.sizeMeters;
  const name = (layer: LayerId) => t(`city.layer.${layer}`);
  const card = (layer: LayerId): PlatePart => ({
    id: `${layer}-card`,
    layer,
    name: `${name(layer)} · ${t("city.print.card")}`,
    color: "#f2efe8",
    soup: solidOver(area, size, widthMm, 0, () => CARD_MM),
  });
  const raised = (
    layer: LayerId,
    color: string,
    cover: Float32Array,
    high: (k: number) => number,
    id = layer as string,
    label = name(layer),
    // Two solids on one card must not share edges, or slicers read them as torn.
    sink = SINK_MM,
  ): PlatePart => ({
    id,
    layer,
    name: label,
    color,
    soup: solidOver(within(cover), size, widthMm, CARD_MM - sink, (k) => CARD_MM + high(k)),
  });
  const tall = settings.tall || autoTall(data);

  const layers: Record<LayerId, () => PlatePart[]> = {
    terrain: () => {
      const { low } = groundRange(data.ground, data.shape);
      const rise = (stretchOf(data) * widthMm) / data.bounds.sizeMeters;
      return [
        {
          id: "terrain",
          layer: "terrain",
          name: name("terrain"),
          color: "#d9d2c3",
          soup: solidOver(area, size, widthMm, 0, (k) => {
            const height = sampleGrid(data.ground, GRID, ...at(k)) - low;
            return GROUND_MM + Math.max(0, height) * rise;
          }),
        },
      ];
    },
    rain: () => {
      const depth = found.rain?.depth;
      if (!depth) return [];
      const wet = new Float32Array(size * size);
      for (let k = 0; k < wet.length; k++)
        wet[k] = Math.min(1, sampleGrid(depth, GRID, ...at(k)) / (RAIN_LEAST_M * 2));
      return [
        card("rain"),
        raised(
          "rain",
          COLORS.rain[1],
          wet,
          (k) => 0.6 + 1.6 * Math.min(1, sampleGrid(depth, GRID, ...at(k)) / RAIN_FULL_M),
        ),
      ];
    },
    space: () => {
      const { open, shade } = found;
      if (settings.space === "shade") {
        if (!shade) return [];
        const dark = new Float32Array(size * size).map((_, k) => fineAt(shade.mask, k));
        return [card("space"), raised("space", COLORS.shade, dark, () => 0.8)];
      }
      if (!open) return [];
      const top = viewTop(data);
      const value = (k: number) => {
        const [u, v] = at(k);
        const cell = Math.floor(v * GRID) * GRID + Math.floor(u * GRID);
        return settings.space === "sky" ? open.sky[cell] : Math.min(1, open.view[cell] / top);
      };
      const free = new Float32Array(size * size).map((_, k) => (value(k) >= 0 ? 1 : 0));
      return [
        card("space"),
        raised("space", COLORS.view[1], free, (k) => 0.4 + 2.4 * Math.max(0, value(k))),
      ];
    },
    streets: () => {
      const wide = { main: 14, middle: 9, small: 5, foot: 0 };
      const least = { main: 2, middle: 1.4, small: 1, foot: 0 };
      const cover = coverage(size, (ctx) => {
        for (const { line, kind } of data.streets) {
          if (kind === "foot") continue;
          ctx.lineWidth = Math.max(LEAST_MM * least[kind] * pixel, wide[kind] * metre);
          ctx.beginPath();
          for (let k = 0; k < line.length; k += 2) ctx.lineTo(line[k] * size, line[k + 1] * size);
          ctx.stroke();
        }
      });
      return [card("streets"), raised("streets", COLORS.street.main, cover, () => 1)];
    },
    green: () => {
      const { canopy } = data;
      const parks = coverage(size, (ctx) => {
        for (const shape of data.greens) {
          ctx.beginPath();
          trace(ctx, shape, size);
          ctx.fill("evenodd");
        }
      });
      const crowns = canopy
        ? new Float32Array(size * size).map((_, k) => (fineAt(canopy, k) >= 3 ? 1 : 0))
        : coverage(size, (ctx) => {
            for (const [u, v] of data.trees) {
              ctx.beginPath();
              ctx.arc(u * size, v * size, pixel * 0.7, 0, Math.PI * 2);
              ctx.fill();
            }
          });
      const parts = [card("green")];
      if (within(parks).some((value) => value > 0.5))
        parts.push(raised("green", COLORS.park, parks, () => 0.6, "parks", t("city.legend.park")));
      if (within(crowns).some((value) => value > 0.5))
        parts.push(
          raised(
            "green",
            COLORS.tree[1],
            crowns,
            (k) => 1 + 2 * Math.min(1, (canopy ? fineAt(canopy, k) : 8) / TREE_FULL_M),
            "trees",
            t("city.total.trees"),
            SINK_MM * 2,
          ),
        );
      return parts;
    },
    places: () => {
      const parts = [card("places")];
      for (const kind of settings.kinds) {
        const cover = coverage(size, (ctx) => {
          for (const place of data.places) {
            if (place.kind !== kind) continue;
            ctx.beginPath();
            ctx.arc(place.u * size, place.v * size, pixel * 0.9, 0, Math.PI * 2);
            ctx.fill();
          }
        });
        if (within(cover).some((value) => value > 0.5))
          parts.push(
            raised(
              "places",
              COLORS.place[kind],
              cover,
              // Tops a hair apart, for the same reason as their undersides.
              () => 2 + 0.04 * PLACE_KINDS.indexOf(kind),
              `places-${kind}`,
              t(`city.place.${kind}`),
              SINK_MM * (0.5 + 0.12 * PLACE_KINDS.indexOf(kind)),
            ),
          );
      }
      return parts;
    },
    buildings: () => [
      card("buildings"),
      {
        id: "buildings",
        layer: "buildings",
        name: name("buildings"),
        color: "#3b3b39",
        soup: blocks(data, widthMm, tall),
      },
    ],
  };
  return settings.layers.flatMap((id) => layers[id]());
}

/** Plates laid out next to each other, as many to a row as a square of them needs. */
export function layOut(parts: PlatePart[], widthMm: number): PlatePart[] {
  const plates = [...new Set(parts.map(({ layer }) => layer))];
  const across = Math.ceil(Math.sqrt(plates.length));
  const step = widthMm + APART_MM;
  return parts.map((part) => {
    const n = plates.indexOf(part.layer);
    const soup = part.soup.slice();
    const [dx, dy] = [(n % across) * step, -Math.floor(n / across) * step];
    for (let k = 0; k < soup.length; k += 3) {
      soup[k] += dx;
      soup[k + 1] += dy;
    }
    return { ...part, soup };
  });
}
