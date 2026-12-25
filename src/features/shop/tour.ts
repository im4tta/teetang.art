/**
 * The way to the shop as a journey: the road from OSRM with its turns, and
 * where the camera is and what to say after any number of metres along it.
 */
import { haversineMeters } from "@/utils/geo/math";

export type Point = [lon: number, lat: number];

interface Step {
  /** The street being driven from here on; OSM has none for many lanes. */
  street: string;
  turn: Turn;
  /** Metres from the start to this step's turn. */
  at: number;
}

export type Turn = "start" | "straight" | "left" | "right" | "back" | "arrive";

export const ARROWS: Record<Turn, string> = {
  start: "↑",
  straight: "↑",
  left: "←",
  right: "→",
  back: "↓",
  arrive: "●",
};

/** Seconds a film of the way stands before setting off and after arriving. */
export const STANDS = [1, 2.5] as const;

export interface Road {
  points: Point[];
  steps: Step[];
}

interface OsrmStep {
  name?: string;
  distance: number;
  maneuver: { type: string; modifier?: string };
}

function turnOf({ type, modifier = "" }: OsrmStep["maneuver"]): Turn {
  if (type === "depart") return "start";
  if (type === "arrive") return "arrive";
  if (modifier === "uturn") return "back";
  if (modifier.includes("left")) return "left";
  if (modifier.includes("right")) return "right";
  return "straight";
}

/** The road for a car through these points, or nothing when none is found. */
export async function fetchRoad(stops: Point[]): Promise<Road | null> {
  try {
    const path = stops.map((stop) => stop.join(",")).join(";");
    const url = `https://router.project-osrm.org/route/v1/driving/${path}?overview=full&geometries=geojson&steps=true`;
    const data = await (await fetch(url)).json();
    const route = data.code === "Ok" ? data.routes?.[0] : undefined;
    if (!route) return null;
    let at = 0;
    const steps: Step[] = [];
    const legs = (route.legs ?? []) as { steps?: OsrmStep[] }[];
    legs.forEach((leg, index) => {
      for (const step of leg.steps ?? []) {
        const turn = turnOf(step.maneuver);
        // A point on the way is passed by: nobody arrives there or sets off again.
        const passed =
          (turn === "start" && index > 0) || (turn === "arrive" && index < legs.length - 1);
        if (!passed) steps.push({ street: step.name ?? "", turn, at });
        at += step.distance;
      }
    });
    return { points: route.geometry.coordinates as Point[], steps };
  } catch {
    return null;
  }
}

/** A way drawn by hand, straight from point to point, with its turns read from the bends. */
export function drawnRoad(points: Point[]): Road {
  const marks = measure(points);
  const steps: Step[] = [{ street: "", turn: "start", at: 0 }];
  for (let i = 1; i < points.length - 1; i++) {
    const bend = swing(bearing(points[i - 1]!, points[i]!), bearing(points[i]!, points[i + 1]!));
    if (Math.abs(bend) < 30) continue;
    const turn = Math.abs(bend) > 150 ? "back" : bend < 0 ? "left" : "right";
    steps.push({ street: "", turn, at: marks[i]! });
  }
  steps.push({ street: "", turn: "arrive", at: marks[marks.length - 1]! });
  return { points, steps };
}

const apart = (a: Point, b: Point) =>
  haversineMeters({ lat: a[1], lon: a[0] }, { lat: b[1], lon: b[0] });

/** Metres from the start to each point; the last is the whole length. */
export function measure(points: Point[]): number[] {
  const marks = [0];
  for (let i = 1; i < points.length; i++) {
    marks.push(marks[i - 1]! + apart(points[i - 1]!, points[i]!));
  }
  return marks;
}

export function pointAt(points: Point[], marks: number[], metres: number): Point {
  const next = marks.findIndex((mark) => mark >= metres);
  if (next === 0) return points[0]!;
  if (next < 0) return points[points.length - 1]!;
  const a = points[next - 1]!;
  const b = points[next]!;
  const part = (metres - marks[next - 1]!) / (marks[next]! - marks[next - 1]! || 1);
  return [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part];
}

/** Degrees clockwise from north. */
export function bearing(a: Point, b: Point): number {
  const east = (b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180);
  return (Math.atan2(east, b[1] - a[1]) * 180) / Math.PI;
}

/** The shorter way round from one heading to another, right being positive. */
export const swing = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180;

/** How far along the way the point nearest to this one is, and how far off the way it lies. */
export function nearestOn(points: Point[], marks: number[], spot: Point) {
  const wide = Math.cos((spot[1] * Math.PI) / 180) * 111_320;
  const flat = ([lon, lat]: Point) => [(lon - spot[0]) * wide, (lat - spot[1]) * 111_320] as const;
  let best = { at: 0, off: Infinity };
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = flat(points[i - 1]!);
    const [bx, by] = flat(points[i]!);
    const [dx, dy] = [bx - ax, by - ay];
    const part = Math.min(1, Math.max(0, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    const off = Math.hypot(ax + dx * part, ay + dy * part);
    if (off < best.off) best = { at: marks[i - 1]! + (marks[i]! - marks[i - 1]!) * part, off };
  }
  return best;
}

/** The street at this distance, and the turn coming next with how far off it is. */
export function guide(road: Road, total: number, metres: number) {
  const { steps } = road;
  // OSRM measures its road a little differently: keep its turns on our line.
  const scale = total / (steps[steps.length - 1]?.at || total);
  let now = 0;
  while (now + 1 < steps.length && steps[now + 1]!.at * scale <= metres) now++;
  const next = steps[now + 1];
  return {
    street: steps[now]?.street ?? "",
    turn: next?.turn ?? "arrive",
    onto: next?.street ?? "",
    ahead: next ? Math.max(0, next.at * scale - metres) : 0,
  };
}
