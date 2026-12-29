/**
 * The way to the shop as a video file. Every picture is drawn in full before
 * the next, so a slow phone makes the same smooth film as a fast computer,
 * only later. MP4 where the browser can write it, WebM elsewhere.
 */
import type { Map as MaplibreMap } from "maplibre-gl";
import maplibregl from "maplibre-gl";
import {
  BufferTarget,
  CanvasSource,
  getFirstEncodableVideoCodec,
  Mp4OutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
} from "mediabunny";
import { DRAWINGS } from "@/features/design/drawings";
import type { Air } from "./scene";
import type { Spot } from "./shopLink";
import type { Board } from "./signs";
import {
  ARROWS,
  bearing,
  guide,
  measure,
  STANDS,
  swing,
  type Point,
  type Road,
  type Turn,
} from "./tour";

/** What the tour lets the film do with it. */
export interface Rig {
  /** Stops the tour's own clock at the start of the way; the answer gives it back. */
  begin: () => () => void;
  move: (
    passed: number,
    going: boolean,
    ratio: number,
  ) => { here: Point; facing: number; at: number; air: Air | null };
  /** Whether the ride and the town have come. */
  ready: () => boolean;
  /** Builds what is near, and tells whether all of it stands. */
  build: (here: Point) => Promise<boolean>;
  freeze: (time: number) => void;
  signs: (at: number) => Board[];
}

export type Shape = "wide" | "tall" | "square";
export type Size = "hd" | "4k";

/** The map's size in CSS pixels: what is written on it is as big as on a screen of that size. */
const SHAPES: Record<Shape, [width: number, height: number]> = {
  wide: [1280, 720],
  tall: [540, 960],
  square: [720, 720],
};
const SHORT: Record<Size, number> = { hd: 1080, "4k": 2160 };
export const BITS: Record<Size, number> = { hd: 14_000_000, "4k": 40_000_000 };
/** Full HD is drawn larger and made smaller, for clean edges. */
const FINER: Record<Size, number> = { hd: 1.5, "4k": 1 };
export const FPS = 30;
/** Milliseconds to wait for the town or the map's tiles before going on without them. */
const PATIENCE = 15_000;
export const FACE = '"Kantumruy Pro", "Noto Sans Khmer", Inter, sans-serif';
const CREDIT =
  "© OpenStreetMap contributors © OpenMapTiles · OpenFreeMap · Google Open Buildings (CC BY 4.0)";

export function sizeOf(shape: Shape, size: Size) {
  const [w, h] = SHAPES[shape];
  const scale = SHORT[size] / Math.min(w, h);
  return { w, h, scale, width: w * scale, height: h * scale };
}

/** The best codec this browser writes at that size; phones play the first two everywhere. */
export async function codecFor(shape: Shape, size: Size) {
  if (typeof VideoEncoder === "undefined") return null;
  const { width, height } = sizeOf(shape, size);
  const quality = new Quality({ bitrate: BITS[size] });
  return getFirstEncodableVideoCodec(["avc", "hevc", "vp9", "vp8"], { width, height, quality });
}

/** Lets the page answer; timers would sleep in a hidden tab. */
export const breathe = () =>
  new Promise<void>((resume) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resume();
    };
    port2.postMessage(0);
  });
const rest = (ms: number) => new Promise((resume) => setTimeout(resume, ms));

const letters = (text: string) =>
  "Segmenter" in Intl
    ? [...new Intl.Segmenter("km").segment(text)].map(({ segment }) => segment)
    : [...text];

/** Cut short between letters, never inside a Khmer one. */
function fit(context: CanvasRenderingContext2D, text: string, room: number) {
  if (context.measureText(text).width <= room) return text;
  const parts = letters(text);
  while (parts.length && context.measureText(`${parts.join("")}…`).width > room) parts.pop();
  return `${parts.join("")}…`;
}

function plate(
  context: CanvasRenderingContext2D,
  [x, y, w, h]: [number, number, number, number],
  r: number,
  colour: string,
) {
  context.fillStyle = colour;
  context.beginPath();
  context.roundRect(x, y, w, h, r);
  context.fill();
}

function drawIcon(
  context: CanvasRenderingContext2D,
  path: string,
  x: number,
  y: number,
  s: number,
) {
  context.save();
  context.translate(x, y);
  context.scale(s / 24, s / 24);
  context.strokeStyle = "#ffffff";
  context.lineWidth = 2;
  context.lineCap = context.lineJoin = "round";
  context.stroke(new Path2D(path));
  context.restore();
}

