/** Choosing the place and size of a town on the map, and the towns made before. */
import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Bridge, Building2, Trash2 } from "lucide-react";
import { useI18n } from "@/context/i18n/context";
import PlaceSearch from "@/features/shop/PlaceSearch";
import { latinNames, STYLE_URL } from "@/features/shop/ShopMap";
import { CITIES, fitRadius, LEAST, MOST, STEP, type SavedTown, type Spot } from "./plan";
import { PROJECTS, type Project } from "./projects";

export interface Choice extends Spot {
  radius: number;
  name: string;
}

const metresText = (metres: number) =>
  metres < 1000 ? `${metres} m` : `${Number((metres / 1000).toFixed(2))} km`;

/** The spot some metres east and north of another. */
const beside = ({ lat, lon }: Spot, east: number, north: number): [number, number] => [
  lon + east / (111_320 * Math.cos((lat * Math.PI) / 180)),
  lat + north / 110_574,
];

function drawing(choice: Choice): GeoJSON.FeatureCollection {
  const ring = Array.from({ length: 97 }, (_, i) => {
    const turn = (i / 48) * Math.PI;
    return beside(choice, Math.cos(turn) * choice.radius, Math.sin(turn) * choice.radius);
  });
  return {
    type: "FeatureCollection",
    features: [
      { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } },
      {
        type: "Feature",
        properties: {},
        geometry: {
          type: "LineString",
          coordinates: [[choice.lon, choice.lat], beside(choice, choice.radius, 0)],
        },
      },
    ],
  };
}

function RoundMap({ choice, onChoice }: { choice: Choice; onChoice: (choice: Choice) => void }) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const now = useRef({ choice, onChoice });
  const map = useRef<maplibregl.Map | null>(null);
  const pins = useRef<{ middle: maplibregl.Marker; edge: maplibregl.Marker } | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    now.current = { choice, onChoice };
  });

  useEffect(() => {
    const { lon, lat } = now.current.choice;
    const made = new maplibregl.Map({
      container: box.current!,
      style: STYLE_URL,
      center: [lon, lat],
      zoom: 13,
      pitchWithRotate: false,
      dragRotate: false,
      attributionControl: { compact: true },
    });
    made.touchZoomRotate.disableRotation();
    map.current = made;
    const pin = (name: string) => {
      const element = document.createElement("div");
      element.className = name;
      return new maplibregl.Marker({ element, draggable: true }).setLngLat([lon, lat]).addTo(made);
    };
    const [middle, edge] = [pin("town-pin"), pin("town-size")];
    pins.current = { middle, edge };
    const move = ({ lng, lat }: maplibregl.LngLat) =>
      now.current.onChoice({ ...now.current.choice, lon: lng, lat, name: "" });
    middle.on("drag", () => move(middle.getLngLat()));
    edge.on("drag", () => {
      const { choice, onChoice } = now.current;
      const metres = edge.getLngLat().distanceTo(new maplibregl.LngLat(choice.lon, choice.lat));
      onChoice({ ...choice, radius: fitRadius(metres) });
    });
    made.on("click", (event) => move(event.lngLat));
    made.once("style.load", () => {
      latinNames(made);
      made.addSource("town", { type: "geojson", data: drawing(now.current.choice) });
      made.addLayer({
        id: "town-fill",
        type: "fill",
        source: "town",
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "fill-color": "#1f5fd0", "fill-opacity": 0.2 },
      });
      made.addLayer({
        id: "town-edge",
        type: "line",
        source: "town",
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "line-color": "#1f5fd0", "line-width": 2.5 },
      });
      made.addLayer({
        id: "town-radius",
        type: "line",
        source: "town",
        filter: ["==", ["geometry-type"], "LineString"],
        paint: { "line-color": "#1f5fd0", "line-width": 2, "line-dasharray": [2, 2] },
      });
      setReady(true);
    });
    return () => {
      map.current = null;
      made.remove();
    };
  }, []);

  useEffect(() => {
    const { middle, edge } = pins.current!;
    middle.setLngLat([choice.lon, choice.lat]);
    edge.setLngLat(beside(choice, choice.radius, 0));
    edge.getElement().textContent = metresText(choice.radius);
    middle.getElement().setAttribute("aria-label", t("town.middle"));
    edge.getElement().setAttribute("aria-label", t("town.size"));
    if (ready)
      (map.current?.getSource("town") as maplibregl.GeoJSONSource | undefined)?.setData(
        drawing(choice),
      );
  }, [choice, ready, t]);

  // The whole circle is brought into view when the place or the size was chosen beside the map.
  const { lat, lon, radius } = choice;
  useEffect(() => {
    const shown = map.current;
    if (!shown) return;
    const settle = window.setTimeout(() => {
      const bounds = new maplibregl.LngLatBounds(
        beside({ lat, lon }, -radius, -radius),
        beside({ lat, lon }, radius, radius),
      );
      shown.fitBounds(bounds, { padding: 40, duration: 500 });
    }, 250);
    return () => window.clearTimeout(settle);
  }, [lat, lon, radius]);

  return <div ref={box} className="town-map" data-ready={ready} />;
}

