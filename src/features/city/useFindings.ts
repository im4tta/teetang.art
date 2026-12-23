import { useMemo } from "react";
import type { CitySettings } from "./citySettings";
import type { Findings } from "./paint";
import type { Openness, Rain, Routes, Shade, Walk } from "./types";
import { useAnalysis, type CityLoad } from "./useCity";
import { walkStart } from "./paint";

/** Works out what the chosen layers need, and what the comparison table needs. */
export function useFindings(load: CityLoad, settings: CitySettings, comparing: boolean): Findings {
  const { layers, streets, space, buildings, mm, hour, month } = settings;
  const shows = (id: CitySettings["layers"][number]) => layers.includes(id);
  const wantsRain = comparing || shows("rain") || (shows("buildings") && buildings === "rain");
  const wantsShade =
    comparing || (shows("space") && space === "shade") || (shows("streets") && streets === "shade");
  const [u, v] =
    load.status === "ready" ? walkStart(load.data.shape, settings.walk) : settings.walk;
  const rain = useAnalysis<Rain>(load, wantsRain ? { type: "rain", mm } : null);
  const open = useAnalysis<Openness>(
    load,
    shows("space") && space !== "shade" ? { type: "open" } : null,
  );
  const shade = useAnalysis<Shade>(load, wantsShade ? { type: "shade", hour, month } : null);
  const routes = useAnalysis<Routes>(
    load,
    shows("streets") && streets === "routes" ? { type: "routes" } : null,
  );
  const walk = useAnalysis<Walk>(
    load,
    shows("streets") && streets === "walk" ? { type: "walk", u, v } : null,
  );
  return useMemo(() => ({ rain, open, shade, routes, walk }), [rain, open, shade, routes, walk]);
}
