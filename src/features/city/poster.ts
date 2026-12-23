/** The page's drawing as one picture, and as a short video that pulls the layers apart. */
import { drawLegend, type LegendGroup } from "../legend/legend";
import { drawNorth, northOf } from "../compass/north";
import { videoType } from "../plate/flyover";
import { LABEL_ROOM, drawAnnotation, type Annotation } from "./annotate";
import type { CityScene } from "./CityScene";
import type { Totals } from "./describe";
import { COLORS } from "./paint";
import type { CityData } from "./types";

export interface Sheet {
  title: string;
  /** Under the title: where it is and what it shows. */
  lines: string[];
  annotation: Annotation;
  cities: CityData[];
  /** Null keeps the legend out. */
  legend: LegendGroup[] | null;
  totals: Totals[];
  credit: string;
  /** Draws where north is. */
  north: boolean;
}

const FACE = '"Inter", "Kantumruy Pro", "Noto Sans Khmer", system-ui, sans-serif';
const isKhmer = (text: string) => /[\u1780-\u17ff]/.test(text);

async function fonts(text: string) {
  await Promise.all(
    [
      `700 40px ${FACE}`,
      `500 20px ${FACE}`,
      `600 20px "Kantumruy Pro"`,
      `700 20px "JetBrains Mono"`,
    ].map((font) => document.fonts.load(font, text || "A")),
  ).catch(() => undefined);
}

function heading(
  ctx: CanvasRenderingContext2D,
  sheet: Sheet,
  x: number,
  y: number,
  scale: number,
  room: number,
) {
  ctx.textAlign = "left";
  ctx.fillStyle = COLORS.accent;
  let size = (isKhmer(sheet.title) ? 44 : 52) * scale;
  ctx.font = `800 ${size}px ${FACE}`;
  const wide = ctx.measureText(sheet.title).width;
  if (wide > room) size *= room / wide;
  ctx.font = `800 ${size}px ${FACE}`;
  ctx.fillText(sheet.title, x, y + size);
  let at = y + size * 1.35;
  ctx.fillStyle = COLORS.ink;
  ctx.font = `500 ${18 * scale}px ${FACE}`;
  for (const line of sheet.lines) {
    at += 26 * scale;
    ctx.fillText(line, x, at, room);
  }
  return at;
}

function totalsRow(
  ctx: CanvasRenderingContext2D,
  totals: Totals[],
  x: number,
  y: number,
  wide: number,
  scale: number,
) {
  const step = wide / totals.length;
  totals.forEach(({ value, label }, k) => {
    ctx.fillStyle = COLORS.ink;
    ctx.font = `800 ${34 * scale}px ${FACE}`;
    ctx.fillText(value, x + k * step, y + 36 * scale, step * 0.94);
    ctx.fillStyle = "#5c5a55";
    ctx.font = `600 ${14 * scale}px ${FACE}`;
    ctx.fillText(label, x + k * step, y + 60 * scale, step * 0.94);
  });
}

