/**
 * Everything on the area map but the ground: rings, streets' names, places, the
 * project and the words. The page and the saved picture both use it, so they
 * always look alike. Drawn on a square of 1080 units.
 */
import { ICONS } from "./icons";
import type { Edit, Look } from "./areaLink";
import type { Kind } from "./mainPlaces";

export const SIDE = 1080;

export interface ShownPlace {
  id: string;
  name: string;
  kind: Kind;
  lat: number;
  lon: number;
  edit?: Edit;
}

/** A street, bridge or river with its name, from the map's own data. */
export interface NamedLine {
  name: string;
  kind: "road" | "water";
  /** Where it can be written, the best first; the angle is in radians, never upside down. */
  spots: { lat: number; lon: number; angle: number }[];
}

export interface Picture {
  center: { lat: number; lon: number };
  name: string;
  me?: Edit;
  rings: number[];
  ringText: (km: number) => string;
  places: ShownPlace[];
  lines: NamedLine[];
  title: string;
  script: string;
  banner: string;
  look: Look;
  /** Ready pictures, by data URL. */
  photos: Map<string, HTMLImageElement>;
}

const TITLE_BOX = { x: 50, y: 30, w: 700, h: 125 };
const SCRIPT_BOX = { x: 560, y: 110, w: 480, h: 190 };
const BANNER_BOX = { x: 90, y: 942, w: SIDE - 180, h: 92 };
const KHMER = /[\u1780-\u17ff]/;

type Words = Pick<Picture, "title" | "script" | "banner">;
/** Where the circle goes: the banner takes its strip at the bottom. */
export const frame = ({ banner }: Pick<Words, "banner">) =>
  banner ? { y: 478, r: 442 } : { y: SIDE / 2, r: 510 };

/** Whether a sign here would be under the words or the project. */
export function isCovered(words: Words, x: number, y: number): boolean {
  const { y: cy } = frame(words);
  const boxes = [
    { x: SIDE / 2 - 40, y: cy - 90, w: 80, h: 90 },
    { x: SIDE / 2 - 130, y: cy, w: 260, h: 80 },
    ...(words.title ? [TITLE_BOX] : []),
    ...(words.script ? [SCRIPT_BOX] : []),
    ...(words.banner ? [BANNER_BOX] : []),
  ];
  return boxes.some(
    (b) => x > b.x - 22 && x < b.x + b.w + 22 && y > b.y - 22 && y < b.y + b.h + 22,
  );
}

/** Longitude and latitude to units of the picture. */
export type Project = (lon: number, lat: number) => [x: number, y: number];

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Grip = Box & { id: string };

const INKS = {
  night: {
    text: "#ffffff",
    shade: "rgba(24,26,42,0.9)",
    pill: "#2b2b30",
    pillText: "#f3f1ec",
    icon: "#f0943a",
    ring: "#f0a040",
    water: "#e4f6fb",
    title: "#ffffff",
    script: "#ffe3ae",
    clear: "rgba(16,20,44,0)",
    top: "rgba(16,20,44,0.88)",
    bottom: "rgba(134,108,32,0.62)",
  },
  day: {
    text: "#26303f",
    shade: "rgba(255,255,255,0.92)",
    pill: "#26303f",
    pillText: "#ffffff",
    icon: "#c2571a",
    ring: "#c2571a",
    water: "#155e78",
    title: "#1d2a44",
    script: "#a5721b",
    clear: "rgba(255,250,235,0)",
    top: "rgba(255,253,247,0.92)",
    bottom: "rgba(236,214,150,0.6)",
  },
} as const;

const SANS = '"Inter", "Kantumruy Pro", "Noto Sans Khmer", system-ui, sans-serif';
const NAME = `600 23px ${SANS}`;
const PILL = `700 23px ${SANS}`;
const RING = `700 22px ${SANS}`;
const RIVER = `italic 600 30px ${SANS}`;
export const TITLE_FONT = "Cinzel";
export const SCRIPT_FONT = "Great Vibes";
const TITLE = `"${TITLE_FONT}", "Moul", "Kantumruy Pro", Georgia, serif`;
const SCRIPT = `"${SCRIPT_FONT}", "Moul", "Kantumruy Pro", cursive`;

const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const outside = (box: Box) => box.w * box.h - overlap(box, { x: 0, y: 0, w: SIDE, h: SIDE });
const sum = (box: Box, taken: Box[]) => taken.reduce((all, other) => all + overlap(box, other), 0);

type Context = CanvasRenderingContext2D;