function drawBoard(
  context: CanvasRenderingContext2D,
  board: Board,
  { x, y }: { x: number; y: number },
  shown: number,
  part: "pole" | "sign",
) {
  context.save();
  context.globalAlpha = shown;
  context.translate(x, y + (1 - shown) * 24);
  if (part === "pole") {
    plate(context, [-1.5, -board.high, 3, board.high], 1.5, "#d5d8df");
    return context.restore();
  }
  context.translate(0, -board.high);
  context.scale(board.size, board.size);
  context.font = `700 13px ${FACE}`;
  context.textAlign = "left";
  context.textBaseline = "middle";
  const name = fit(context, board.name, 170);
  const wide = context.measureText(name).width + 50;
  context.shadowColor = "rgb(0 0 0 / 35%)";
  context.shadowBlur = 14 * context.getTransform().a;
  plate(context, [-wide / 2, -39, wide, 39], 10, board.colour);
  context.shadowColor = "transparent";
  plate(context, [-wide / 2, -39, wide, 36], 10, "#ffffff");
  plate(context, [-wide / 2 + 4, -35, 28, 28], 7, board.colour);
  drawIcon(context, DRAWINGS[board.drawing], -wide / 2 + 10, -29, 16);
  context.fillStyle = "#1b1a17";
  context.fillText(name, -wide / 2 + 39, -20);
  context.restore();
}

