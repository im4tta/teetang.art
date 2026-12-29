import { lazy, Suspense, type ReactNode } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Analytics } from "@vercel/analytics/react";
import HomePage from "@/pages/HomePage";
import { loadEditorPage } from "@/pages/editorLoader";
import { loadCityPage } from "@/pages/cityLoader";
import { loadPlatePage } from "@/pages/plateLoader";

const EditorPage = lazy(loadEditorPage);
const PlatePage = lazy(loadPlatePage);
const StudioPage = lazy(() => import("@/pages/StudioPage"));
const CityPage = lazy(loadCityPage);
const ReliefPage = lazy(() => import("@/pages/ReliefPage"));
const ReliefStudioPage = lazy(() => import("@/pages/ReliefStudioPage"));
const ShopPage = lazy(() => import("@/pages/ShopPage"));
const TownPage = lazy(() => import("@/pages/TownPage"));
const AreaPage = lazy(() => import("@/pages/AreaPage"));
const DesignPage = lazy(() => import("@/pages/DesignPage"));
const TranslationsPage = lazy(() => import("@/pages/TranslationsPage"));

function RouteLoadingFallback({ label = "Opening the editor…" }: { label?: string }) {
  return (
    <main className="route-loading" role="status" aria-live="polite" aria-busy="true">
      <span className="route-loading__spinner" aria-hidden="true" />
      <span>{label}</span>
    </main>
  );
}

/** A page fetched when it is first asked for. */
const opening = (page: ReactNode, label?: string) => (
  <Suspense fallback={<RouteLoadingFallback label={label} />}>{page}</Suspense>
);

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/create" element={opening(<EditorPage />)} />
        <Route path="/plate" element={opening(<PlatePage />, "Opening the 3D plate…")} />
        <Route
          path="/plate/embed"
          element={opening(<PlatePage embed />, "Opening the 3D plate…")}
        />
        <Route path="/plate/studio" element={opening(<StudioPage />, "Opening the STL Studio…")} />
        <Route path="/city" element={opening(<CityPage />, "Opening City Layers…")} />
        <Route path="/relief" element={opening(<ReliefPage />, "Opening the relief map…")} />
        <Route
          path="/relief/studio"
          element={opening(<ReliefStudioPage />, "Opening the relief Studio…")}
        />
        <Route path="/shop" element={opening(<ShopPage />, "Opening…")} />
        <Route path="/town" element={opening(<TownPage />, "Opening…")} />
        <Route path="/area" element={opening(<AreaPage />, "Opening…")} />
        <Route path="/design" element={opening(<DesignPage />, "Opening…")} />
        <Route path="/translations" element={opening(<TranslationsPage />, "Opening…")} />
      </Routes>
      <Analytics />
    </BrowserRouter>
  );
}
