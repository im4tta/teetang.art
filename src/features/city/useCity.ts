import { useCallback, useEffect, useRef, useState } from "react";
import { loadHeightGrid } from "../plate/elevation";
import { GROUND_CELLS, groundSource, siteOf } from "./areas";
import type { Spot } from "./citySettings";
import { isReady, packUrl } from "./famous";
import type { CityData, CityJob, Heights, Ready } from "./types";

let worker: Worker | null = null;
let nextId = 0;
/** Tells apart two loads of one place. */
let lastTurn = 0;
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

/** Null when the file is missing or the browser cannot open it; the sources still can. */
const openPack = (key: string, area: string) =>
  ask<Ready>({ type: "open-pack", key, url: packUrl(area) }).catch(() => null);

type WithoutKey<T> = T extends unknown ? Omit<T, "key"> : never;
export type Question = WithoutKey<Exclude<CityJob, { type: "load" | "ground" | "open-pack" }>>;

export type CityLoad =
  | { status: "idle" | "loading" }
  | { status: "error"; reason: string }
  | ({ status: "ready"; key: string } & Ready);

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
    const [lat, lon, area, km, attempt] = JSON.parse(key) as [
      string,
      string,
      string,
      number,
      number,
    ];
    let live = true;
    void (async () => {
      // Made ready beforehand, unless asked to try again: then straight from the sources.
      let ready = attempt === 0 && isReady(area) ? await openPack(key, area) : null;
      if (!live) return;
      if (!ready) {
        const at = { name: "", nameKm: "", lat: Number(lat), lon: Number(lon) };
        const { bounds, shape, rough } = await siteOf(area ? { ...at, area } : at, km);
        // Both at once: the ground from the page, all that stands on it from the worker.
        const turn = ++lastTurn;
        const ground = loadHeightGrid(bounds, GROUND_CELLS, undefined, {
          source: groundSource(bounds),
        });
        const send = (heights: Heights | null) =>
          ask<null>({ type: "ground", turn, ground: heights }).catch(() => null);
        const loading = ask<CityData>({ type: "load", key, turn, bounds, shape });
        ground.then(
          ({ heights, size, meta }) => send({ heights, size, step: meta?.resolutionM ?? 30 }),
          () => send(null),
        );
        const [data, grid] = await Promise.all([loading, ground]);
        ready = { data, elevation: grid.meta?.label ?? "AWS Terrain Tiles", rough };
      }
      if (live) setState({ key, load: { status: "ready", key, ...ready } });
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
        const asked = JSON.parse(question) as Question & { key: string };
        ask<T>(asked as CityJob).then(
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
