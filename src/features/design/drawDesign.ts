/** Draws a design. The page, the templates and the saved picture all use it, so they look alike. */
import { CREDIT, outside, sign, sum, write, type Box, type Context } from "@/features/area/pen";
import { DRAWINGS } from "./drawings";
import { family } from "./fonts";
import {
  SIZES,
  WIDE,
  type Design,
  type Item,
  type ListItem,
  type MapItem,
  type Near,
  type TextItem,
} from "./model";
import { outlinePath } from "./outlines";

export interface Supplies {
  /** Ready pictures, by data URL. */
  photos: Map<string, HTMLImageElement>;
  /** The ground of the map, once it has come. */
  ground: HTMLCanvasElement | null;
  /** The pictures of QR codes, by what they open. */
  codes: Map<string, string>;
  near: Near[];
  /** What to write where a photo is still to come; nothing in a saved picture. */
  photoHint: string;
}

/** How much of the map's half the radius takes. */
const REACH = 0.9;

const mercator = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

/** Units of the picture for one turn of the world, at which the radius fits the map. */
export function worldWidth(
  design: Pick<Design, "lat" | "radius">,
  { w, h }: { w: number; h: number },
) {
  const metres = 40_075_017 * Math.cos((design.lat * Math.PI) / 180);
  return ((Math.min(w, h) / 2) * REACH * metres) / (design.radius * 1000);
}

/** Where a spot is on the map, from its middle. */
export function onMap(design: Design, item: { w: number; h: number }, lat: number, lon: number) {
  const world = worldWidth(design, item);
  return [
    ((lon - design.lon) / 360) * world,
    ((mercator(design.lat) - mercator(lat)) / (2 * Math.PI)) * world,
  ] as [number, number];
}

const lettering = (item: TextItem) =>
  `${item.italic ? "italic " : ""}${item.bold ? 700 : 400} ${item.px}px ${family(item.font)}`;

let words: Intl.Segmenter | undefined;
/** Khmer has no spaces between words, so the browser is asked where a line may end. */
function breaks(text: string): string[] {
  if (!/[\u1780-\u17ff]/.test(text)) return text.match(/\S+\s*|\s+/g) ?? [];
  if (typeof Intl.Segmenter !== "function") return text.match(/\S+\s*|\s+/g) ?? [];
  words ??= new Intl.Segmenter("km", { granularity: "word" });
  return [...words.segment(text)].map(({ segment }) => segment);
}

function linesOf(ctx: Context, item: TextItem): string[] {
  ctx.font = lettering(item);
  ctx.letterSpacing = `${item.spacing}px`;
  const lines = item.text.split("\n").flatMap((line) => {
    const made: string[] = [];
    let now = "";
    for (const piece of breaks(line)) {
      if (now && ctx.measureText((now + piece).trimEnd()).width > item.w) {
        made.push(now.trimEnd());
        now = piece.trimStart();
      } else now += piece;
    }
    return [...made, now.trimEnd()];
  });
  ctx.letterSpacing = "0px";
  return lines;
}

const ROW = 1.6;
let ruler: Context | null = null;
/** How tall an item is: text and lists are as tall as what they say. */
export function heightOf(item: Item, near: number): number {
  if (item.type === "list") return Math.max(1, near) * item.px * ROW;
  if (item.type !== "text") return item.h;
  ruler ??= document.createElement("canvas").getContext("2d")!;
  return linesOf(ruler, item).length * item.px * item.line;
}

function drawText(ctx: Context, item: TextItem) {
  const lines = linesOf(ctx, item);
  const tall = item.px * item.line;
  ctx.letterSpacing = `${item.spacing}px`;
  ctx.textAlign = item.align;
  ctx.textBaseline = "middle";
  const x = { left: -item.w / 2, center: 0, right: item.w / 2 }[item.align];
  lines.forEach((line, k) => {
    const y = (k + 0.5 - lines.length / 2) * tall;
    if (item.edge) {
      ctx.lineJoin = "round";
      ctx.lineWidth = item.px * 0.16;
      ctx.strokeStyle = item.edge;
      ctx.strokeText(line, x, y);
    }
    ctx.fillStyle = item.color;
    ctx.fillText(line, x, y);
  });
  ctx.letterSpacing = "0px";
}

