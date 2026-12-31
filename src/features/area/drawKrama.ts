/**
 * The way to a shop on a krama, the checked scarf everybody here has: the map
 * is a window in the cloth, the words are sewn on, and its code opens directions.
 */
import type { Grip, Picture, Project } from "./drawArea";
import {
  drawCode,
  fit,
  inLines,
  KHMER,
  outside,
  roundPhoto,
  SANS,
  SIDE,
  sign,
  sum,
  write,
  type Box,
  type Context,
} from "./pen";

export const KRAMA = { y: 492, r: 262, pitch: 0 };
export const KRAMA_FONT = "Alfa Slab One";
const DISPLAY = `"${KRAMA_FONT}", "Moul", "Kantumruy Pro", Georgia, serif`;
/** The window the map shows through. */
export const KRAMA_WINDOW: Box = { x: 56, y: 208, w: SIDE - 112, h: 566 };

const RED = "#b01e2e";
const DARK = "#5c0d1a";
const CLOTH = "#fff8ea";
const INK = "#2a1a1c";
const TURN = Math.PI * 2;

/** Where the cloth ends and its fringe begins, from the edge of the picture. */
const FRINGE = 26;

/** Small checks between striped ends, with a fringe, as kramas are woven. */
function weave(ctx: Context) {
  ctx.fillStyle = DARK;
  ctx.fillRect(0, 0, SIDE, SIDE);
  // The fringe: threads twisted into tassels.
  for (let x = 5; x < SIDE; x += 12) {
    ctx.fillStyle = (x - 5) % 24 ? CLOTH : "#d8485a";
    for (const [y, down] of [
      [FRINGE, -1],
      [SIDE - FRINGE, 1],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(x - 5, y);
      ctx.lineTo(x + 5, y);
      ctx.quadraticCurveTo(x + 1, y + down * 9, x + 3.5, y + down * 21);
      ctx.lineTo(x - 3.5, y + down * 21);
      ctx.quadraticCurveTo(x - 1, y + down * 9, x - 5, y);
      ctx.fill();
    }
  }
  const high = SIDE - FRINGE * 2;
  ctx.fillStyle = CLOTH;
  ctx.fillRect(0, FRINGE, SIDE, high);
  const cell = 9;
  ctx.fillStyle = "rgba(186,20,40,0.72)";
  ctx.beginPath();
  for (let at = 0; at < SIDE; at += cell * 2) ctx.rect(at, FRINGE, cell, high);
  ctx.fill();
  ctx.beginPath();
  for (let at = FRINGE; at + cell <= SIDE - FRINGE; at += cell * 2) ctx.rect(0, at, SIDE, cell);
  ctx.fill();
  // Every so often a thread of another colour runs through.
  ctx.fillStyle = "rgba(24,38,84,0.5)";
  for (let at = 0; at < SIDE; at += cell * 12) {
    ctx.fillRect(at, FRINGE, cell, high);
    ctx.fillRect(0, FRINGE + at, SIDE, at + cell <= high ? cell : 0);
  }
  for (const [from, wide, ink] of [
    [0, 9, RED],
    [9, 4, CLOTH],
    [13, 3, "#182654"],
    [16, 4, CLOTH],
  ] as const) {
    ctx.fillStyle = ink;
    ctx.fillRect(0, FRINGE + from, SIDE, wide);
    ctx.fillRect(0, SIDE - FRINGE - from - wide, SIDE, wide);
  }
}

/** A piece of plain cloth sewn on with visible stitches. */
function patch(ctx: Context, { x, y, w, h }: Box, ink: string, thread: string) {
  ctx.save();
  ctx.shadowColor = "rgba(60,0,10,0.45)";
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 5;
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.setLineDash([11, 8]);
  ctx.lineCap = "round";
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = thread;
  ctx.beginPath();
  ctx.roundRect(x + 10, y + 10, w - 20, h - 20, 8);
  ctx.stroke();
  ctx.restore();
}

export function drawKrama(ctx: Context, picture: Picture, project: Project): Grip[] {
  const grips: Grip[] = [];
  const display = (px: number) => `400 ${px}px ${DISPLAY}`;
  const { x: wx, y: wy, w: ww, h: wh } = KRAMA_WINDOW;

  // ── In the window: stitched rings, places and the shop ──
  const { lat, lon } = picture.center;
  const [hx, hy] = project(lon, lat);
  const degrees = 1 / (111.32 * Math.cos((lat * Math.PI) / 180));
  ctx.save();
  ctx.beginPath();
  ctx.rect(wx, wy, ww, wh);
  ctx.clip();
  const taken: Box[] = [
    { x: hx - 40, y: hy - 96, w: 80, h: 106 },
    { x: wx + ww - 410, y: wy + wh - 32, w: 410, h: 32 },
  ];
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const km of picture.rings) {
    const r = project(lon + km * degrees, lat)[0] - hx;
    ctx.beginPath();
    ctx.arc(hx, hy, r, 0, TURN);
    ctx.setLineDash([12, 9]);
    ctx.lineCap = "round";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(176,30,46,0.75)";
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = `700 18px ${SANS}`;
    const [x, y] = [hx + r * Math.SQRT1_2, hy + r * Math.SQRT1_2];
    write(ctx, picture.ringText(km), x, y, RED, CLOTH);
    taken.push({ x: x - 34, y: y - 13, w: 68, h: 26 });
  }

  const spots = picture.places.map((place) => {
    const [x, y] = project(place.lon, place.lat);
    return {
      place,
      x: x + (place.edit?.dx ?? 0) * SIDE,
      y: y + (place.edit?.dy ?? 0) * SIDE,
      photo: place.edit?.photo ? picture.photos.get(place.edit.photo) : undefined,
    };
  });
  taken.push(...spots.map(({ x, y }) => ({ x: x - 20, y: y - 20, w: 40, h: 40 })));
  const view = { x: wx + 8, y: wy + 8, w: ww - 16, h: wh - 16 };
  for (const { place, x, y, photo } of spots) {
    const r = photo ? 27 : 18;
    ctx.font = `700 21px ${SANS}`;
    const lines = inLines(ctx, place.name, 190);
    const w = Math.max(...lines.map((line) => ctx.measureText(line).width), 60);
    const h = lines.length * 24 + (place.far ? 20 : 0);
    const options = [
      { box: { x: x + r + 7, y: y - h / 2, w, h }, align: "left" },
      { box: { x: x - r - 7 - w, y: y - h / 2, w, h }, align: "right" },
      { box: { x: x - w / 2, y: y + r + 5, w, h }, align: "center" },
      { box: { x: x - w / 2, y: y - r - 5 - h, w, h }, align: "center" },
      { box: { x: x + r, y: y + r - 6, w, h }, align: "left" },
      { box: { x: x - r - w, y: y + r - 6, w, h }, align: "right" },
      { box: { x: x + r, y: y - r + 6 - h, w, h }, align: "left" },
      { box: { x: x - r - w, y: y - r + 6 - h, w, h }, align: "right" },
    ] as const;
    const costs = options.map(({ box }, k) => {
      const inside = sum(box, [view]);
      return sum(box, taken) * 3 + (w * h - inside) * 8 + outside(box) + k * 40;
    });
    const { box, align } = options[costs.indexOf(Math.min(...costs))]!;
    taken.push(box);
    if (photo) roundPhoto(ctx, photo, x, y, r);
    else {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TURN);
      ctx.fillStyle = RED;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = CLOTH;
      ctx.stroke();
      sign(ctx, place.kind, x, y, 20, CLOTH);
    }
    ctx.textAlign = align;
    const tx = align === "left" ? box.x : align === "right" ? box.x + w : box.x + w / 2;
    ctx.font = `700 21px ${SANS}`;
    lines.forEach((line, k) => write(ctx, line, tx, box.y + 12 + k * 24, INK, CLOTH));
    ctx.font = `700 16px ${SANS}`;
    write(ctx, place.far, tx, box.y + 11 + lines.length * 24, RED, CLOTH);
    grips.push({ id: place.id, x: x - r, y: y - r, w: r * 2, h: r * 2 });
  }

  ctx.font = `600 13px ${SANS}`;
  ctx.textAlign = "right";
  ctx.textBaseline = "alphabetic";
  write(ctx, picture.credit, wx + ww - 14, wy + wh - 14, INK, CLOTH);

  // The shop: a pin cut from the same cloth.
  ctx.save();
  ctx.translate(hx, hy);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-10, -26, -38, -38, -38, -62);
  ctx.arc(0, -62, 38, Math.PI, 0);
  ctx.bezierCurveTo(38, -38, 10, -26, 0, 0);
  ctx.shadowColor = "rgba(60,0,10,0.6)";
  ctx.shadowBlur = 14;
  ctx.fillStyle = RED;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 4;
  ctx.strokeStyle = CLOTH;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -62, 24, 0, TURN);
  ctx.fillStyle = CLOTH;
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = "rgba(176,30,46,0.6)";
  for (let at = -24; at < 24; at += 16) {
    ctx.fillRect(at, -86, 8, 48);
    ctx.fillRect(-24, at - 62, 48, 8);
  }
  ctx.restore();
  ctx.restore();

  // ── The cloth round the window ──
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, SIDE, SIDE);
  ctx.roundRect(wx, wy, ww, wh, 14);
  ctx.clip("evenodd");
  weave(ctx);
  ctx.restore();
  ctx.beginPath();
  ctx.roundRect(wx, wy, ww, wh, 14);
  ctx.lineWidth = 9;
  ctx.strokeStyle = DARK;
  ctx.stroke();
  ctx.save();
  ctx.setLineDash([11, 8]);
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = "#ffd9a0";
  ctx.stroke();
  ctx.restore();

  // ── The headline ──
  const title = picture.title || picture.name;
  patch(ctx, { x: 56, y: 56, w: SIDE - 112, h: 132 }, RED, "#ffd9a0");
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = CLOTH;
  ctx.font = display(fit(ctx, title, display, KHMER.test(title) ? 56 : 84, SIDE - 190));
  ctx.fillText(title, SIDE / 2, 124);

  // ── The shop's own label ──
  const label = { x: 56, y: 794, w: SIDE - 112, h: 226 };
  patch(ctx, label, CLOTH, RED);
  let left = label.x + 34;
  let right = label.x + label.w - 34;
  if (drawCode(ctx, picture, right - 158, label.y + 18, 158, INK, INK)) right -= 158 + 26;
  const photo = picture.me?.photo ? picture.photos.get(picture.me.photo) : undefined;
  if (photo) {
    const scale = Math.min(170 / photo.height, 190 / photo.width);
    const [w, h] = [photo.width * scale, photo.height * scale];
    ctx.drawImage(photo, left, label.y + (label.h - h) / 2, w, h);
    left += w + 24;
  }
  const room = right - left;
  const plain = (px: number) => `600 ${px}px ${SANS}`;
  const rows = [
    // With no headline the name is up there already, but a shop's label needs it too.
    { text: picture.name, font: display, px: KHMER.test(picture.name) ? 42 : 58, ink: RED },
    { text: picture.script, font: plain, px: 31, ink: INK },
    { text: picture.banner, font: plain, px: 31, ink: INK },
  ]
    .filter(({ text }) => text)
    .map((row) => ({ ...row, px: fit(ctx, row.text, row.font, row.px, room) }));
  const high = rows.reduce((all, { px }) => all + px * 1.4, 0);
  let y = label.y + (label.h - high) / 2;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (const { text, font, px, ink } of rows) {
    ctx.font = font(px);
    ctx.fillStyle = ink;
    ctx.fillText(text, left, y + px * 0.7);
    y += px * 1.4;
  }

  return grips;
}
