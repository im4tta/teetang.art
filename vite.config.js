import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import fs from "node:fs";

const packageJson = JSON.parse(
  fs.readFileSync(path.resolve(import.meta.dirname, "package.json"), "utf8"),
);
const appVersion = String(packageJson.version ?? "0.0.0");
const MAPLIBRE_DEP_PACKAGES = new Set([
  "earcut",
  "gl-matrix",
  "kdbush",
  "murmurhash-js",
  "pbf",
  "potpack",
  "quickselect",
  "supercluster",
  "tinyqueue",
]);

const VENDOR_REACT_PACKAGES = new Set([
  "react",
  "react-dom",
  "scheduler",
  "react-router",
  "react-router-dom",
]);

function getPackageName(id) {
  const nodeModulesMatch = id.match(/[\\/]node_modules[\\/](.*)$/);
  if (!nodeModulesMatch || !nodeModulesMatch[1]) return null;

  const modulePath = nodeModulesMatch[1];
  const parts = modulePath.split(/[\\/]/);
  if (parts.length === 0) return null;

  if (parts[0].startsWith("@") && parts.length > 1) {
    return `${parts[0]}/${parts[1]}`;
  }

  return parts[0];
}

const baseConfig = {
  plugins: [react(), rasterApi()],
  define: {
    "import.meta.env.VITE_APP_VERSION": JSON.stringify(appVersion),
  },
  // Module workers can load code on demand. Without this the elevation worker
  // is one file with geotiff.js inside, downloaded by everyone, even though
  // only the opt-in elevation sources need it.
  worker: { format: "es" },
  build: {
    // maplibre-gl is distributed as a large prebundled module and remains a
    // single chunk even with manual chunking.
    chunkSizeWarningLimit: 1100,
    rolldownOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          const packageName = getPackageName(id);

          if (packageName === "maplibre-gl") {
            return "vendor-maplibre-core";
          }

          if (
            packageName?.startsWith("@maplibre/") ||
            packageName?.startsWith("@mapbox/") ||
            MAPLIBRE_DEP_PACKAGES.has(packageName)
          ) {
            return "vendor-maplibre-deps";
          }

          // Only the 3D plate page uses three.js.
          if (packageName === "three") {
            return "vendor-three";
          }

          // Everything both the home page and the editor need, cached together.
          if (VENDOR_REACT_PACKAGES.has(packageName)) {
            return "vendor-react";
          }
        },
      },
    },
  },
  resolve: {
    alias: [
      { find: "@", replacement: path.resolve(import.meta.dirname, "src") },
      // react-router's package exports point at its development build, which
      // keeps dev-only checks and warnings in the production bundle.
      {
        find: /^react-router$/,
        replacement: path.resolve(
          import.meta.dirname,
          "node_modules/react-router/dist/production/index.mjs",
        ),
      },
    ],
  },
};

/**
 * Dev/preview stand-in for the `api/carto` edge function: CARTO raster tiles
 * are requested on the app's own origin so CARTO_API_KEY stays server-side.
 */
function cartoProxy(apiKey) {
  return {
    "/api/carto": {
      target: "https://a.basemaps.cartocdn.com",
      changeOrigin: true,
      rewrite: (requestPath) =>
        `${requestPath.replace(/^\/api\/carto/, "")}?key=${encodeURIComponent(apiKey ?? "")}`,
    },
  };
}

/**
 * Dev/preview stand-in for the `api/dem` edge function, which forwards byte
 * ranges of the Copernicus elevation tiles from the same origin.
 */
function demProxy() {
  return {
    "/api/dem": {
      target: "https://copernicus-dem-30m.s3.amazonaws.com",
      changeOrigin: true,
      rewrite: (requestPath) => {
        const tile = new URL(requestPath, "http://localhost").searchParams.get("tile") ?? "";
        const match = /^([NS]\d{2})([EW]\d{3})$/.exec(tile);
        if (!match) return "/invalid";
        const name = `Copernicus_DSM_COG_10_${match[1]}_00_${match[2]}_00_DEM`;
        return `/${name}/${name}.tif`;
      },
    },
  };
}

/** Dev/preview stand-in for the `api/raster` edge function: runs the function itself. */
function rasterApi() {
  const attach = ({ middlewares }) => {
    middlewares.use("/api/raster", async (request, response) => {
      try {
        const { default: handler } = await import("./api/raster.ts");
        const answer = await handler(
          new Request(new URL(request.originalUrl, "http://localhost"), {
            headers: request.headers.range ? { Range: request.headers.range } : {},
          }),
        );
        response.writeHead(answer.status, Object.fromEntries(answer.headers));
        response.end(Buffer.from(await answer.arrayBuffer()));
      } catch {
        response.writeHead(502).end();
      }
    });
  };
  return { name: "raster-api", configureServer: attach, configurePreviewServer: attach };
}

export default defineConfig(({ mode }) => {
  const proxy = {
    ...cartoProxy(loadEnv(mode, process.cwd(), "").CARTO_API_KEY),
    ...demProxy(),
  };

  return {
    ...baseConfig,
    server: { proxy },
    preview: { proxy },
  };
});
