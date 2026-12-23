import { useId, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, MapPin, Search } from "lucide-react";
import { useI18n } from "@/context/i18n/words";
import { cityPath } from "@/features/city/citySettings";
import { FAMOUS, famousLike, spotOfFamous, type Famous } from "@/features/city/famous";
import type { Found } from "@/features/city/findSpots";

/** One tap away, a city from each part of the world. */
const STARTERS = ["R9597", "R1759477", "R7340060", "R51800", "R19910172", "KH-1202"];

/** "Type your city": the famous ones as you type, anywhere else in the world on Enter. */
export default function CitySearch() {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const id = useId();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Found[] | "searching" | "none" | "failed" | null>(null);
  const text = query.trim();
  const near = famousLike(text);
  const named = (en: string, km: string) => (lang === "km" ? km : en);
  const cityOf = (place: Famous) => named(place.city, place.cityKm);

  const searchWorld = async () => {
    setFound("searching");
    try {
      const { findSpots } = await import("@/features/city/findSpots");
      const all = await findSpots(text, t);
      setFound(all.length ? all : "none");
    } catch {
      setFound("failed");
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (text.length < 2 || found === "searching") return;
    // A famous city typed out in full opens at once.
    const [whole] = famousLike(text, 1, true);
    if (whole) navigate(cityPath(spotOfFamous(whole)));
    else void searchWorld();
  };

  return (
    <div className="home-search">
      <form className="home-search__box" role="search" onSubmit={submit}>
        <Search size={22} aria-hidden="true" />
        <input
          type="search"
          className="home-search__field"
          enterKeyHint="go"
          autoComplete="off"
          aria-label={t("home.search.label")}
          aria-controls={id}
          placeholder={t("home.search.label")}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setFound(null);
          }}
        />
        <button
          type="submit"
          className="home-search__go"
          aria-label={t("home.search.go")}
          disabled={found === "searching"}
        >
          <span>{t("home.search.go")}</span>
          <ArrowRight size={20} aria-hidden="true" />
        </button>
      </form>
      <div id={id} aria-live="polite">
        {text && (
          <ul className="home-search__found">
            {!Array.isArray(found) &&
              near.map((place) => (
                <li key={place.area}>
                  <Link to={cityPath(spotOfFamous(place))}>
                    <MapPin size={18} aria-hidden="true" />
                    <strong>{cityOf(place)}</strong>
                    <span>{named(place.name, place.nameKm)}</span>
                  </Link>
                </li>
              ))}
            {Array.isArray(found) &&
              found.map(({ spot, detail }, k) => (
                <li key={k}>
                  <Link to={cityPath(spot)}>
                    <MapPin size={18} aria-hidden="true" />
                    <strong>{named(spot.name, spot.nameKm)}</strong>
                    <span>{detail}</span>
                  </Link>
                </li>
              ))}
            {(found === "none" || found === "failed") && (
              <li className="home-search__note">{t(`city.pick.${found}`)}</li>
            )}
            {found === "searching" && (
              <li className="home-search__note">
                <span className="home-search__spinner" aria-hidden="true" />{" "}
                {t("home.search.searching")}
              </li>
            )}
            {found === null && text.length > 1 && (
              <li>
                <button type="button" onClick={() => void searchWorld()}>
                  <Search size={18} aria-hidden="true" />
                  <span>{t("home.search.world").replace("{name}", text)}</span>
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
      <div className="home-search__try">
        <span>{t("home.search.try")}</span>
        {STARTERS.map((area) => FAMOUS.find((place) => place.area === area)!).map((place) => (
          <Link key={place.area} to={cityPath(spotOfFamous(place))}>
            {cityOf(place)}
          </Link>
        ))}
      </div>
    </div>
  );
}
