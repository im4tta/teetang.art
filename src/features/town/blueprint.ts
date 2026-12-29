/** The town as an architect's drawing: white lines on blue, one after the other. */
import { ShapeUtils, Vector2 } from "three";
import { outward, type Flat } from "./plan";
import type { Survey } from "./survey";

const PAPER = "#1f4a94";

interface Stroke {
  points: Flat[];
  ink: string;
  wide: number;
}

/** What is drawn, in this order: the edge, the water, the streets and the houses. */
function strokesOf({ radius, areas, lines, things }: Survey): Stroke[] {
  const rim = Array.from({ length: 121 }, (_, i): Flat => {
    const turn = (i / 60) * Math.PI;
    return [Math.sin(turn) * radius, -Math.cos(turn) * radius];
  });
  const closed = (ring: Flat[]) => [...ring, ring[0]!];
  const water = areas
    .filter(({ kind }) => kind === "water")
    .flatMap(({ shore }) => shore.map((points) => ({ points, ink: "#ffffff", wide: 1.4 })));
  const streets = lines
    .filter(({ kind }) => kind !== "stream")
    .sort((a, b) => b.wide - a.wide)
    .map(({ points, wide }) => ({
      points,
      ink: "rgb(190 214 250 / 75%)",
      wide: wide > 8 ? 1.3 : 0.7,
    }));
  const houses = things
    .filter(({ kind, rings }) => kind === "block" && rings)
    .sort((a, b) => a.x - b.x)
    .map((thing) => ({
      points: closed(thing.rings![0]!.map((point) => outward(thing, point))),
      ink: "rgb(255 255 255 / 85%)",
      wide: 0.6,
    }));
  return [{ points: rim, ink: "#ffffff", wide: 1.4 }, ...water, ...streets, ...houses];
}

function paper(context: CanvasRenderingContext2D, width: number, height: number) {
  context.fillStyle = PAPER;
  context.fillRect(0, 0, width, height);
  for (const [step, ink] of [
    [12, "rgb(255 255 255 / 4%)"],
    [60, "rgb(255 255 255 / 13%)"],
  ] as const) {
    context.strokeStyle = ink;
    context.lineWidth = 1;
    context.beginPath();
    for (let x = (width / 2) % step; x < width; x += step) {
      context.moveTo(Math.round(x) + 0.5, 0);
      context.lineTo(Math.round(x) + 0.5, height);
    }
    for (let y = (height / 2) % step; y < height; y += step) {
      context.moveTo(0, Math.round(y) + 0.5);
      context.lineTo(width, Math.round(y) + 0.5);
    }
    context.stroke();
  }
}

/** Gets a sheet ready; what comes back draws it up to a part of the whole, from 0 to 1. */
export function drafting(canvas: HTMLCanvasElement, width: number, height: number, ratio: number) {
  [canvas.width, canvas.height] = [Math.round(width * ratio), Math.round(height * ratio)];
  const context = canvas.getContext("2d")!;
  context.scale(ratio, ratio);
  paper(context, width, height);
  return (survey: Survey) => {
    const strokes = strokesOf(survey);
    const scale = (Math.min(width, height) * 0.46) / survey.radius;
    const total = strokes.reduce((sum, { points }) => sum + points.length - 1, 0);
    let [stroke, corner, drawn] = [0, 1, 0];
    context.translate(width / 2, height / 2);
    context.lineJoin = context.lineCap = "round";
    context.beginPath();
    context.arc(0, 0, survey.radius * scale + 1, 0, Math.PI * 2);
    context.clip();
    return (part: number) => {
      while (stroke < strokes.length && drawn < total * part) {
        const { points, ink, wide } = strokes[stroke]!;
        context.strokeStyle = ink;
        context.lineWidth = wide;
        context.beginPath();
        const from = points[corner - 1]!;
        context.moveTo(from[0] * scale, from[1] * scale);
        while (corner < points.length && drawn < total * part) {
          const [x, z] = points[corner++]!;
          context.lineTo(x * scale, z * scale);
          drawn++;
        }
        context.stroke();
        if (corner >= points.length) [stroke, corner] = [stroke + 1, 1];
      }
      return stroke >= strokes.length;
    };
  };
}

/** A small drawing for the list of towns. */
export function thumbnail(survey: Survey) {
  const canvas = document.createElement("canvas");
  drafting(canvas, 72, 72, 1.5)({ ...survey, things: survey.things.filter(big) })(1);
  return canvas.toDataURL("image/webp", 0.7);
}

const big = ({ rings }: { rings?: Flat[][] }) =>
  Boolean(rings) && Math.abs(ShapeUtils.area(rings![0]!.map(([x, z]) => new Vector2(x, z)))) > 1200;
