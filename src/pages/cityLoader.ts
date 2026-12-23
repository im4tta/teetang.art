/** The City Layers page, loaded once and shared by the route and any early preload. */
import { onSlowConnection } from "@/pages/plateLoader";

let page: Promise<typeof import("@/pages/CityPage")> | null = null;

export function loadCityPage() {
  page ??= import("@/pages/CityPage").catch((error) => {
    page = null;
    throw error;
  });
  return page;
}

/** Starts the download when someone reaches for the search or a link to it. */
export function preloadCityPage() {
  if (!onSlowConnection()) void loadCityPage().catch(() => undefined);
}
