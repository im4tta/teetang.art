/** Small tools the area map's drawings share. */
import { ICONS } from "./icons";
import type { Kind } from "./mainPlaces";
import type { Picture } from "./drawArea";

export const SIDE = 1080;
export const KHMER = /[\u1780-\u17ff]/;
export const CREDIT = "teetang.art · © OpenStreetMap · OpenMapTiles · Overture Maps";
export const SANS = '"Inter", "Kantumruy Pro", "Noto Sans Khmer", system-ui, sans-serif';

export type Context = CanvasRenderingContext2D;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
export const outside = (box: Box) => box.w * box.h - overlap(box, { x: 0, y: 0, w: SIDE, h: SIDE });
export const sum = (box: Box, taken: Box[]) =>
  taken.reduce((all, other) => all + overlap(box, other), 0);

/** The size at which a line of text fits, at most `px`. */
export function fit(
  ctx: Context,
  text: string,
  font: (px: number) => string,
  px: number,
  max: number,
): number {
  ctx.font = font(px);
  return Math.min(px, (px * max) / Math.max(1, ctx.measureText(text).width));
}

/** Text with a soft edge, readable on streets and water alike. */
export function write(ctx: Context, text: string, x: number, y: number, ink: string, edge: string) {
  ctx.lineJoin = "round";
  ctx.lineWidth = 6;
  ctx.strokeStyle = edge;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = ink;
  ctx.fillText(text, x, y);
}

/** Fills a round frame with a picture, cutting what sticks out. */
export function roundPhoto(ctx: Context, image: HTMLImageElement, x: number, y: number, r: number) {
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

/** The line drawing of a kind of place, `size` wide around a point. */
export function sign(ctx: Context, kind: Kind, x: number, y: number, size: number, ink: string) {
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = ink;
  ctx.stroke(new Path2D(ICONS[kind]));
  ctx.restore();
}

/** At most two lines, broken at the space nearest the middle. */
export function inLines(ctx: Context, text: string, max: number): string[] {
  if (ctx.measureText(text).width <= max) return [text];
  const spaces = [...text].flatMap((letter, k) => (letter === " " ? [k] : []));
  if (!spaces.length) return [text];
  const half = text.length / 2;
  const at = spaces.reduce((a, b) => (Math.abs(b - half) < Math.abs(a - half) ? b : a));
  return [text.slice(0, at), text.slice(at + 1)];
}

/** The code that opens directions, with a line that says so. False when there is none. */
export function drawCode(
  ctx: Context,
  picture: Picture,
  x: number,
  y: number,
  side: number,
  edge: string,
  ink: string,
): boolean {
  const code = picture.code ? picture.photos.get(picture.code) : undefined;
  if (!code) return false;
  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.roundRect(x, y, side, side, 10);
  ctx.fill();
  // Sharp squares are easier to read for a phone.
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(code, x + 3, y + 3, side - 6, side - 6);
  ctx.lineWidth = 3;
  ctx.strokeStyle = edge;
  ctx.stroke();
  const font = (px: number) => `700 ${px}px ${SANS}`;
  ctx.font = font(fit(ctx, picture.codeText, font, 17, side + 16));
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = ink;
  ctx.fillText(picture.codeText, x + side / 2, y + side + 18);
  ctx.restore();
  return true;
}
