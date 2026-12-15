/**
 * What a hike looks like from the elevation data: how far it climbs, descends
 * and runs level, how steep each stretch is, how long it takes, and the places
 * along it worth knowing about (the summit, steep ground, streams, exposed
 * ridges). Everything comes from the plate's height grid, so it is only as
 * good as that: about 30 m between samples in most places.
 */
import type { HeightGrid } from "./elevationCore";
import { drainageTree } from "./drainage";
import type { PlateBounds } from "./geo";
import {
  distanceMetres,
  distanceStep,
  onPlate,
  sampleGrid,
  toPlateUv,
  type LatLon,
} from "./routes";

export type TrailPointKind = "start" | "finish" | "summit" | "steep" | "water" | "ridge";

export interface TrailPoint {
  kind: TrailPointKind;
  /** Distance from the start of the trip, in metres. */
  distance: number;
  /** Metres above sea level. */
  elevation: number;
  /** Plate position, 0..1 from the west and from the north. */
  u: number;
  v: number;
  /** steep: gradient in percent; water: area drained in km²; ridge: metres above the ground around it. */
  detail?: number;
}

/** 0 gentle, 1 moderate, 2 steep, 3 very steep. */
export type TrailLevel = 0 | 1 | 2 | 3;

/** Upper edges of the gradient levels, in percent. */
export const TRAIL_LEVELS = [8, 15, 25] as const;
/** Gradients inside this many percent count as level ground. */
const FLAT_PERCENT = 5;

export interface TrailSegment {
  from: [number, number];
  to: [number, number];
  level: TrailLevel;
  /** Signed gradient in percent, positive uphill. */
  grade: number;
}

export interface TrailSection {
  /** Distances along the trip, in metres. */
  from: number;
  to: number;
  /** Metres climbed in this section. */
  gain: number;
}

export interface TrailSummary {
  length: number;
  ascent: number;
  descent: number;
  min: number;
  max: number;
  /** Metres of the trip that climb, descend or run level. */
  upM: number;
  downM: number;
  flatM: number;
  /** Walking time by Naismith's rule: 5 km/h plus an hour for every 600 m climbed. */
  minutes: number;
  sectionStep: number;
  sections: TrailSection[];
  /** How many separate streams the line meets, before the list is cut down to the biggest few. */
  streamCount: number;
  /** Start, finish and what lies between, in order of distance. */
  points: TrailPoint[];
  segments: TrailSegment[];
}

interface Sample {
  distance: number;
  u: number;
  v: number;
  elevation: number;
  /** Where on a day this sample falls: samples of one day join up; days do not. */
  run: number;
}

const levelOf = (percent: number): TrailLevel => {
  const grade = Math.abs(percent);
  return grade < TRAIL_LEVELS[0]
    ? 0
    : grade < TRAIL_LEVELS[1]
      ? 1
      : grade < TRAIL_LEVELS[2]
        ? 2
        : 3;
};

/** Naismith's rule, in minutes. */
export const naismithMinutes = (lengthM: number, ascentM: number) =>
  60 * (lengthM / 5000 + ascentM / 600);

/** Walks each day's line in even steps, keeping the samples that lie on the plate. */
function sampleTrail(
  grid: HeightGrid,
  bounds: PlateBounds,
  tracks: LatLon[][],
  step: number,
): Sample[] {
  const samples: Sample[] = [];
  let offset = 0;
  let run = 0;
  for (const track of tracks) {
    if (track.length < 2) continue;
    let travelled = 0;
    let previous: Sample | null = null;
    let wasOn = false;
    for (let k = 1; k < track.length; k++) {
      const a = track[k - 1];
      const b = track[k];
      const leg = distanceMetres(a, b);
      if (leg <= 0) continue;
      const count = Math.max(1, Math.round(leg / step));
      for (let s = k === 1 ? 0 : 1; s <= count; s++) {
        const t = s / count;
        const point: LatLon = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        const d = travelled + leg * t;
        if (!onPlate(bounds, point)) {
          wasOn = false;
          continue;
        }
        if (!wasOn && previous) run++;
        wasOn = true;
        const [u, v] = toPlateUv(bounds, point);
        const elevation = sampleGrid(grid, u, v);
        previous = { distance: offset + d, u, v, elevation, run };
        samples.push(previous);
      }
      travelled += leg;
    }
    offset += travelled;
    run++;
  }
  return samples;
}

/** Height above the ground in a ring around a point: positive on ridges and tops. */
function heightAboveSurroundings(
  grid: HeightGrid,
  u: number,
  v: number,
  radiusM: number,
  widthM: number,
): number {
  const r = radiusM / widthM;
  let sum = 0;
  const directions = 16;
  for (let k = 0; k < directions; k++) {
    const angle = (k / directions) * Math.PI * 2;
    sum += sampleGrid(grid, u + Math.cos(angle) * r, v + Math.sin(angle) * r);
  }
  return sampleGrid(grid, u, v) - sum / directions;
}