/** At most two lines, broken at the space nearest the middle. */
function inLines(ctx: Context, text: string, max: number): string[] {
  if (ctx.measureText(text).width <= max) return [text];
  const spaces = [...text].flatMap((letter, k) => (letter === " " ? [k] : []));
  if (!spaces.length) return [text];
  const half = text.length / 2;
  const at = spaces.reduce((a, b) => (Math.abs(b - half) < Math.abs(a - half) ? b : a));
  return [text.slice(0, at), text.slice(at + 1)];
}

/** Text with a soft edge, readable on streets and water alike. */
function write(ctx: Context, text: string, x: number, y: number, ink: string, edge: string) {
  ctx.lineJoin = "round";
  ctx.lineWidth = 6;
  ctx.strokeStyle = edge;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = ink;
  ctx.fillText(text, x, y);
}

/** Fills a round frame with a picture, cutting what sticks out. */
function roundPhoto(ctx: Context, image: HTMLImageElement, x: number, y: number, r: number) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 14;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.clip();
  const scale = (r * 2) / Math.min(image.width, image.height);
  const [w, h] = [image.width * scale, image.height * scale];
  ctx.drawImage(image, x - w / 2, y - h / 2, w, h);
  ctx.restore();
}

function gold(ctx: Context, box: Box) {
  const shine = ctx.createLinearGradient(box.x, box.y, box.x + box.w, box.y + box.h);
  shine.addColorStop(0, "#f7e7a8");
  shine.addColorStop(0.5, "#fff6d2");
  shine.addColorStop(1, "#dcbb5e");
  return shine;
}

