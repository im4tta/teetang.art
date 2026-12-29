/** The showing of a plan as a video file, drawn picture by picture like the film of a ride. */
import {
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
} from "mediabunny";
import { BITS, breathe, codecFor, FACE, FPS, sizeOf, type Shape } from "@/features/shop/film";
import type { Work } from "./plan";
import { SHOWN, type TownScene } from "./TownScene";

export interface FilmWords {
  title: string;
  now: string;
  planned: string;
  credit: string;
}

export async function makeTownFilm(options: {
  scene: TownScene;
  work: Work;
  canvas: HTMLCanvasElement;
  shape: Shape;
  words: FilmWords;
  onProgress: (part: number) => void;
  signal: AbortSignal;
}): Promise<Blob> {
  const { scene, work, canvas, shape, words, signal } = options;
  const codec = await codecFor(shape, "hd");
  if (!codec) throw new Error("no codec");
  await Promise.all(
    [700, 400].map((weight) => document.fonts.load(`${weight} 19px "Kantumruy Pro"`, "កa")),
  ).catch(() => undefined);
  signal.throwIfAborted();

  const { width, height } = sizeOf(shape, "hd");
  Object.assign(canvas, { width, height });
  const context = canvas.getContext("2d", { alpha: false })!;
  const mp4 = codec === "avc" || codec === "hevc";
  const target = new BufferTarget();
  const output = new Output({
    format: mp4 ? new Mp4OutputFormat() : new WebMOutputFormat(),
    target,
  });
  const source = new CanvasSource(canvas, { codec, quality: new Quality({ bitrate: BITS.hd }) });
  output.addVideoTrack(source, { frameRate: FPS });

  let planned = false;
  scene.begin(work, (now) => (planned = now));
  const giveBack = scene.roll(width, height);
  const unit = Math.min(width, height) / 1080;
  const write = (text: string, size: number, weight: number, x: number, y: number) => {
    context.font = `${weight} ${size * unit}px ${FACE}`;
    context.strokeText(text, x, y, width - x * 2);
    context.fillText(text, x, y, width - x * 2);
  };
  try {
    await output.start();
    const frames = SHOWN * FPS;
    for (let i = 0; i < frames; i++) {
      scene.shoot(context, i / FPS);
      Object.assign(context, {
        fillStyle: "#ffffff",
        strokeStyle: "rgb(0 0 0 / 45%)",
        lineWidth: 7 * unit,
        lineJoin: "round",
        textBaseline: "alphabetic",
      });
      const left = 56 * unit;
      write(words.title, 50, 700, left, 104 * unit);
      write(planned ? words.planned : words.now, 34, 400, left, 158 * unit);
      write(words.credit, 19, 400, left, height - 40 * unit);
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
    giveBack();
  }
}
