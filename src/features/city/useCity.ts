import { useCallback, useEffect, useRef, useState } from "react";
import { loadHeightGrid } from "../plate/elevation";
import { sourceById } from "../plate/elevationSources";
import { siteOf } from "./areas";
import type { Spot } from "./citySettings";
import type { CityData, CityJob } from "./types";

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<
  number,
  { resolve: (value: unknown) => void; reject: (error: Error) => void }
>();

function ask<T>(job: CityJob): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL("./city.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => {
      const request = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) request?.reject(new Error(data.error));
      else request?.resolve(data.result);
    };
    worker.onerror = () => {
      worker?.terminate();
      worker = null;
      pending.forEach((request) => request.reject(new Error("worker-failed")));
      pending.clear();
    };
  }
  return new Promise<T>((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
    worker!.postMessage({ id, job });
  });
}

const GROUND_CELLS = 256;

type WithoutKey<T> = T extends unknown ? Omit<T, "key"> : never;
export type Question = WithoutKey<Exclude<CityJob, { type: "load" }>>;

export type CityLoad =
  | { status: "idle" | "loading" }
  | { status: "error"; reason: string }
  | { status: "ready"; key: string; data: CityData; elevation: string; rough: boolean };

/** Loads a place, cut to its border or to a circle; null means no place is wanted. */
export function useCity(spot: Spot | null, sizeKm: number): { load: CityLoad; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const key = spot
    ? JSON.stringify([
        spot.lat.toFixed(5),
        spot.lon.toFixed(5),
        spot.area ?? "",
        spot.area ? 0 : sizeKm,
        attempt,
      ])
    : "";
  const [state, setState] = useState<{ key: string; load: CityLoad }>({
    key: "",
    load: { status: "idle" },
  });
  useEffect(() => {
    if (!key) return;
    const [lat, lon, area, km] = JSON.parse(key) as [string, string, string, number];
    let live = true;
    void (async () => {
      const at = { name: "", nameKm: "", lat: Number(lat), lon: Number(lon) };
      const { bounds, shape, rough } = await siteOf(area ? { ...at, area } : at, km);
      // Laser survey in the United States, the best worldwide radar elsewhere.
      const laser = sourceById("usgs3dep");
      const source = laser?.covers(bounds) ? "usgs3dep" : "copernicus";
      const grid = await loadHeightGrid(bounds, GROUND_CELLS, undefined, { source });
      if (!live) return;
      const data = await ask<CityData>({
        type: "load",
        key,
        bounds,
        shape,
        heights: grid.heights,
        size: grid.size,
        step: grid.meta?.resolutionM ?? 30,
      });
      if (!live) return;
      setState({
        key,
        load: {
          status: "ready",
          key,
          data,
          elevation: grid.meta?.label ?? "AWS Terrain Tiles",
          rough,
        },
      });
    })().catch(
      (error: Error) => live && setState({ key, load: { status: "error", reason: error.message } }),
    );
    return () => {
      live = false;
    };
  }, [key]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return {
    load: !key ? { status: "idle" } : state.key === key ? state.load : { status: "loading" },
    retry,
  };
}

/** Sliders rest this long before the sums start again. */
const REST_MS = 150;

/**
 * One analysis, redone when its question changes. The last answer for the same
 * city stays up while a new one is worked out; null when not wanted.
 */
export function useAnalysis<T>(load: CityLoad, job: Question | null): T | null {
  const key = load.status === "ready" ? load.key : "";
  const question = job && key ? JSON.stringify({ ...job, key }) : "";
  const [answer, setAnswer] = useState<{ key: string; type: string; value: T } | null>(null);
  const first = useRef(true);
  useEffect(() => {
    if (!question) return;
    let live = true;
    const timer = setTimeout(
      () => {
        const asked = JSON.parse(question) as CityJob;
        ask<T>(asked).then(
          (value) => live && setAnswer({ key: asked.key, type: asked.type, value }),
          () => undefined,
        );
      },
      first.current ? 0 : REST_MS,
    );
    first.current = false;
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [question]);
  return job && answer && answer.key === key && answer.type === job.type ? answer.value : null;
}