export default function TownPicker({
  choice,
  onChoice,
  towns,
  onBuild,
  onOpen,
  onDelete,
  onProject,
}: {
  choice: Choice;
  onChoice: (choice: Choice) => void;
  towns: SavedTown[];
  onBuild: () => void;
  onOpen: (town: SavedTown) => void;
  onDelete: (town: SavedTown) => void;
  onProject: (project: Project) => void;
}) {
  const { t, lang } = useI18n();
  return (
    <main className="town-pick">
      <section className="town-side">
        <div className="town-card">
          <div className="town-cities" role="group" aria-label={t("town.cities")}>
            {CITIES.map(({ key, name, lat, lon }) => (
              <button
                key={key}
                type="button"
                aria-pressed={choice.lat === lat && choice.lon === lon}
                onClick={() =>
                  onChoice({ ...choice, lat, lon, name: lang === "km" ? t(key) : name })
                }
              >
                {t(key)}
              </button>
            ))}
          </div>
          <PlaceSearch
            label={t("shop.search")}
            near={choice}
            onFound={(spot, name) =>
              onChoice({ ...choice, ...spot, name: name?.split(",")[0]?.slice(0, 60) ?? "" })
            }
          />
          <label className="town-size-field">
            <span>
              {t("town.howBig")} <b>{metresText(choice.radius)}</b>
            </span>
            <input
              type="range"
              min={LEAST}
              max={MOST}
              step={STEP}
              value={choice.radius}
              aria-valuetext={metresText(choice.radius)}
              onChange={(event) => onChoice({ ...choice, radius: Number(event.target.value) })}
            />
          </label>
          <button type="button" className="town-build" onClick={onBuild}>
            <Building2 size={20} /> {t("town.build")}
          </button>
          <p className="town-hint">{t("town.pickHint")}</p>
        </div>
        <h2>{t("town.projects")}</h2>
        <ul className="town-list town-projects">
          {PROJECTS.map((project) => (
            <li key={project.id} className="town-card">
              <button type="button" className="town-open" onClick={() => onProject(project)}>
                <i>
                  <Bridge size={26} />
                </i>
                <span className="town-project">
                  <strong>{lang === "km" ? project.nameKm : project.name}</strong>
                  <small>{t("town.projectHint")}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {towns.length > 0 && (
          <>
            <h2>{t("town.mine")}</h2>
            <ul className="town-list">
              {towns.map((town) => (
                <li key={town.id} className="town-card">
                  <button type="button" className="town-open" onClick={() => onOpen(town)}>
                    {town.picture ? (
                      <img src={town.picture} alt="" width={48} height={48} />
                    ) : (
                      <i />
                    )}
                    <span>
                      <strong>{town.name || t("town.unnamed")}</strong>
                      <small>
                        {new Date(town.made).toLocaleDateString(lang === "km" ? "km" : "en-GB", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                        , {metresText(town.radius)}
                        {town.approved && ` · ${t("town.approved")}`}
                      </small>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="town-round"
                    aria-label={`${t("town.delete")}: ${town.name || t("town.unnamed")}`}
                    onClick={() => onDelete(town)}
                  >
                    <Trash2 size={18} />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <section className="town-stage">
        <RoundMap choice={choice} onChoice={onChoice} />
      </section>
    </main>
  );
}