function shorten(ctx: Context, text: string, most: number) {
  if (ctx.measureText(text).width <= most) return text;
  let end = text.length;
  while (end > 1 && ctx.measureText(`${text.slice(0, end)}…`).width > most) end--;
  return `${text.slice(0, end).trimEnd()}…`;
}

function numberDot(ctx: Context, n: number, x: number, y: number, r: number, accent: string) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${r * 1.15}px ${family("Inter")}`;
  ctx.fillText(String(n), x, y + r * 0.06);
}

function drawList(ctx: Context, item: ListItem, near: Near[]) {
  const row = item.px * ROW;
  near.forEach((place, k) => {
    const y = (k + 0.5 - near.length / 2) * row;
    const left = -item.w / 2;
    const r = item.px * 0.62;
    if (item.numbered) numberDot(ctx, k + 1, left + r, y, r, item.accent);
    else sign(ctx, place.kind, left + r, y, r * 2, item.accent);
    ctx.textBaseline = "middle";
    let room = item.w - r * 2 - item.px * 0.5;
    if (item.far) {
      ctx.font = `700 ${item.px * 0.85}px ${family(item.font)}`;
      ctx.textAlign = "right";
      ctx.fillStyle = item.accent;
      ctx.fillText(place.far, item.w / 2, y);
      room -= ctx.measureText(place.far).width + item.px * 0.5;
    }
    ctx.font = `400 ${item.px}px ${family(item.font)}`;
    ctx.textAlign = "left";
    ctx.fillStyle = item.color;
    ctx.fillText(shorten(ctx, place.name, room), left + r * 2 + item.px * 0.5, y);
  });
}

/** A made-up town, until the real one has come. */
function sketch(ctx: Context, { w, h, colors }: MapItem) {
  ctx.fillStyle = colors.land;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.save();
  ctx.scale(w / 200, h / 200);
  ctx.fillStyle = colors.green;
  ctx.fillRect(-78, -66, 46, 34);
  ctx.fillStyle = colors.water;
  ctx.fill(new Path2D("M58-100C30-50 74-10 52 30C40 60 60 80 50 100H100V-100Z"));
  ctx.strokeStyle = colors.small;
  ctx.lineWidth = 2;
  ctx.stroke(new Path2D("M-100-30H46M-100 24H50M-100 70H48M-70-100V100M-20-100V100M20-100V100"));
  ctx.strokeStyle = colors.big;
  ctx.lineWidth = 5;
  ctx.stroke(new Path2D("M-100-4L54 8M-44-100L-34 100"));
  ctx.restore();
}

function drawMap(ctx: Context, design: Design, item: MapItem, supplies: Supplies) {
  const { w, h } = item;
  const { ground, near } = supplies;
  const frame = outlinePath(item.outline, w, h);
  if (item.shadow) {
    ctx.fillStyle = item.colors.land;
    ctx.fill(frame);
    ctx.shadowColor = "transparent";
  }
  ctx.save();
  ctx.clip(frame);
  if (ground) ctx.drawImage(ground, -w / 2, -h / 2, w, h);
  else sketch(ctx, item);
  const page = (box: Box): Box => ({ ...box, x: box.x + WIDE / 2, y: box.y + WIDE / 2 });
  const inside = (x: number, y: number) =>
    // The path is where it was made, whatever the canvas is turned or scaled to.
    probe(frame, x, y);

  if (item.ring) {
    ctx.setLineDash([14, 11]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = item.accent;
    ctx.beginPath();
    ctx.arc(0, 0, (Math.min(w, h) / 2) * REACH, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const { px } = item;
  const taken: Box[] = [{ x: -px * 1.3, y: -px * 3, w: px * 2.6, h: px * 3 }];
  const r = px * (item.marks === "numbers" ? 0.72 : 0.42);
  const spots = near.flatMap((place, k) => {
    const [x, y] = onMap(design, item, place.lat, place.lon);
    const whole = [-r, r].every((by) => inside(x + by, y) && inside(x, y + by));
    return whole ? [{ place, x, y, n: k + 1 }] : [];
  });
  if (item.marks !== "none") {
    taken.push(...spots.map(({ x, y }) => ({ x: x - r, y: y - r, w: r * 2, h: r * 2 })));
  }
  // ── The place itself ──
  ctx.save();
  ctx.scale(px / 22, px / 22);
  ctx.fillStyle = item.accent;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 4;
  const pin = new Path2D("M0 0C-6-16-26-26-26-44A26 26 0 1 1 26-44C26-26 6-16 0 0Z");
  ctx.stroke(pin);
  ctx.fill(pin);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(0, -44, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (item.marks === "numbers") {
    for (const { n, x, y } of spots) {
      ctx.beginPath();
      ctx.arc(x, y, r + 2.5, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      numberDot(ctx, n, x, y, r, item.accent);
    }
  }
  if (item.marks === "names") {
    ctx.font = `600 ${px}px ${family("Inter")}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (const { place, x, y } of spots) {
      const wide = ctx.measureText(place.name).width;
      const tall = px * 1.25;
      const sides: Box[] = [
        { x: x + r + 6, y: y - tall / 2, w: wide, h: tall },
        { x: x - r - 6 - wide, y: y - tall / 2, w: wide, h: tall },
        { x: x - wide / 2, y: y + r + 3, w: wide, h: tall },
        { x: x - wide / 2, y: y - r - 3 - tall, w: wide, h: tall },
      ];
      // A place whose name would be cut, or lie on another, is left out.
      const free = sides.find(
        (box) =>
          sum(box, taken) < 1 &&
          outside(page(box)) < 1 &&
          // All along it, as a shape may cut in between its ends.
          [0, 0.2, 0.4, 0.6, 0.8, 1].every((share) =>
            [box.y, box.y + box.h].every((top) => inside(box.x + box.w * share, top)),
          ),
      );
      if (!free) continue;
      taken.push(free);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = item.accent;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      write(ctx, place.name, free.x, free.y + tall / 2, item.ink, item.colors.land);
    }
  }

  ctx.restore();
  if (item.edge) {
    ctx.lineWidth = item.edgeWidth;
    ctx.strokeStyle = item.edge;
    ctx.stroke(frame);
  }
}

