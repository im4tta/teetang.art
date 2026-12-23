import { useEffect, useId, useState, type FormEvent } from "react";
import { ArrowRight, Search } from "lucide-react";
import { useI18n } from "@/context/i18n/context";
import { searchLocations } from "@/services/container";
import { loadPlaces, searchOsmPlaces, type ReliefPlace } from "../relief/places";
import { loadAreas, provinceOf, spotFound, spotOf, widthOf, widthOfArea } from "./areas";
import { MOST_KM, type Spot } from "./citySettings";

type Areas = Awaited<ReturnType<typeof loadAreas>>;
interface Found {
  spot: Spot;
  detail: string;
}
/** Fine enough for a neighbourhood's streets. */
const DETAIL = 0.00005;

/** Province, district and commune in Cambodia, or a search anywhere else. */
export default function PlacePicker({
  spot,
  onPick,
}: {
  spot: Spot | null;
  onPick: (spot: Spot) => void;
}) {
  const { t, lang } = useI18n();
  const id = useId();
  const area = spot?.area?.startsWith("KH-") ? spot.area : "";
  const [provinces, setProvinces] = useState<ReliefPlace[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [wanted, setWanted] = useState<string | null>(null);
  const [areas, setAreas] = useState<{ province: string; file: Areas } | null>(null);
  const [tooWide, setTooWide] = useState("");
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Found[] | "searching" | "none" | "failed" | null>(null);

  const province = chosen ?? (area ? provinceOf(area) : "");
  useEffect(() => {
    loadPlaces().then(
      (places) => setProvinces(places.filter(({ id }) => /^KH-\d{1,2}$/.test(id))),
      () => undefined,
    );
  }, []);
  useEffect(() => {
    if (!province) return;
    let live = true;
    loadAreas(province).then(
      (file) => live && setAreas({ province, file }),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [province]);

  const file = areas?.province === province ? areas.file : null;
  // The district the menus stand on: just chosen, or that of the place on screen.
  const district = wanted ?? (area && chosen === null ? `KH-${area.slice(3, 7)}` : "");
  const named = (en: string, km: string) => (lang === "km" ? km : en);
  const byName = <T,>(rows: T[], name: (row: T) => string) =>
    [...rows].sort((a, b) => name(a).localeCompare(name(b), lang));

  const pick = async (next: string) => {
    const spot = await spotOf(next);
    setChosen(null);
    setWanted(null);
    onPick(spot);
  };
  const pickDistrict = async (next: string) => {
    setTooWide("");
    setWanted(next || null);
    if (!next) return;
    const row = file?.districts.find(([id]) => id === next);
    if (!row) return;
    if ((await widthOfArea(next)) > MOST_KM) setTooWide(named(row[1], row[2]));
    else await pick(next);
  };

  const search = async (event: FormEvent) => {
    event.preventDefault();
    const text = query.trim();
    if (text.length < 2) return;
    setFound("searching");
    try {
      const bordered = (await searchOsmPlaces(text, undefined, DETAIL))
        .filter(({ rings }) => widthOf(rings) <= MOST_KM && widthOf(rings) >= 0.2)
        .map((place) => ({ spot: spotFound(place), detail: place.label }));
      const points = bordered.length
        ? []
        : (await searchLocations(text, 4)).map((place) => ({
            spot: {
              name: place.shortLabel,
              nameKm: place.nameKm ?? place.shortLabel,
              lat: place.lat,
              lon: place.lon,
            },
            detail: t("city.pick.noBorder"),
          }));
      const all = [...bordered, ...points];
      setFound(all.length ? all : "none");
    } catch {
      setFound("failed");
    }
  };

  return (
    <div className="city-picker">
      <div className="city-picker__menus">
        <label>
          <span>{t("city.pick.province")}</span>
          <select
            className="plate-input"
            value={province}
            onChange={(event) => {
              setChosen(event.target.value);
              setWanted(null);
              setTooWide("");
            }}
          >
            <option value="">{t("city.pick.choose")}</option>
            {byName(provinces, (p) => named(p.name, p.nameKm ?? p.name)).map((p) => (
              <option key={p.id} value={p.id.slice(3)}>
                {named(p.name, p.nameKm ?? p.name)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>{t("city.pick.district")}</span>
          <select
            className="plate-input"
            value={district}
            disabled={!file}
            onChange={(event) => void pickDistrict(event.target.value)}
          >
            <option value="">{t("city.pick.choose")}</option>
            {byName(file?.districts ?? [], (row) => named(row[1], row[2])).map(([id, en, km]) => (
              <option key={id} value={id}>
                {named(en, km)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>{t("city.pick.commune")}</span>
          <select
            className="plate-input"
            value={area.length === 9 && district === `KH-${area.slice(3, 7)}` ? area : ""}
            disabled={!file || !district}
            onChange={(event) =>
              void (event.target.value ? pick(event.target.value) : pickDistrict(district))
            }
          >
            <option value="">{t(tooWide ? "city.pick.choose" : "city.pick.whole")}</option>
            {byName(
              (file?.communes ?? []).filter((row) => row[1] === district),
              (row) => named(row[2], row[3]),
            ).map(([id, , en, km]) => (
              <option key={id} value={id}>
                {named(en, km)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {tooWide && (
        <p className="plate-note" role="status">
          {t("city.pick.wide").replace("{name}", tooWide)}
        </p>
      )}
      <form className="city-search" role="search" onSubmit={search}>
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          aria-label={t("city.pick.search")}
          placeholder={t("city.pick.search")}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setFound(null);
          }}
        />
        <button type="submit" aria-label={t("city.pick.go")} disabled={found === "searching"}>
          {found === "searching" ? (
            <span className="plate-spinner" aria-hidden="true" />
          ) : (
            <ArrowRight size={18} aria-hidden="true" />
          )}
        </button>
      </form>
      <div aria-live="polite">
        {(found === "none" || found === "failed") && (
          <p className="plate-note">{t(`city.pick.${found}`)}</p>
        )}
        {Array.isArray(found) && (
          <ul className="city-found" id={id}>
            {found.map(({ spot: place, detail }, k) => (
              <li key={k}>
                <button
                  type="button"
                  onClick={() => {
                    onPick(place);
                    setChosen(null);
                    setWanted(null);
                    setTooWide("");
                    setFound(null);
                    setQuery("");
                  }}
                >
                  <strong>{named(place.name, place.nameKm)}</strong>
                  <span>{detail}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