/** Draws it all and gives back what can be taken hold of. */
export function drawArea(ctx: Context, picture: Picture, project: Project): Grip[] {
  const ink = INKS[picture.look];
  const grips: Grip[] = [];
  const taken: Box[] = [];
  const spotOf = (lon: number, lat: number, edit?: Edit): [number, number] => {
    const [x, y] = project(lon, lat);
    return [x + (edit?.dx ?? 0) * SIDE, y + (edit?.dy ?? 0) * SIDE];
  };

  // Colour over the ground, so that the words can be read.
  const sky = ctx.createLinearGradient(0, 0, 0, SIDE);
  sky.addColorStop(0, picture.title || picture.script ? ink.top : ink.clear);
  sky.addColorStop(0.34, ink.clear);
  sky.addColorStop(0.62, ink.clear);
  sky.addColorStop(1, ink.bottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, SIDE, SIDE);

  // ── Rings ──
  const [cx, cy] = project(picture.center.lon, picture.center.lat);
  const degrees = 1 / (111.32 * Math.cos((picture.center.lat * Math.PI) / 180));
  ctx.textBaseline = "middle";
  const rings = picture.rings.map((km) => {
    const r = Math.abs(project(picture.center.lon + km * degrees, picture.center.lat)[0] - cx);
    ctx.setLineDash([12, 10]);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = ink.ring;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    return { text: picture.ringText(km), r };
  });

  // ── Words: measured now, so that places keep clear of them; drawn last ──
  const size = (text: string, font: (px: number) => string, px: number, max: number) => {
    ctx.font = font(px);
    return Math.min(px, (px * max) / Math.max(1, ctx.measureText(text).width));
  };
  const titleFont = (px: number) => `400 ${px}px ${TITLE}`;
  const scriptFont = (px: number) => `400 ${px}px ${SCRIPT}`;
  const bannerFont = (px: number) => `600 ${px}px ${TITLE}`;
  const title = picture.title;
  const titlePx = size(title, titleFont, KHMER.test(title) ? 66 : 92, 700);
  const scriptPx = size(picture.script, scriptFont, KHMER.test(picture.script) ? 82 : 150, 480);
  if (title) taken.push(TITLE_BOX);
  if (picture.script) taken.push(SCRIPT_BOX);
  if (picture.banner) taken.push(BANNER_BOX);

  // ── The project ──
  const [mx, my] = spotOf(picture.center.lon, picture.center.lat, picture.me);
  const building = picture.me?.photo ? picture.photos.get(picture.me.photo) : undefined;
  ctx.font = `700 34px ${TITLE}`;
  const plateW = Math.min(420, ctx.measureText(picture.name).width + 64);
  const plate = { x: mx - plateW / 2, y: my + 10, w: plateW, h: 60 };
  let above = 74;
  let tallW = 60;
  if (building) {
    const scale = Math.min(270 / building.height, 260 / building.width);
    above = building.height * scale;
    tallW = building.width * scale;
  }
  const mine = {
    x: Math.min(plate.x, mx - tallW / 2),
    y: my - above,
    w: Math.max(plateW, tallW),
    h: above + 70,
  };
  taken.push(mine);

  // ── How far each ring is, low on the right unless something is there ──
  ctx.font = RING;
  const ringNames = rings.flatMap(({ text, r }) => {
    const w = ctx.measureText(text).width + 12;
    const spots = [50, 70, 30, 10, 110, 130, 150].map((degree) => {
      const angle = (degree * Math.PI) / 180;
      return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
    });
    const boxAt = ({ x, y }: { x: number; y: number }) => ({ x: x - w / 2, y: y - 14, w, h: 28 });
    const best = spots.find((spot) => sum(boxAt(spot), taken) < 1);
    if (!best) return [];
    taken.push(boxAt(best));
    return [{ text, ...best }];
  });

  // ── Places: round pictures or signs first, then each name on its clearest side ──
  const marks = picture.places.map((place) => {
    const [x, y] = spotOf(place.lon, place.lat, place.edit);
    const photo = place.edit?.photo ? picture.photos.get(place.edit.photo) : undefined;
    const r = photo ? 42 : 19;
    // A bridge is a pill with its name, like a street.
    const pill = place.kind === "bridge" && !photo;
    ctx.font = PILL;
    const w = pill ? ctx.measureText(place.name).width + 36 : r * 2;
    const h = pill ? 42 : r * 2;
    return { place, x, y, r, photo, pill, box: { x: x - w / 2, y: y - h / 2, w, h } };
  });
  taken.push(...marks.map(({ box }) => box));
  const names = marks
    .filter(({ pill }) => !pill)
    .map(({ place, x, y, r }) => {
      ctx.font = NAME;
      const wraps = [inLines(ctx, place.name, 210), inLines(ctx, place.name, 0)];
      const sides = wraps.flatMap((lines) => {
        const w = Math.max(...lines.map((line) => ctx.measureText(line).width));
        const h = lines.length * 27;
        // Under or over the sign, but never out of the picture.
        const across = Math.max(8, Math.min(SIDE - 8 - w, x - w / 2));
        return [
          { align: "center" as const, tx: across + w / 2, x: across, y: y + r + 5 },
          { align: "left" as const, tx: x + r + 9, x: x + r + 9, y: y - h / 2 },
          { align: "right" as const, tx: x - r - 9, x: x - r - 9 - w, y: y - h / 2 },
          { align: "center" as const, tx: across + w / 2, x: across, y: y - r - 5 - h },
          // Beside it, but higher or lower.
          ...[y + r * 0.4, y - r * 0.4 - h].flatMap((top) => [
            { align: "left" as const, tx: x + r + 5, x: x + r + 5, y: top },
            { align: "right" as const, tx: x - r - 5, x: x - r - 5 - w, y: top },
          ]),
        ].map(({ align, tx, ...at }) => ({ lines, align, tx, at: { ...at, w, h } }));
      });
      return { place, sides, best: sides[0]! };
    });
  // Each in turn takes its clearest side, given where the others now are.
  for (let round = 0; round < 4; round++) {
    for (const name of names) {
      const others = names.filter((other) => other !== name).map(({ best }) => best.at);
      const cost = (at: Box) => sum(at, taken) + sum(at, others) + 2 * outside(at);
      name.best = name.sides.reduce((a, b) => (cost(b.at) < cost(a.at) - 1 ? b : a));
    }
  }
  taken.push(...names.map(({ best }) => best.at));
  for (const { place, box } of marks) {
    const at = names.find((name) => name.place === place)?.best.at ?? box;
    const left = Math.min(box.x, at.x);
    const top = Math.min(box.y, at.y);
    grips.push({
      id: place.id,
      x: left,
      y: top,
      w: Math.max(box.x + box.w, at.x + at.w) - left,
      h: Math.max(box.y + box.h, at.y + at.h) - top,
    });
  }

  // ── Streets and rivers, only where there is room ──
  const pill = (text: string, box: Box) => {
    ctx.fillStyle = ink.pill;
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.w, box.h, box.h / 2);
    ctx.fill();
    ctx.fillStyle = ink.pillText;
    ctx.font = PILL;
    ctx.textAlign = "center";
    ctx.fillText(text, box.x + box.w / 2, box.y + box.h / 2 + 1);
  };
  const said = new Set(picture.places.map(({ name }) => name));
  for (const line of picture.lines) {
    if (said.has(line.name)) continue;
    const water = line.kind === "water";
    ctx.font = water ? RIVER : PILL;
    const w = ctx.measureText(line.name).width + (water ? 0 : 36);
    const h = water ? 34 : 42;
    for (const spot of line.spots) {
      const [x, y] = project(spot.lon, spot.lat);
      const cos = water ? Math.abs(Math.cos(spot.angle)) : 1;
      const sin = water ? Math.abs(Math.sin(spot.angle)) : 0;
      const [bw, bh] = [w * cos + h * sin, w * sin + h * cos];
      const box = { x: x - bw / 2, y: y - bh / 2, w: bw, h: bh };
      if (outside(box) > 1 || sum(box, taken) > 1) continue;
      taken.push(box);
      if (water) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(spot.angle);
        ctx.textAlign = "center";
        ctx.fillStyle = ink.water;
        ctx.fillText(line.name, 0, 0);
        ctx.restore();
      } else pill(line.name, box);
      break;
    }
  }

  for (const { place, x, y, r, photo, pill: isPill, box } of marks) {
    if (isPill) {
      pill(place.name, box);
      continue;
    }
    if (photo) {
      roundPhoto(ctx, photo, x, y, r);
      continue;
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = ink.shade;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = ink.icon;
    ctx.stroke();
    ctx.save();
    ctx.translate(x - 11, y - 11);
    ctx.scale(22 / 24, 22 / 24);
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke(new Path2D(ICONS[place.kind]));
    ctx.restore();
  }
  ctx.font = RING;
  ctx.textAlign = "center";
  for (const { text, x, y } of ringNames) write(ctx, text, x, y, ink.text, ink.shade);
  ctx.font = NAME;
  for (const { best } of names) {
    ctx.textAlign = best.align;
    best.lines.forEach((line, row) =>
      write(ctx, line, best.tx, best.at.y + 14 + row * 27, ink.text, ink.shade),
    );
  }

  // ── The project, over everything but the words ──
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 20;
  if (building) ctx.drawImage(building, mx - tallW / 2, my - above, tallW, above);
  else {
    ctx.translate(mx, my);
    ctx.fillStyle = "#f3cf6b";
    ctx.beginPath();
    ctx.arc(0, -46, 28, Math.PI * 0.85, Math.PI * 0.15);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#1d2a44";
    ctx.beginPath();
    ctx.arc(0, -46, 11, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.4)";
  ctx.shadowBlur = 14;
  ctx.fillStyle = gold(ctx, plate);
  ctx.beginPath();
  ctx.roundRect(plate.x, plate.y, plate.w, plate.h, 10);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = "#1d2a44";
  ctx.textAlign = "center";
  ctx.font = `700 34px ${TITLE}`;
  ctx.fillText(picture.name, mx, plate.y + 32, plateW - 40);
  grips.push({ id: "me", ...mine });

  // ── The words ──
  ctx.save();
  ctx.textBaseline = "alphabetic";
  ctx.shadowColor = picture.look === "night" ? "rgba(0,0,0,0.6)" : "rgba(255,255,255,0.9)";
  ctx.shadowBlur = 12;
  ctx.textAlign = "left";
  ctx.font = titleFont(titlePx);
  ctx.fillStyle = ink.title;
  ctx.fillText(title, 56, 132);
  ctx.textAlign = "right";
  ctx.font = scriptFont(scriptPx);
  ctx.fillStyle = ink.script;
  ctx.fillText(picture.script, SIDE - 60, 250);
  ctx.restore();
  if (picture.banner) {
    const { x, y, w, h } = BANNER_BOX;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = 18;
    ctx.fillStyle = gold(ctx, BANNER_BOX);
    // Pointed at both ends, like a ribbon.
    ctx.beginPath();
    ctx.moveTo(x + 34, y);
    ctx.lineTo(x + w - 34, y);
    ctx.lineTo(x + w, y + h / 2);
    ctx.lineTo(x + w - 34, y + h);
    ctx.lineTo(x + 34, y + h);
    ctx.lineTo(x, y + h / 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#b8923a";
    ctx.stroke();
    ctx.fillStyle = "#1d2a44";
    ctx.textAlign = "center";
    ctx.font = bannerFont(size(picture.banner, bannerFont, 44, w - 120));
    ctx.fillText(picture.banner, SIDE / 2, y + h / 2 + 2);
  }
  ctx.font = `400 15px ${SANS}`;
  ctx.textAlign = "right";
  write(
    ctx,
    "© OpenStreetMap · OpenMapTiles · Overture Maps",
    SIDE - 14,
    SIDE - 16,
    ink.text,
    ink.shade,
  );
  return grips;
}