export function analyseTrail(
  grid: HeightGrid,
  bounds: PlateBounds,
  tracks: LatLon[][],
): TrailSummary | null {
  const cellM = bounds.sizeMeters / (grid.size - 1);
  const step = Math.min(100, Math.max(20, cellM));
  const samples = sampleTrail(grid, bounds, tracks, step);
  if (samples.length < 3) return null;

  const length = samples[samples.length - 1].distance - samples[0].distance;
  if (length <= 0) return null;

  // Gradient of each stretch, over a window of about 150 m so noise does not flicker.
  const half = Math.max(1, Math.round(75 / step));
  const gradeAt = (i: number): number => {
    const a = samples[Math.max(0, i - half)];
    const b = samples[Math.min(samples.length - 1, i + 1 + half)];
    const run = a.run === samples[i].run && b.run === samples[i].run;
    const d = b.distance - a.distance;
    return run && d > 0 ? ((b.elevation - a.elevation) / d) * 100 : 0;
  };

  const segments: TrailSegment[] = [];
  let upM = 0;
  let downM = 0;
  let flatM = 0;
  const grades: number[] = [];
  for (let i = 0; i < samples.length; i++) grades.push(gradeAt(i));
  for (let i = 0; i + 1 < samples.length; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    if (a.run !== b.run) continue;
    const d = b.distance - a.distance;
    const grade = (grades[i] + grades[i + 1]) / 2;
    if (grade >= FLAT_PERCENT) upM += d;
    else if (grade <= -FLAT_PERCENT) downM += d;
    else flatM += d;
    segments.push({ from: [a.u, a.v], to: [b.u, b.v], level: levelOf(grade), grade });
  }

  // Ascent and descent, ignoring wiggles under 2 m (noise), shared out over the sections.
  const sectionStep = distanceStep(length, 6);
  const gains: number[] = Array.from({ length: Math.ceil(length / sectionStep) }, () => 0);
  let ascent = 0;
  let descent = 0;
  let reference = samples[0].elevation;
  let currentRun = samples[0].run;
  for (const s of samples) {
    if (s.run !== currentRun) {
      // A new day starts where it starts: the move between days is not walked.
      currentRun = s.run;
      reference = s.elevation;
      continue;
    }
    if (s.elevation - reference > 2) {
      const gain = s.elevation - reference;
      ascent += gain;
      const section = Math.min(
        gains.length - 1,
        Math.floor((s.distance - samples[0].distance) / sectionStep),
      );
      gains[section] += gain;
      reference = s.elevation;
    } else if (reference - s.elevation > 2) {
      descent += reference - s.elevation;
      reference = s.elevation;
    }
  }
  const sections: TrailSection[] = gains.map((gain, k) => ({
    from: k * sectionStep,
    to: Math.min(length, (k + 1) * sectionStep),
    gain,
  }));

  const elevations = samples.map((s) => s.elevation);
  const min = Math.min(...elevations);
  const max = Math.max(...elevations);
  const first = samples[0];
  const last = samples[samples.length - 1];
  const distanceOf = (s: Sample) => s.distance - first.distance;
  const at = (kind: TrailPointKind, s: Sample, detail?: number): TrailPoint => ({
    kind,
    distance: distanceOf(s),
    elevation: s.elevation,
    u: s.u,
    v: s.v,
    detail,
  });

  const middle: TrailPoint[] = [];
  const nearAny = (s: Sample, others: TrailPoint[], metres: number) =>
    others.some((p) => Math.abs(p.distance - distanceOf(s)) < metres);
  const edge = (s: Sample) => distanceOf(s) < 150 || length - distanceOf(s) < 150;

  // The highest point, when it is a real top and not just the start or finish.
  const top = samples.reduce((best, s) => (s.elevation > best.elevation ? s : best), samples[0]);
  if (top.elevation >= min + 30 && !edge(top)) middle.push(at("summit", top));

  // Exposed ridges: a stretch well above the ground around it.
  const ridgeRadius = Math.max(250, cellM * 8);
  const above = samples.map((s) =>
    heightAboveSurroundings(grid, s.u, s.v, ridgeRadius, bounds.sizeMeters),
  );
  const ridges: { sample: Sample; value: number; metres: number }[] = [];
  forEachRun(
    samples,
    (i) => above[i] >= 25,
    (from, to) => {
      const metres = samples[to].distance - samples[from].distance;
      if (metres < 100) return;
      const best = peakOf(from, to, (i) => above[i]);
      ridges.push({ sample: samples[best], value: above[best], metres });
    },
  );
  ridges
    .sort((a, b) => b.value - a.value)
    .slice(0, 2)
    .forEach((r) => {
      if (!edge(r.sample) && !nearAny(r.sample, middle, 250))
        middle.push(at("ridge", r.sample, r.value));
    });

  // Steep ground: stretches of 25% or more, the worst few.
  const steeps: { sample: Sample; grade: number }[] = [];
  forEachRun(
    samples,
    (i) => Math.abs(grades[i]) >= TRAIL_LEVELS[2],
    (from, to) => {
      if (samples[to].distance - samples[from].distance < 100) return;
      const best = peakOf(from, to, (i) => Math.abs(grades[i]));
      steeps.push({ sample: samples[best], grade: grades[best] });
    },
  );
  steeps
    .sort((a, b) => Math.abs(b.grade) - Math.abs(a.grade))
    .slice(0, 2)
    .forEach((s) => {
      if (!edge(s.sample) && !nearAny(s.sample, middle, 250))
        middle.push(at("steep", s.sample, s.grade));
    });

  // Streams: where the line meets ground that drains a good area (so water is likely in the wet season).
  const { accumulation, down } = drainageTree(grid);
  const lastCell = grid.size - 1;
  const cellArea = cellM * cellM;
  const minCells = Math.max(40, Math.round(150_000 / cellArea));
  // How many of a cell's neighbours drain into it: a channel has its banks feeding it; sheet flow
  // down a smooth hillside has only the one cell straight above.
  const inflows = (cell: number): number => {
    const ci = cell % grid.size;
    const cj = (cell - ci) / grid.size;
    let count = 0;
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const i = ci + di;
        const j = cj + dj;
        if ((di || dj) && i >= 0 && j >= 0 && i <= lastCell && j <= lastCell) {
          if (down[j * grid.size + i] === cell) count++;
        }
      }
    }
    return count;
  };
  const streamAt = (s: Sample): number => {
    const ci = Math.round(s.u * lastCell);
    const cj = Math.round(s.v * lastCell);
    let bestCell = -1;
    let best = 0;
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const i = ci + di;
        const j = cj + dj;
        if (i < 0 || j < 0 || i > lastCell || j > lastCell) continue;
        const cell = j * grid.size + i;
        if (accumulation[cell] > best) {
          best = accumulation[cell];
          bestCell = cell;
        }
      }
    }
    return s.elevation > 1 && bestCell >= 0 && inflows(bestCell) >= 2 ? best : 0;
  };
  const streams = samples.map(streamAt);
  const found: { point: TrailPoint; cells: number }[] = [];
  forEachRun(
    samples,
    (i) => streams[i] >= minCells,
    (from, to) => {
      const best = peakOf(from, to, (i) => streams[i]);
      const s = samples[best];
      if (distanceOf(s) < 100 || length - distanceOf(s) < 100) return;
      found.push({ point: at("water", s, (streams[best] * cellArea) / 1e6), cells: streams[best] });
    },
  );
  // Streams within 500 m of each other are one stream: keep the bigger. Then the three biggest.
  const streamsMet: typeof found = [];
  for (const f of found) {
    const previous = streamsMet[streamsMet.length - 1];
    if (previous && f.point.distance - previous.point.distance < 500) {
      if (f.cells > previous.cells) streamsMet[streamsMet.length - 1] = f;
    } else {
      streamsMet.push(f);
    }
  }
  const streamCount = streamsMet.length;
  [...streamsMet]
    .sort((a, b) => b.cells - a.cells)
    .slice(0, 3)
    .forEach((f) => middle.push(f.point));

  const points = [
    at("start", first),
    ...middle.sort((a, b) => a.distance - b.distance),
    at("finish", last),
  ];
  return {
    length,
    ascent,
    descent,
    min,
    max,
    upM,
    downM,
    flatM,
    minutes: naismithMinutes(length, ascent),
    sectionStep,
    sections,
    streamCount,
    points,
    segments,
  };
}

/** The index in `from..to` with the greatest value; among equals, the one nearest the middle. */
function peakOf(from: number, to: number, value: (i: number) => number): number {
  const middle = (from + to) / 2;
  let best = from;
  for (let i = from; i <= to; i++) {
    const v = value(i);
    const b = value(best);
    if (v > b + 0.05 || (v > b - 0.05 && Math.abs(i - middle) < Math.abs(best - middle))) best = i;
  }
  return best;
}

/** Calls `found(from, to)` for each stretch of consecutive samples (in one run) where `test` holds. */
function forEachRun(
  samples: Sample[],
  test: (i: number) => boolean,
  found: (from: number, to: number) => void,
) {
  let from = -1;
  for (let i = 0; i <= samples.length; i++) {
    const ok = i < samples.length && test(i) && (from < 0 || samples[i].run === samples[from].run);
    if (ok) {
      if (from < 0) from = i;
    } else if (from >= 0) {
      found(from, i - 1);
      from = i < samples.length && test(i) ? i : -1;
    }
  }
}