export async function drawSheet(scene: CityScene, sheet: Sheet): Promise<Blob> {
  const [width, height] = [2400, 3000];
  const scale = 2;
  const pad = 100;
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = canvas.getContext("2d")!;
  await fonts(sheet.title + sheet.lines.join("") + sheet.totals.map((t) => t.label).join(""));
  ctx.fillStyle = COLORS.paper;
  ctx.fillRect(0, 0, width, height);
  const wide = width - pad * 2;
  const top = heading(ctx, sheet, pad, pad, scale, wide - (sheet.north ? 220 : 0)) + 40;
  const box = { x: pad, y: 0, width: wide, columns: 3 };
  const legendHigh = sheet.legend ? drawLegend(ctx, sheet.legend, box, 1.75, COLORS.ink, true) : 0;
  const creditY = height - pad * 0.6;
  const totalsY = creditY - 190;
  const legendY = totalsY - legendHigh - 30;
  const drawn = Math.round(legendY - top - 20);
  const label = scale * 1.15;
  const picture = scene.picture(width, drawn, {
    left: pad * 0.4,
    right: LABEL_ROOM.wide * label,
    top: 40,
    bottom: 30,
  });
  ctx.translate(0, top);
  ctx.drawImage(picture.canvas, 0, 0);
  drawAnnotation(ctx, scene, picture, sheet.cities, sheet.annotation, "wide", label, {
    top: 10,
    bottom: drawn - 10,
  });
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (sheet.north) drawNorth(ctx, width - pad - 90, pad + 90, 90, northOf(picture.camera));
  if (sheet.legend) drawLegend(ctx, sheet.legend, { ...box, y: legendY }, 1.75, COLORS.ink);
  ctx.strokeStyle = "rgb(0 0 0 / 18%)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad, totalsY - 12);
  ctx.lineTo(width - pad, totalsY - 12);
  ctx.stroke();
  totalsRow(ctx, sheet.totals, pad, totalsY, wide, 1.8);
  ctx.fillStyle = "#5c5a55";
  ctx.font = `500 22px ${FACE}`;
  ctx.fillText(sheet.credit, pad, creditY, wide);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("empty"))), "image/png"),
  );
}

const FPS = 30;
const LONG_MS = 10_000;
const ease = (t: number) => t * t * (3 - 2 * t);

/** Ten seconds: the layers rise from the ground while the city makes one full turn. */
export async function recordCity(
  scene: CityScene,
  sheet: Sheet,
  gap: number,
  onProgress: (share: number) => void,
  signal: AbortSignal,
): Promise<Blob> {
  const type = videoType();
  if (!type) throw new Error("This browser cannot record video");
  const [width, height] = [1080, 1350];
  await fonts(sheet.title + sheet.lines.join(""));
  const frame = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = frame.getContext("2d")!;
  const stream = frame.captureStream(FPS);
  const recorder = new MediaRecorder(stream, {
    mimeType: type.mime,
    videoBitsPerSecond: 8_000_000,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => event.data.size && chunks.push(event.data);
  const finished = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: type.mime.split(";")[0] }));
  });
  const top = 190;
  const film = scene.film(width, height - top - 120, {
    left: 20,
    right: LABEL_ROOM.wide * 1.25,
    top: 20,
    bottom: 10,
  });
  const draw = (t: number) => {
    // Together for a moment, apart for most of it, and together again at the end.
    const open = ease(Math.min(1, Math.max(0, Math.min((t - 0.08) / 0.3, (0.99 - t) / 0.12))));
    const picture = film.shoot(ease(t) * Math.PI * 2, gap * open);
    ctx.fillStyle = COLORS.paper;
    ctx.fillRect(0, 0, width, height);
    heading(ctx, sheet, 50, 34, 1.1, width - (sheet.north ? 210 : 100));
    if (sheet.north) drawNorth(ctx, width - 100, 90, 46, northOf(picture.camera));
    ctx.save();
    ctx.translate(0, top);
    ctx.drawImage(picture.canvas, 0, 0, picture.width, picture.height);
    if (open > 0.5) {
      ctx.globalAlpha = 1;
      drawAnnotation(ctx, scene, picture, sheet.cities, sheet.annotation, "wide", 1.25, {
        top: 10,
        bottom: picture.height - 10,
      });
    }
    ctx.restore();
    totalsRow(ctx, sheet.totals.slice(0, 5), 50, height - 118, width - 100, 0.95);
    ctx.fillStyle = "#5c5a55";
    ctx.font = `500 13px ${FACE}`;
    ctx.fillText(sheet.credit, 50, height - 22, width - 100);
  };
  draw(0);
  recorder.start(500);
  const started = performance.now();
  try {
    await new Promise<void>((resolve, reject) => {
      const tick = () => {
        if (signal.aborted) return reject(new DOMException("Cancelled", "AbortError"));
        const t = Math.min(1, (performance.now() - started) / LONG_MS);
        draw(t);
        onProgress(t);
        if (t >= 1) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  } finally {
    recorder.stop();
    stream.getTracks().forEach((track) => track.stop());
    film.end();
  }
  return finished;
}
