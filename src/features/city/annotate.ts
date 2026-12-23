/** Numbered labels with leader lines, street names and peaks, drawn over the scene. */
import type { CityScene, Picture } from "./CityScene";
import type { Note } from "./describe";
import { COLORS } from "./paint";
import { ringsOf } from "./shape";
import type { CityData } from "./types";
import { wrap } from "./wrap";

const FACE = '"Inter", "Kantumruy Pro", "Noto Sans Khmer", system-ui, sans-serif';
const NUMBERS = '"JetBrains Mono", "Kantumruy Pro", ui-monospace, monospace';

export interface Callout {
  slot: 0 | 1;
  layer: Note["id"];
  at: [number, number];
  text: string;
}

export interface Annotation {
  /** Notes of each city; the last one's stand beside the drawing. */
  notes: Note[][];
  names: string[];
  callouts: Callout[];
}

type LabelStyle = "wide" | "narrow";
/** Room the labels need at the right, in CSS pixels. */
export const LABEL_ROOM: Record<LabelStyle, number> = { wide: 232, narrow: 104 };

/** The best known streets and the tallest building. */
export function calloutsFor(
  slot: 0 | 1,
  data: CityData,
  shown: readonly string[],
  most = 5,
): Callout[] {
  const out: Callout[] = [];
  if (shown.includes("streets")) {
    const lengths = new Map<string, number>();
    const rank = { main: 3, middle: 1.6, small: 1, foot: 0 };
    for (const { name, length, kind, inside } of data.streets)
      if (name && inside) lengths.set(name, (lengths.get(name) ?? 0) + length * rank[kind]);
    const best = [...lengths].sort((a, b) => b[1] - a[1]).slice(0, most * 3);
    for (const [name] of best) {
      if (out.length >= most) break;
      const pieces = data.streets.filter((s) => s.name === name && s.inside);
      const { line } = pieces.reduce((a, b) => (b.length > a.length ? b : a));
      const middle = 2 * Math.floor(line.length / 4);
      const at: [number, number] = [line[middle], line[middle + 1]];
      // Names close together would cover each other.
      if (out.some((other) => Math.hypot(other.at[0] - at[0], other.at[1] - at[1]) < 0.17))
        continue;
      out.push({ slot, layer: "streets", at, text: name });
    }
  }
  if (shown.includes("buildings") && data.buildings.length) {
    const top = data.buildings.reduce((a, b) => (b.height > a.height ? b : a));
    out.push({
      slot,
      layer: "buildings",
      at: [top.u, top.v],
      text: `▲ ${top.height < 10 ? top.height.toFixed(1) : Math.round(top.height)} m`,
    });
  }
  return out;
}

/** The point of an outline farthest to the right on screen. */
function rim(scene: CityScene, slot: 0 | 1, note: Note, data: CityData, picture: Picture) {
  let best: [number, number] | null = null;
  for (const ring of ringsOf(data.shape)) {
    for (let k = 0; k < ring.length; k += 2) {
      const at = scene.project(slot, note.id, [ring[k], ring[k + 1]], picture);
      if (at && (!best || at[0] > best[0])) best = at;
    }
  }
  return best;
}

