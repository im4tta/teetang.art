import { useEffect, useId, useState, type FormEvent } from "react";
import { ArrowRight, Globe, Search } from "lucide-react";
import { useI18n } from "@/context/i18n/context";
import {
  isCountry,
  loadPlaces,
  searchOsmPlaces,
  searchPlaces,
  type FoundPlace,
  type ReliefPlace,
} from "./places";

/**
 * Finds a country or region as you type, from the list that ships with the
 * app. Other cities and districts are looked up on OpenStreetMap on request.
 */
export default function ReliefSearch({ onSelect }: { onSelect: (id: string) => void }) {
  const { t } = useI18n();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [places, setPlaces] = useState<ReliefPlace[]>([]);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const [osm, setOsm] = useState<FoundPlace[] | "searching" | "none" | "failed" | null>(null);

  useEffect(() => {
    if (open && !places.length) loadPlaces().then(setPlaces, () => undefined);
  }, [open, places.length]);

  const matches = searchPlaces(places, query, 6);
  const options = [
    ...matches.map((place) => ({
      id: place.id,
      title: place.name,
      nameKm: place.nameKm,
      detail: isCountry(place) ? (place.region ?? "") : place.country,
    })),
    ...(Array.isArray(osm)
      ? osm.map(({ place, label }) => ({
          id: place.id,
          title: place.name,
          nameKm: place.nameKm,
          detail: label,
        }))
      : []),
  ];
  const visible = open && query.trim().length > 0;

  const choose = (id: string) => {
    onSelect(id);
    setQuery("");
    setOsm(null);
    setActive(-1);
    setOpen(false);
    (document.activeElement as HTMLElement | null)?.blur();
  };

  const searchOnline = async () => {
    const wanted = query.trim();
    if (wanted.length < 2) return;
    setOsm("searching");
    try {
      const results = await searchOsmPlaces(wanted);
      setOsm(results.length ? results : "none");
    } catch {
      setOsm("failed");
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const option = options[Math.max(0, active)];
    if (option) choose(option.id);
    else void searchOnline();
  };

  return (
    <form
      className="plate-search relief-search"
      role="search"
      onSubmit={submit}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <Search className="plate-search__icon" size={20} aria-hidden="true" />
      <input
        type="search"
        className="plate-search__input"
        value={query}
        placeholder={t("relief.search")}
        aria-label={t("relief.search")}
        role="combobox"
        aria-expanded={visible}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        enterKeyHint="search"
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          setQuery(event.target.value);
          setOsm(null);
          setActive(-1);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          const step = event.key === "ArrowDown" ? 1 : -1;
          if (options.length) setActive((active + step + options.length) % options.length);
        }}
      />
      <button type="submit" className="plate-search__go" aria-label={t("plate.searchGo")}>
        <ArrowRight size={20} aria-hidden="true" />
      </button>
      {visible && (
        <div className="plate-search__results relief-search__results">
          <ul id={listId} role="listbox" aria-label={t("relief.search")}>
            {options.map((option, k) => (
              <li
                key={option.id}
                id={`${listId}-${k}`}
                role="option"
                aria-selected={k === active}
                className="plate-search__result"
                // Before the input loses focus, which would close the list.
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => choose(option.id)}
              >
                <strong>
                  {option.title}
                  {option.nameKm && (
                    <span className="plate-search__khmer" lang="km">
                      {" "}
                      {option.nameKm}
                    </span>
                  )}
                </strong>
                <span>{option.detail}</span>
              </li>
            ))}
          </ul>
          {!Array.isArray(osm) && query.trim().length > 1 && (
            <button
              type="button"
              className="relief-search__online"
              disabled={osm === "searching"}
              onPointerDown={(event) => event.preventDefault()}
              onClick={searchOnline}
            >
              {osm === "searching" ? (
                <span className="plate-spinner" aria-hidden="true" />
              ) : (
                <Globe size={18} aria-hidden="true" />
              )}
              <span aria-live="polite">
                {osm === "none"
                  ? t("relief.osmNone")
                  : osm === "failed"
                    ? t("relief.osmFailed")
                    : t("relief.osmSearch")}
              </span>
            </button>
          )}
        </div>
      )}
    </form>
  );
}
