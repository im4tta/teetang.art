import { Grid2x2, Plus, Puzzle, Ruler, Shapes, SignalHigh, X } from "lucide-react";
import { useI18n } from "@/context/i18n/context";
import { MAP_VIEWS, hasPieces, MOST_PLACES, type MapView } from "./arrange";
import { isGroup } from "./places";
import { flagUrl } from "./poster";
import type { ReliefSettings } from "./reliefSettings";
import { usePlaces } from "./usePlaceNames";

const ICONS = { joined: Shapes, puzzle: Puzzle, side: Ruler, row: SignalHigh, grid: Grid2x2 };

/** The places on the map: add more, take one off, and choose how they are set out. */
export default function PlaceSet({
  settings,
  tooSmall,
  onPlaces,
  onView,
  onAdd,
}: {
  settings: Pick<ReliefSettings, "place" | "others" | "view">;
  /** Names of places that do not show at this scale. */
  tooSmall: string[];
  onPlaces: (ids: string[]) => void;
  onView: (view: MapView) => void;
  onAdd: () => void;
}) {
  const { t, lang } = useI18n();
  const { placeOf } = usePlaces();
  const ids = [settings.place, ...settings.others.split(",").filter(Boolean)];
  const several = ids.length > 1;
  const group = isGroup(settings.place);
  const views: readonly MapView[] = several ? MAP_VIEWS : ["joined", "puzzle"];
  const view = group && settings.view !== "puzzle" ? "joined" : settings.view;

  return (
    <section className="relief-set" aria-label={t("relief.set")}>
      {several && (
        <ul className="relief-set__places">
          {ids.map((id) => {
            const place = placeOf(id);
            const name = (lang === "km" && place?.nameKm) || place?.name || id;
            const flag = place && flagUrl(place.countryCode);
            return (
              <li key={id}>
                {flag && <img src={flag} alt="" width={20} height={15} />}
                <span>{name}</span>
                <button
                  type="button"
                  aria-label={t("relief.set.remove").replace("{name}", name)}
                  onClick={() => onPlaces(ids.filter((other) => other !== id))}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {!group && ids.length < MOST_PLACES && (
        <button
          type="button"
          className="plate-btn plate-btn--soft"
          aria-haspopup="dialog"
          onClick={onAdd}
        >
          <Plus size={18} aria-hidden="true" />
          {t(several ? "relief.set.more" : "relief.set.add")}
        </button>
      )}
      {(several || hasPieces(settings.place)) && (
        <>
          <div className="relief-views" role="group" aria-label={t("relief.set.view")}>
            {views.map((id) => {
              const Icon = ICONS[id];
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={view === id}
                  onClick={() => onView(id)}
                >
                  <Icon size={20} aria-hidden="true" />
                  {t(`relief.view.${id}`)}
                </button>
              );
            })}
          </div>
          <p className="plate-note">{t(`relief.viewHint.${view}`)}</p>
        </>
      )}
      {tooSmall.length > 0 && (
        <p className="plate-note" role="status">
          {t("relief.set.tooSmall").replace("{names}", tooSmall.join(", "))}{" "}
          {several && view !== "grid" && t("relief.set.tryGrid")}
        </p>
      )}
    </section>
  );
}
