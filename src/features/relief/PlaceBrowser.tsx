import { useMemo, useState } from "react";
import { ArrowLeft, ChevronRight, LocateFixed, X } from "lucide-react";
import { useI18n } from "@/context/i18n/context";
import PlateSheet from "../plate/components/PlateSheet";
import { MOST_PLACES } from "./arrange";
import { isCountry, isGroup, placeAt, type ReliefPlace } from "./places";
import { flagUrl } from "./poster";
import ReliefSearch from "./ReliefSearch";
import { REGIONS_KM } from "./reliefSettings";
import { usePlaces } from "./usePlaceNames";

/**
 * Every place that ships with the app, to look through: countries, then their
 * provinces. A name opens one place; ticks gather several for one map.
 */
export default function PlaceBrowser({
  current,
  others,
  gathering = false,
  onSelect,
  onClose,
}: {
  current: string;
  others: string;
  /** Opened to add places: what is on the map starts out ticked. */
  gathering?: boolean;
  onSelect: (ids: string[]) => void;
  onClose: () => void;
}) {
  const { t, lang } = useI18n();
  const { places, placeOf } = usePlaces();
  const [ticked, setTicked] = useState<string[]>(() =>
    (gathering || others) && !isGroup(current)
      ? [current, ...others.split(",").filter(Boolean)]
      : [],
  );
  const [opened, setOpened] = useState<string | null>(null);
  const [locating, setLocating] = useState<"busy" | "failed" | null>(null);

  const { groups, regions } = useMemo(() => {
    const groups = new Map<string, ReliefPlace[]>();
    const regions = new Map<string, ReliefPlace[]>();
    for (const place of places) {
      if (place.members) continue;
      if (place.parent) {
        if (!regions.has(place.parent)) regions.set(place.parent, []);
        regions.get(place.parent)!.push(place);
        continue;
      }
      const map = isCountry(place) ? groups : regions;
      const key = isCountry(place) ? place.region! : place.country;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(place);
    }
    // The site is Cambodian: its own part of the world comes first.
    const sorted = [...groups].sort(
      ([a], [b]) =>
        Number(b === "Southeast Asia") - Number(a === "Southeast Asia") || a.localeCompare(b),
    );
    return { groups: sorted, regions };
  }, [places]);

  const name = (place: ReliefPlace) => (lang === "km" && place.nameKm) || place.name;
  const country = opened ? places.find((place) => place.id === opened) : null;
  const currentParent = places.find((place) => place.id === current)?.parent;
  const choose = (id: string) => {
    onSelect([id]);
    onClose();
  };
  const full = ticked.length >= MOST_PLACES;
  const tick = (id: string) =>
    setTicked((list) =>
      list.includes(id)
        ? list.filter((other) => other !== id)
        : list.length < MOST_PLACES
          ? [...list, id]
          : list,
    );
  /** The box in front of a place's name. */
  const box = (place: ReliefPlace) => (
    <label className="relief-tick">
      <input
        type="checkbox"
        checked={ticked.includes(place.id)}
        disabled={full && !ticked.includes(place.id)}
        aria-label={t("relief.set.tick").replace("{name}", name(place))}
        onChange={() => tick(place.id)}
      />
    </label>
  );

  const locate = () => {
    setLocating("busy");
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const id = await placeAt(coords.latitude, coords.longitude);
          if (id) choose(id);
          else setLocating("failed");
        } catch {
          setLocating("failed");
        }
      },
      () => setLocating("failed"),
      { timeout: 15_000, maximumAge: 600_000 },
    );
  };

  const item = (place: ReliefPlace, text = name(place)) => (
    <button
      type="button"
      className="relief-place"
      aria-current={place.id === current ? "true" : undefined}
      onClick={() => choose(place.id)}
    >
      {text}
    </button>
  );

  return (
    <PlateSheet title={t("relief.places")} onClose={onClose}>
      <ReliefSearch
        onSelect={(id) => {
          if (!ticked.length || isGroup(id)) choose(id);
          else if (!ticked.includes(id)) tick(id);
        }}
      />
      <p className="plate-note">
        {t("relief.set.tickHint").replace("{most}", String(MOST_PLACES))}
      </p>
      {country ? (
        <section className="relief-places">
          <button
            type="button"
            className="relief-places__back"
            onClick={() =>
              setOpened(country.countryCode === "KH" && !isCountry(country) ? "KH" : null)
            }
          >
            <ArrowLeft size={18} aria-hidden="true" />{" "}
            {t(isCountry(country) ? "relief.allCountries" : "relief.allProvinces")}
          </button>
          <ul>
            <li className="relief-places__whole relief-row">
              {box(country)}
              {item(country, t("relief.wholeCountry").replace("{name}", name(country)))}
            </li>
            {(regions.get(isCountry(country) ? country.name : country.id) ?? []).map((place) => (
              <li key={place.id} className="relief-row">
                {box(place)}
                {regions.has(place.id) ? (
                  <button
                    type="button"
                    className="relief-place"
                    aria-current={
                      place.id === current || currentParent === place.id ? "true" : undefined
                    }
                    onClick={() => setOpened(place.id)}
                  >
                    <span>{name(place)}</span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                ) : (
                  item(place)
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <>
          {"geolocation" in navigator && (
            <>
              <button
                type="button"
                className="plate-btn plate-btn--soft"
                disabled={locating === "busy"}
                onClick={locate}
              >
                {locating === "busy" ? (
                  <span className="plate-spinner" aria-hidden="true" />
                ) : (
                  <LocateFixed size={18} aria-hidden="true" />
                )}
                {t("relief.locate")}
              </button>
              <p className="plate-note" role={locating === "failed" ? "alert" : undefined}>
                {t(locating === "failed" ? "relief.locateFailed" : "relief.locateHint")}
              </p>
            </>
          )}
          <section className="relief-places">
            <h3>{t("relief.world")}</h3>
            <ul>
              {places
                .filter((place) => place.members)
                .map((place) => (
                  <li key={place.id}>{item(place)}</li>
                ))}
            </ul>
          </section>
          {groups.map(([region, countries]) => (
            <section key={region} className="relief-places">
              <h3>{(lang === "km" && REGIONS_KM[region]) || region}</h3>
              <ul>
                {countries.map((place) => {
                  const flag = flagUrl(place.countryCode);
                  const inside = regions.get(place.name)?.length ?? 0;
                  return (
                    <li key={place.id} className="relief-row">
                      {box(place)}
                      <button
                        type="button"
                        className="relief-place"
                        aria-current={
                          place.id === current || current.startsWith(`${place.id}-`)
                            ? "true"
                            : undefined
                        }
                        onClick={() => (inside > 1 ? setOpened(place.id) : choose(place.id))}
                      >
                        {flag && <img src={flag} alt="" width={24} height={18} loading="lazy" />}
                        <span>{name(place)}</span>
                        {inside > 1 && <ChevronRight size={16} aria-hidden="true" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </>
      )}
      {ticked.length > 0 && (
        <div className="relief-gather">
          <ul aria-label={t("relief.set")}>
            {ticked.map((id) => {
              const place = placeOf(id);
              const text = place ? name(place) : id;
              return (
                <li key={id}>
                  <button
                    type="button"
                    className="plate-chip"
                    aria-label={t("relief.set.remove").replace("{name}", text)}
                    onClick={() => tick(id)}
                  >
                    {text} <X size={14} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            className="plate-btn plate-btn--primary"
            onClick={() => {
              onSelect(ticked);
              onClose();
            }}
          >
            {ticked.length > 1
              ? t("relief.set.show").replace("{count}", String(ticked.length))
              : t("relief.set.showOne")}
          </button>
        </div>
      )}
    </PlateSheet>
  );
}
