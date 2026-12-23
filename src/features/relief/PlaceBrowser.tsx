import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ChevronRight, LocateFixed } from "lucide-react";
import { useI18n } from "@/context/i18n/context";
import PlateSheet from "../plate/components/PlateSheet";
import { isCountry, loadPlaces, placeAt, type ReliefPlace } from "./places";
import { flagUrl } from "./poster";
import ReliefSearch from "./ReliefSearch";
import { REGIONS_KM } from "./reliefSettings";

/** Every place that ships with the app, to look through: countries, then their provinces. */
export default function PlaceBrowser({
  current,
  onSelect,
  onClose,
}: {
  current: string;
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const { t, lang } = useI18n();
  const [places, setPlaces] = useState<ReliefPlace[]>([]);
  const [opened, setOpened] = useState<string | null>(null);
  const [locating, setLocating] = useState<"busy" | "failed" | null>(null);

  useEffect(() => {
    loadPlaces().then(setPlaces, () => undefined);
  }, []);

  const { groups, regions } = useMemo(() => {
    const groups = new Map<string, ReliefPlace[]>();
    const regions = new Map<string, ReliefPlace[]>();
    for (const place of places) {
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
    onSelect(id);
    onClose();
  };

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
      <ReliefSearch onSelect={choose} />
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
            <li className="relief-places__whole">
              {item(country, t("relief.wholeCountry").replace("{name}", name(country)))}
            </li>
            {(regions.get(isCountry(country) ? country.name : country.id) ?? []).map((place) => (
              <li key={place.id}>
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
          {groups.map(([region, countries]) => (
            <section key={region} className="relief-places">
              <h3>{(lang === "km" && REGIONS_KM[region]) || region}</h3>
              <ul>
                {countries.map((place) => {
                  const flag = flagUrl(place.countryCode);
                  const inside = regions.get(place.name)?.length ?? 0;
                  return (
                    <li key={place.id}>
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
    </PlateSheet>
  );
}