function drawPin(
  context: CanvasRenderingContext2D,
  { x, y }: { x: number; y: number },
  label: string,
  icon: string,
  colour: string,
) {
  context.save();
  context.font = `700 15px ${FACE}`;
  context.textAlign = "left";
  context.textBaseline = "middle";
  const text = fit(context, label, 220);
  const wide = context.measureText(text).width + 42;
  plate(context, [x - wide / 2, y - 48, wide, 32], 9, colour);
  drawIcon(context, icon, x - wide / 2 + 9, y - 41, 18);
  context.fillStyle = "#ffffff";
  context.fillText(text, x - wide / 2 + 32, y - 31);
  context.beginPath();
  context.arc(x, y, 8, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = colour;
  context.beginPath();
  context.arc(x, y, 5, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

/** What to do next, as the tour says it on the screen. */
function drawWords(
  context: CanvasRenderingContext2D,
  w: number,
  main: string,
  aside: string,
  under: string,
) {
  context.save();
  context.textAlign = "left";
  context.textBaseline = "middle";
  const room = Math.min(460, w - 40);
  context.font = `700 19px ${FACE}`;
  const far = aside ? context.measureText(aside).width + 16 : 0;
  const text = fit(context, main, room - 32 - far);
  const wide = context.measureText(text).width + far + 32;
  context.font = `400 14px ${FACE}`;
  const street = fit(context, under, room - 32);
  const box = Math.max(wide, context.measureText(street).width + 32);
  plate(context, [20, 20, box, under ? 72 : 48], 14, "rgb(27 26 23 / 88%)");
  context.fillStyle = "#ffffff";
  context.fillText(street, 36, 72);
  context.font = `700 19px ${FACE}`;
  context.fillText(text, 36, 45);
  context.textAlign = "right";
  context.font = `400 19px ${FACE}`;
  context.fillText(aside, 20 + box - 16, 45);
  context.restore();
}

interface FilmOptions {
  map: MaplibreMap;
  rig: Rig;
  road: Road;
  shop: Spot;
  shopName: string;
  icon: string;
  colour: string;
  shape: Shape;
  size: Size;
  /** Seconds from the start to the shop. */
  seconds: number;
  /** The words for a turn, or nothing to leave the picture without them. */
  words: { turn: (turn: Turn) => string; arrived: string } | null;
  /** The film's own picture, shown while it is made. */
  canvas: HTMLCanvasElement;
  onProgress: (part: number) => void;
  signal: AbortSignal;
}

export async function makeFilm(options: FilmOptions): Promise<Blob> {
  const { map, rig, road, shop, shopName, shape, size, words, canvas, signal } = options;
  const codec = await codecFor(shape, size);
  if (!codec) throw new Error("no codec");
  await Promise.all(
    [700, 400].map((weight) => document.fonts.load(`${weight} 19px "Kantumruy Pro"`, "កa")),
  ).catch(() => undefined);
  signal.throwIfAborted();

  const { w, h, scale, width, height } = sizeOf(shape, size);
  Object.assign(canvas, { width, height });
  const context = canvas.getContext("2d", { alpha: false })!;
  const mp4 = codec === "avc" || codec === "hevc";
  const target = new BufferTarget();
  const output = new Output({
    format: mp4 ? new Mp4OutputFormat() : new WebMOutputFormat(),
    target,
  });
  const source = new CanvasSource(canvas, { codec, quality: new Quality({ bitrate: BITS[size] }) });
  output.addVideoTrack(source, { frameRate: FPS });

  const marks = measure(road.points);
  const total = marks[marks.length - 1]!;
  const box = map.getContainer();
  const giveBack = rig.begin();
  const began = performance.now();

  /** Where a spot is in the picture; one behind the camera is nowhere. */
  const see = (spot: Point, here: Point) => {
    const pixels = (512 * 2 ** map.getZoom()) / (40_075_017 * Math.cos((here[1] * Math.PI) / 180));
    const off = maplibregl.LngLat.convert(here).distanceTo(maplibregl.LngLat.convert(spot));
    const turn = off ? (swing(map.getBearing(), bearing(here, spot)) * Math.PI) / 180 : 0;
    const lens = h / 2 / Math.tan((map.getVerticalFieldOfView() * Math.PI) / 360);
    const deep = lens + off * pixels * Math.cos(turn) * Math.sin((map.getPitch() * Math.PI) / 180);
    return deep > lens * 0.05 ? map.project(spot) : null;
  };

  let patience = PATIENCE;
  /** Draws the map once all that is seen of it has come. */
  const drawMap = async () => {
    map.redraw();
    const since = performance.now();
    while (!map.areTilesLoaded()) {
      if (performance.now() - since > patience) {
        // Without a network it is not waited for again and again.
        patience = 200;
        break;
      }
      await rest(20);
      signal.throwIfAborted();
      map.redraw();
    }
  };

  try {
    Object.assign(box.style, { inset: "0 auto auto 0", width: `${w}px`, height: `${h}px` });
    map.setPixelRatio(scale * FINER[size]);
    const sheet = map.getCanvas();
    // A device that cannot draw so large would only blow a small picture up.
    if (sheet.width < width * 0.98) throw new Error("too large");

    // The map would draw itself again between two pictures, for nobody to see.
    map.triggerRepaint = () => undefined;

    await output.start();
    let now = began;
    maplibregl.setNow(now);
    const first = rig.move(0, false, scale);
    while (performance.now() - began < PATIENCE) {
      if (rig.ready() && (await rig.build(first.here))) break;
      await rest(50);
      signal.throwIfAborted();
    }

    const frames = Math.round((STANDS[0] + options.seconds + STANDS[1]) * FPS);
    const since = new Map<string, number>();
    let boards: Board[] = [];
    for (let i = 0; i < frames; i++) {
      now = began + (i * 1000) / FPS;
      maplibregl.setNow(now);
      rig.freeze(now);
      const { here, at, air } = rig.move(i ? 1 / FPS : 0, i >= STANDS[0] * FPS, scale);
      if (i % 15 === 0) {
        const asked = performance.now();
        while (!(await rig.build(here)) && performance.now() - asked < patience) {
          await rest(20);
          signal.throwIfAborted();
        }
      }
      await drawMap();
      signal.throwIfAborted();
      if (i % 4 === 0) boards = rig.signs(at);

      context.setTransform(scale, 0, 0, scale, 0, 0);
      context.imageSmoothingQuality = "high";
      context.fillStyle = "#e8e4dc";
      context.fillRect(0, 0, w, h);
      if (air) context.drawImage(air.canvas, 0, 0, w, h);
      context.drawImage(sheet, 0, 0, w, h);
      if (air) {
        const tall = h * 0.26;
        const top = air.horizon - tall * 0.46;
        const haze = context.createLinearGradient(0, top, 0, top + tall);
        haze.addColorStop(0, "transparent");
        haze.addColorStop(0.46, air.haze);
        haze.addColorStop(1, "transparent");
        context.globalAlpha = 0.75;
        context.fillStyle = haze;
        context.fillRect(0, top, w, tall);
        context.globalAlpha = 1;
      }
      // All poles first: none may cross another sign's name.
      for (const part of ["pole", "sign"] as const)
        for (const board of boards) {
          if (!since.has(board.key)) since.set(board.key, i);
          const spot = see(board.spot, here);
          const shown = Math.min(1, (i - since.get(board.key)! + 1) / 10);
          if (spot) drawBoard(context, board, spot, shown, part);
        }
      const door = see([shop.lon, shop.lat], here);
      if (door) drawPin(context, door, shopName, options.icon, options.colour);
      if (words) {
        const said = guide(road, total, at);
        if (said.turn === "arrive" && said.ahead < 1)
          drawWords(context, w, `${words.arrived} ${shopName}`, "", "");
        else {
          const onto = said.onto && ` · ${said.onto}`;
          const main = `${ARROWS[said.turn]} ${words.turn(said.turn)}${onto}`;
          drawWords(context, w, main, `${Math.round(said.ahead / 10) * 10} m`, said.street);
        }
      }
      context.font = `400 10px ${FACE}`;
      context.textAlign = "right";
      context.textBaseline = "alphabetic";
      context.lineWidth = 2.5;
      context.lineJoin = "round";
      context.strokeStyle = "rgb(0 0 0 / 55%)";
      context.fillStyle = "#ffffff";
      context.strokeText(CREDIT, w - 10, h - 9, w - 20);
      context.fillText(CREDIT, w - 10, h - 9, w - 20);

      if (sheet.getContext("webgl2")?.isContextLost()) throw new Error("graphics lost");
      await source.add(i / FPS, 1 / FPS);
      options.onProgress((i + 1) / frames);
      await breathe();
      signal.throwIfAborted();
    }
    await output.finalize();
    return new Blob([target.buffer!], { type: mp4 ? "video/mp4" : "video/webm" });
  } catch (error) {
    await output.cancel().catch(() => undefined);
    throw error;
  } finally {
    maplibregl.restoreNow();
    // Uncovers the map's own.
    delete (map as Partial<MaplibreMap>).triggerRepaint;
    Object.assign(box.style, { inset: "", width: "", height: "" });
    // The map itself may be gone already, when the page was left mid-way.
    if (map.style?._loaded) map.setPixelRatio(window.devicePixelRatio);
    giveBack();
  }
}
