<p align="center">
  <img src="https://github.com/im4tta/teetang.art/blob/main/public/assets/logo.png?raw=true" width="80" alt="Tee Tang Art">
</p>

<h1 align="center">Tee Tang Art — ទីតាំង</h1>

<p align="center">
  Design beautiful, printable map posters of any place on Earth.
  <br>
  <strong><a href="https://teetang.art">teetang.art</a></strong>
</p>

**Tee Tang Art** (ទីតាំង — "location" in Khmer) is a free, open-source web app for creating custom map posters. Pick any location, style the colors, add markers and routes, and export a print-ready poster. No sign-up, no watermarks, no nonsense.

## Features

- 🗺️ **Any place on Earth** — search by name or drop a pin anywhere
- 🎨 **Custom styles** — full color control over land, water, roads, and labels
- 📍 **Markers & routes** — annotate your map with custom pins and paths
- 🖨️ **Print-ready export** — high-resolution output ready for print or framing
- 🏔️ **3D relief maps** — any country, province or city cut out along its border, as a picture or a 3D print (`/relief`), with your own colours, light and nameplate, Cambodia's provinces and the world's countries raised by their figures, several places joined, cut into a puzzle or compared side by side, and its own Studio for smoothing and engraving (`/relief/studio`)
- 🏙️ **City Layers** — any district or commune cut to its border and pulled apart into terrain, rain, streets, greenery, places and buildings (`/city`), with rain puddles, main routes, open views, shade and a 15-minute walk, two places side by side, a poster, a video and one 3D-print plate per layer. Trees are found in the 1 m canopy-height map (roofs left out) and joined with the ones people mapped. Borders of Cambodia are built by `scripts/generate-city-areas.py`; 51 well-known districts are made ready beforehand by `scripts/generate-city-packs.mjs` (`public/cities`), so they open with one request
- 🏪 **Shop directions** — a 2D or 3D map from a landmark to your shop (`/shop`), with a preview that flies, drives or walks it in Street View under the live sky, past 3D houses and landmarks modelled from photos, a route you can drag or draw, that ride saved as a Full HD or 4K video, a share link and a printable card with a QR code
- 🏘️ **Town Studio** — any round piece of the map, 500 m to 2 km around a point, drawn as a plan and then built in 3D (`/town`): turn it, measure it, resize, recolour, move or remove buildings, add houses, towers, trees, roads and five kinds of bridge, see it now and as planned, by day or night, show it with a flight and moving cars or save that as a video, share the plan as a link, and keep your towns on your device; the planned Cambodia-Korea Friendship Bridge is there to look at
- 📌 **Area map** — a project with the main places in 1 to 5 km around it (`/area`): malls, hospitals, schools, embassies and landmarks found by themselves, with distance rings, your logos and headline, drawn as a lotus whose petals are the places, as a romdoul with three groups of places, as a city of light at dusk, as a krama for shops with a QR code for directions, or as a classic map, and saved as a square picture
- 🎨 **Design Studio** — your own map picture from a template or an empty page: words, photos, shapes, icons, your own fonts, a real map, the places nearby and a QR code, with layers and undo, saved as PNG, JPG or PDF (`/design`)
- 🧭 **North** — a compass on every 3D map that turns with it (tap for north up), and an optional north arrow in saved pictures and posters
- 🗝️ **Legends** — beside every map, listing only what it shows, with one switch to hide them all
- 🔗 **Share links** — every design has a `teetang.art/create?…` link (and QR code) that reopens it
- 💾 **Autosave** — your poster is kept in the browser and restored on your next visit
- 📱 **PWA** — installable on desktop and mobile, works offline
- 🔒 **No account required** — no sign-up, no watermarks, fully free

## Quick Start

```bash
npm install
npm run dev        # starts dev server at localhost:5173
npm run build      # production build
```

### Before you open a pull request

```bash
npm run typecheck    # types, and unused names
npm run lint         # code rules
npm run unused       # files, exports and packages nobody uses
npm run test:mobile  # the app on phone-sized screens
```

### Where things are

| Folder           | What it holds                                                                        |
| ---------------- | ------------------------------------------------------------------------------------ |
| `src/pages`      | One file per page                                                                    |
| `src/features`   | The 3D tools: `plate`, `relief`, `city`, `studio`, and the shared legend and compass |
| `src/components` | The poster editor and the home page                                                  |
| `src/services`   | Maps, themes, layouts, export and sharing for posters                                |
| `src/context`    | Shared state, and every text in English and Khmer (`i18n`)                           |
| `api`            | Small server functions that pass on map data                                         |
| `scripts`        | Makes the data files and icons in `public`; each file says how to run it             |
| `tests/e2e`      | Browser tests                                                                        |

## Contributing

Pull requests are welcome! Please open an issue first to discuss larger changes. Make sure the checks above pass before submitting.

## License

MIT — see [LICENSE](./LICENSE). Free to use, modify, and distribute.

<p align="center"><em>Built with love from Cambodia</em> ❤️</p>
