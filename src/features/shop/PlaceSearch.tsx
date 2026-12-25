import { useState } from "react";
import { useI18n } from "@/context/i18n/context";
import { useLocationAutocomplete } from "@/hooks/useLocationAutocomplete";
import { plusCodeSpot, readPlusCode } from "./plusCode";
import { parseSpot, type Spot } from "./shopLink";

/** A search box that also takes coordinates, Plus Codes and Google Maps links. */
export default function PlaceSearch({
  label,
  near,
  onFound,
}: {
  label: string;
  /** Where a short Plus Code without a town is looked for. */
  near?: Spot | null;
  onFound: (spot: Spot, name?: string) => void;
}) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const plus = readPlusCode(text);
  const town = plus && !plus.whole ? plus.town : "";
  const isLink = !plus && /^https?:/i.test(text.trim());
  const coordinates = parseSpot(text);
  const { locationSuggestions, isLocationSearching } = useLocationAutocomplete(
    plus ? town : text,
    focused && !coordinates && !isLink,
  );
  const [found] = locationSuggestions;
  const around = town ? found && { lat: Number(found.lat), lon: Number(found.lon) } : near;
  const typed = plus
    ? // A whole code needs no town, so that any will do.
      plus.whole || around
      ? plusCodeSpot(plus, around ?? { lat: 0, lon: 0 })
      : null
    : coordinates;
  const choose = (spot: Spot, name?: string) => {
    onFound(spot, name);
    setText("");
  };

  return (
    <div className="shop-search">
      <input
        type="search"
        aria-label={label}
        placeholder={t("shop.search")}
        value={text}
        onChange={(event) => {
          const spot = parseSpot(event.target.value);
          if (spot && /^https?:/i.test(event.target.value.trim())) choose(spot);
          else setText(event.target.value);
        }}
        onKeyDown={(event) => event.key === "Enter" && typed && choose(typed)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
      {plus && !typed && !isLocationSearching && (
        <p className="shop-hint">{t(town ? "shop.plusLooking" : "shop.plusTown")}</p>
      )}
      {isLink && <p className="shop-hint">{t("shop.shortLink")}</p>}
      {(typed || isLocationSearching || locationSuggestions.length > 0) && (
        // Kept open while an answer is pressed.
        <ul className="shop-results" onMouseDown={(event) => event.preventDefault()}>
          {typed && (
            <li>
              <button type="button" onClick={() => choose(typed)}>
                {t("shop.usePoint")} {plus && `${plus.code} · `}
                {Number(typed.lat.toFixed(6))}, {Number(typed.lon.toFixed(6))}
                {town && found && ` · ${found.label}`}
              </button>
            </li>
          )}
          {isLocationSearching && <li className="shop-hint">{t("location.searching")}</li>}
          {!plus &&
            locationSuggestions.map(({ lat, lon, label }) => (
              <li key={`${lat},${lon}`}>
                <button
                  type="button"
                  onClick={() => choose({ lat: Number(lat), lon: Number(lon) }, label)}
                >
                  {label}
                </button>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