let prober: Context | null = null;
function probe(path: Path2D, x: number, y: number): boolean {
  prober ??= document.createElement("canvas").getContext("2d")!;
  return prober.isPointInPath(path, x, y);
}

function drawItem(ctx: Context, design: Design, item: Item, supplies: Supplies) {
  const { w, h } = item;
  switch (item.type) {
    case "text":
      return drawText(ctx, item);
    case "list":
      return drawList(ctx, item, supplies.near);
    case "map":
      return drawMap(ctx, design, item, supplies);
    case "icon": {
      ctx.scale(w / 24, w / 24);
      ctx.translate(-12, -12);
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = item.color;
      ctx.stroke(new Path2D(DRAWINGS[item.icon]));
      return;
    }
    case "code": {
      const url = supplies.codes.get(item.link);
      const picture = url ? supplies.photos.get(url) : undefined;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.roundRect(-w / 2, -w / 2, w, w, w * 0.06);
      ctx.fill();
      ctx.shadowColor = "transparent";
      if (!picture) return;
      // Sharp squares are easier to read for a phone.
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(picture, -w * 0.48, -w * 0.48, w * 0.96, w * 0.96);
      ctx.imageSmoothingEnabled = true;
      return;
    }
    case "shape": {
      const path = outlinePath(item.outline, w, h);
      if (item.fill) {
        let paint: string | CanvasGradient = item.fill;
        if (item.fill2) {
          paint = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
          paint.addColorStop(0, item.fill);
          paint.addColorStop(1, item.fill2);
        }
        ctx.fillStyle = paint;
        ctx.fill(path);
        ctx.shadowColor = "transparent";
      }
      if (item.edge) {
        ctx.lineWidth = item.edgeWidth;
        ctx.strokeStyle = item.edge;
        ctx.stroke(path);
      }
      return;
    }
    case "image": {
      const photo = supplies.photos.get(item.photo);
      const path = outlinePath(item.outline, w, h);
      if (!photo) {
        if (!supplies.photoHint) return;
        ctx.fillStyle = "#d9d4c8";
        ctx.fill(path);
        ctx.shadowColor = "transparent";
        ctx.fillStyle = "#4d4a43";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `600 ${Math.min(40, w * 0.085)}px ${family("Inter")}`;
        ctx.fillText(supplies.photoHint, 0, 0, w * 0.9);
        return;
      }
      const fits = item.whole ? Math.min : Math.max;
      const scale = fits(w / photo.width, h / photo.height);
      const [pw, ph] = [photo.width * scale, photo.height * scale];
      if (item.shadow && !item.whole) {
        ctx.fillStyle = "#ffffff";
        ctx.fill(path);
        ctx.shadowColor = "transparent";
      }
      ctx.save();
      if (!item.whole) ctx.clip(path);
      ctx.drawImage(photo, -pw / 2, -ph / 2, pw, ph);
      ctx.restore();
      if (item.edge) {
        ctx.shadowColor = "transparent";
        ctx.lineWidth = item.edgeWidth;
        ctx.strokeStyle = item.edge;
        ctx.stroke(path);
      }
    }
  }
}