export function drawAnnotation(
  ctx: CanvasRenderingContext2D,
  scene: CityScene,
  picture: Picture,
  cities: CityData[],
  { notes, names, callouts }: Annotation,
  style: LabelStyle,
  scale: number,
  /** Above and below this no label is set. */
  area: { top: number; bottom: number },
) {
  const wide = style === "wide";
  const slot = (cities.length - 1) as 0 | 1;
  const own = notes[slot] ?? [];
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";

  const halo = (text: string, x: number, y: number, color: string) => {
    ctx.strokeStyle = "rgb(255 255 255 / 90%)";
    ctx.lineWidth = 3.5 * scale;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  };

  ctx.font = `600 ${(wide ? 11.5 : 10) * scale}px ${FACE}`;
  ctx.textAlign = "center";
  const taken: [number, number, number][] = [];
  for (const { slot: city, layer, at, text } of callouts) {
    const spot = scene.project(city, layer, at, picture);
    if (!spot) continue;
    const half = ctx.measureText(text).width / 2;
    if (
      taken.some(
        ([x, y, w]) => Math.abs(x - spot[0]) < w + half && Math.abs(y - spot[1]) < 14 * scale,
      )
    )
      continue;
    // Near an edge the name moves inwards; its dot stays on the place.
    const middle = Math.min(picture.width - half - 4 * scale, Math.max(half + 4 * scale, spot[0]));
    taken.push([middle, spot[1], half]);
    ctx.fillStyle = COLORS.accent;
    ctx.beginPath();
    ctx.arc(spot[0], spot[1], 2 * scale, 0, Math.PI * 2);
    ctx.fill();
    halo(text, middle, spot[1] - 6 * scale, COLORS.accent);
  }

  if (cities.length > 1 && own.length) {
    // Two stacks need their names.
    ctx.font = `700 ${(wide ? 15 : 12) * scale}px ${FACE}`;
    cities.forEach((_, k) => {
      const top = scene.project(k as 0 | 1, own[own.length - 1].id, [0.5, 0], picture);
      if (top)
        halo(names[k], top[0], Math.max(area.top + 14 * scale, top[1] - 26 * scale), COLORS.ink);
    });
  }

  ctx.textAlign = "left";
  const left = picture.width - (LABEL_ROOM[style] - (wide ? 16 : 10)) * scale;
  const size = wide ? 14 : 12;
  const small = wide ? 12 : 11;
  const step = wide ? 15 : 14;
  const titleStep = wide ? 17 : 15;
  const numberFont = `700 ${size * scale}px ${NUMBERS}`;
  const titleFont = `700 ${size * scale}px ${FACE}`;
  const lineFont = `500 ${small * scale}px ${FACE}`;
  ctx.font = numberFont;
  const shift = ctx.measureText("00").width + 6 * scale;
  const room = picture.width - left - 4 * scale;
  const broken = (text: string, font: string, width: number, most: number) => {
    ctx.font = font;
    return wrap(text, (part) => ctx.measureText(part).width <= width, most);
  };
  /** A note's words in lines of the room there is, and how high they stand. */
  const setOut = (note: Note, most: number) => {
    const title = broken(note.title, titleFont, room - shift, most);
    const lines = (wide ? note.lines : note.lines.slice(0, 1)).flatMap((text) =>
      broken(text, lineFont, room, most),
    );
    const bars = note.bars && wide ? 26 : 0;
    const high = title.length * titleStep + lines.length * step + bars + 3;
    return { title, lines, high: high * scale };
  };
  // From the top layer down, each as near its disc as the ones above allow.
  const rows = own
    .map((note) => ({ note, dot: rim(scene, slot, note, cities[slot], picture) }))
    .filter((row) => row.dot !== null)
    .reverse();
  const gap = (wide ? 10 : 5) * scale;
  // Many layers in a low picture: one line each, so that none stands on another.
  let words = rows.map(({ note }) => setOut(note, 2));
  if (words.reduce((sum, { high }) => sum + high + gap, -gap) > area.bottom - area.top)
    words = rows.map(({ note }) => setOut(note, 1));
  let next = area.top;
  const tops = rows.map(({ dot }, k) => {
    const top = Math.max(next, dot![1] - 9 * scale);
    next = top + words[k].high + gap;
    return top;
  });
  // Pushed off the bottom: move everything up as far as needed.
  let floor = area.bottom;
  for (let k = rows.length - 1; k >= 0; k--) {
    tops[k] = Math.min(tops[k], floor - words[k].high);
    floor = tops[k] - gap;
  }
  rows.forEach(({ note, dot }, k) => {
    const y = tops[k] + 9 * scale;
    ctx.strokeStyle = COLORS.accent;
    ctx.lineWidth = scale;
    ctx.beginPath();
    ctx.moveTo(dot![0], dot![1]);
    ctx.lineTo(left - 14 * scale, y);
    ctx.lineTo(left - 6 * scale, y);
    ctx.stroke();
    ctx.fillStyle = COLORS.accent;
    ctx.beginPath();
    ctx.arc(dot![0], dot![1], 3 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = numberFont;
    halo(String(rows.length - k).padStart(2, "0"), left, y + 5 * scale, COLORS.accent);
    const { title, lines } = words[k];
    ctx.font = titleFont;
    title.forEach((text, n) =>
      halo(text, left + shift, y + (5 + n * titleStep) * scale, COLORS.ink),
    );
    ctx.font = lineFont;
    const under = 5 + (title.length - 1) * titleStep + step + (wide ? 1 : 0);
    lines.forEach((text, n) => halo(text, left, y + (under + n * step) * scale, "#55534d"));
    if (note.bars && wide) {
      const bottom = y + (under + (lines.length - 1) * step + 32) * scale;
      note.bars.forEach((bar, n) => {
        ctx.fillStyle = note.color;
        const high = Math.max(1, bar * 20) * scale;
        ctx.fillRect(left + n * 13 * scale, bottom - high, 11 * scale, high);
      });
    }
  });
  ctx.restore();
}
