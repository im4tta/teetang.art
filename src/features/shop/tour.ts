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

/** The road for a car between two points, or nothing when none is found. */
export async function fetchRoad(from: Point, to: Point): Promise<Road | null> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from.join(",")};${to.join(",")}?overview=full&geometries=geojson&steps=true`;
    const data = await (await fetch(url)).json();
    const route = data.code === "Ok" ? data.routes?.[0] : undefined;
    if (!route) return null;
    let at = 0;
    const steps = ((route.legs?.[0]?.steps ?? []) as OsrmStep[]).map((step) => {
      const made = { street: step.name ?? "", turn: turnOf(step.maneuver), at };
      at += step.distance;
      return made;
    });
    return { points: route.geometry.coordinates as Point[], steps };
  } catch {
    return null;
  }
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
