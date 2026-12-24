import { useState } from "react";
import { useI18n } from "@/context/i18n/context";
import { useLocationAutocomplete } from "@/hooks/useLocationAutocomplete";
import { parseSpot, type Spot } from "./shopLink";

/** A search box that also takes coordinates and Google Maps links. */
export default function PlaceSearch({
  label,
  onFound,
}: {
  label: string;
  onFound: (spot: Spot, name?: string) => void;
}) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const typed = parseSpot(text);
  const isLink = /^https?:/i.test(text.trim());
  const { locationSuggestions, isLocationSearching } = useLocationAutocomplete(
    text,
    focused && !typed && !isLink,
  );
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
      {isLink && <p className="shop-hint">{t("shop.shortLink")}</p>}
      {(typed || isLocationSearching || locationSuggestions.length > 0) && (
        // Kept open while an answer is pressed.
        <ul className="shop-results" onMouseDown={(event) => event.preventDefault()}>
          {typed && (
            <li>
              <button type="button" onClick={() => choose(typed)}>
                {t("shop.usePoint")} {typed.lat}, {typed.lon}
              </button>
            </li>
          )}
          {isLocationSearching && <li className="shop-hint">{t("location.searching")}</li>}
          {locationSuggestions.map((found) => (
            <li key={`${found.lat},${found.lon}`}>
              <button
                type="button"
                onClick={() =>
                  choose({ lat: Number(found.lat), lon: Number(found.lon) }, found.label)
                }
              >
                {found.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