function drawPattern(ctx: Context, { pattern, patternColor }: Design, h: number) {
  ctx.save();
  ctx.fillStyle = patternColor;
  ctx.strokeStyle = patternColor;
  if (pattern === "krama") {
    ctx.globalAlpha = 0.5;
    for (let x = 0; x < WIDE; x += 60) ctx.fillRect(x, 0, 30, h);
    for (let y = 0; y < h; y += 60) ctx.fillRect(0, y, WIDE, 30);
  } else if (pattern === "waves") {
    ctx.lineWidth = 3;
    for (let y = 20; y < h + 40; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x < WIDE; x += 80) {
        ctx.quadraticCurveTo(x + 20, y - 22, x + 40, y);
        ctx.quadraticCurveTo(x + 60, y + 22, x + 80, y);
      }
      ctx.stroke();
    }
  } else if (pattern !== "none") {
    const step = pattern === "dots" ? 45 : 135;
    const mark = pattern === "dots" ? outlinePath("circle", 9, 9) : outlinePath("romdoul", 56, 56);
    for (let row = 0; row * step < h + step; row++) {
      for (let x = row % 2 ? step / 2 : 0; x < WIDE + step; x += step) {
        ctx.save();
        ctx.translate(x, row * step);
        ctx.fill(mark);
        ctx.restore();
      }
    }
  }
  ctx.restore();
}

/** On a page of 1080 units across. */
export function drawDesign(ctx: Context, design: Design, supplies: Supplies) {
  const { h } = SIZES[design.size];
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, WIDE, h);
  ctx.clip();
  let paper: string | CanvasGradient = design.color;
  if (design.color2) {
    paper = ctx.createLinearGradient(0, 0, 0, h);
    paper.addColorStop(0, design.color);
    paper.addColorStop(1, design.color2);
  }
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, WIDE, h);
  drawPattern(ctx, design, h);
  // Shadows are measured in pixels, whatever the scale.
  const pixel = ctx.getTransform().a;
  for (const item of design.items) {
    if (item.hidden) continue;
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate((item.turn * Math.PI) / 180);
    ctx.globalAlpha = item.opacity;
    if (item.shadow) {
      ctx.shadowColor = "rgba(0,0,0,0.4)";
      ctx.shadowBlur = 24 * pixel;
      ctx.shadowOffsetY = 8 * pixel;
    }
    drawItem(ctx, design, item, supplies);
    ctx.restore();
  }
  // The map's makers are named on every picture.
  ctx.font = `400 14px ${family("Inter")}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const wide = ctx.measureText(CREDIT).width + 20;
  ctx.fillStyle = "rgba(20,20,24,0.55)";
  ctx.beginPath();
  ctx.roundRect((WIDE - wide) / 2, h - 25, wide, 21, 10);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.fillText(CREDIT, WIDE / 2, h - 14);
  ctx.restore();
}
