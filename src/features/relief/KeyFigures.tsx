import { useEffect, useState } from "react";
import { ChevronDown, Globe2 } from "lucide-react";
import { useI18n } from "@/context/i18n/context";
import { formatValue, type Metric } from "./figures";
import { loadFacts, type FactSheet } from "./mapData";
import { isGroup } from "./places";
import { flagUrl } from "./poster";
import { Section } from "./controls";
import { usePlaces } from "./usePlaceNames";

/** Shown before "Show all". */
const FIRST = 7;
const TOP = 10;

/**
 * Figures for the places on the map: a list with ranks for one, a table for
 * several, and the highest ten for a part of the world.
 */
export default function KeyFigures({
  place,
  others,
  metric,
  onMetric,
  onRegion,
}: {
  place: string;
  others: string;
  /** The figure on the map, if one is. */
  metric: Metric | null;
  /** Shows a figure on the map, where these places can be. */
  onMetric: ((metric: Metric) => void) | null;
  /** Shows a country among those around it. */
  onRegion: (group: string) => void;
}) {
  const { t, lang } = useI18n();
  const { places, placeOf } = usePlaces();
  const [sheet, setSheet] = useState<{ key: string; facts: FactSheet | null } | null>(null);
  const [all, setAll] = useState(false);
  const group = isGroup(place);
  const members = group ? placeOf(place)?.members : undefined;
  const key = group ? (members ?? []).join(",") : others ? `${place},${others}` : place;

  useEffect(() => {
    let cancelled = false;
    loadFacts(key.split(",").filter(Boolean)).then(
      (facts) => !cancelled && setSheet({ key, facts }),
      () => !cancelled && setSheet(null),
    );
    return () => {
      cancelled = true;
    };
  }, [key]);

  const facts = sheet?.key === key ? sheet.facts : null;
  if (!facts?.columns.length) return null;
  const { info, columns } = facts;
  const nameOf = (id: string) => {
    const own = placeOf(id);
    return (lang === "km" && own?.nameKm) || own?.name || id;
  };
  const label = (id: Metric) => info[id]![lang === "km" ? "km" : "en"];
  const metrics = facts.metrics.filter((id) =>
    columns.some(({ values }) => typeof values[id] === "number"),
  );
  const value = (column: FactSheet["columns"][number], id: Metric) => {
    const year = column.years[id];
    return `${formatValue(info[id], column.values[id], lang)}${year ? ` (${year})` : ""}`;
  };
  // World sources come as lists, so each is named once.
  const sources = [
    ...new Set(
      metrics.flatMap((id) => (facts.world ? info[id]!.source.split(", ") : [info[id]!.source])),
    ),
  ].join("; ");
  const note = (
    <p className="plate-note">
      {t(facts.world ? "relief.facts.rankWorld" : "relief.facts.rankCambodia")} {sources}.
    </p>
  );

  if (group) {
    const shown = metric && metrics.includes(metric) ? metric : metrics[0];
    const ranked = columns
      .filter(({ values }) => typeof values[shown] === "number")
      .sort((a, b) => b.values[shown]! - a.values[shown]!);
    const most = ranked[0]?.values[shown] ?? 0;
    const listed = ranked.map((column, k) => ({ column, rank: k + 1 }));
    // Cambodia is always in the list: this is where most readers look first.
    const rows = listed.filter(({ column, rank }) => rank <= TOP || column.id === "KH");
    return (
      <Section title={t("relief.facts.top")}>
        <p className="relief-facts__title">{label(shown)}</p>
        <ol className="relief-top">
          {rows.map(({ column, rank }) => {
            const flag = flagUrl(placeOf(column.id)?.countryCode ?? "");
            const share = Math.max(0, column.values[shown]! / most);
            return (
              <li key={column.id} data-home={column.id === "KH" || undefined}>
                <span className="relief-top__rank">{rank}</span>
                {flag ? <img src={flag} alt="" width={20} height={15} loading="lazy" /> : <i />}
                <span className="relief-top__name">{nameOf(column.id)}</span>
                <span className="relief-top__value">{value(column, shown)}</span>
                {info[shown]!.zero && (
                  <span className="relief-bar" aria-hidden="true">
                    <i style={{ width: `${share * 100}%` }} />
                  </span>
                )}
              </li>
            );
          })}
        </ol>
        <p className="plate-note">
          {t("relief.facts.of").replace("{count}", String(ranked.length))} {info[shown]!.source}.
        </p>
      </Section>
    );
  }

  const visible = all ? metrics : metrics.slice(0, FIRST);
  const more = metrics.length > FIRST && (
    <button
      type="button"
      className="relief-link relief-facts__more"
      aria-expanded={all}
      onClick={() => setAll(!all)}
    >
      <ChevronDown size={18} aria-hidden="true" />
      {t(all ? "relief.facts.less" : "relief.facts.all")}
    </button>
  );

  if (columns.length === 1) {
    const [column] = columns;
    const around = places
      .filter((entry) => entry.members?.includes(column.id))
      .sort((a, b) => a.members!.length - b.members!.length)[0];
    return (
      <Section title={t("relief.facts")}>
        <dl className="relief-facts">
          {visible
            .filter((id) => typeof column.values[id] === "number")
            .map((id) => {
              const [rank, of] = column.ranks[id]!;
              return (
                <div key={id}>
                  <dt>{label(id)}</dt>
                  <dd>
                    <strong>{value(column, id)}</strong>
                    <span>
                      {t("relief.facts.rank")
                        .replace("{rank}", String(rank))
                        .replace("{of}", String(of))}
                    </span>
                  </dd>
                </div>
              );
            })}
        </dl>
        {more}
        {note}
        {facts.world && around && (
          <button
            type="button"
            className="plate-btn plate-btn--soft"
            onClick={() => onRegion(around.id)}
          >
            <Globe2 size={18} aria-hidden="true" />
            {t("relief.facts.around").replace("{name}", nameOf(around.id))}
          </button>
        )}
      </Section>
    );
  }

  return (
    <Section title={t("relief.facts.compare")}>
      <div
        className="relief-compare"
        tabIndex={0}
        role="region"
        aria-label={t("relief.facts.compare")}
      >
        <table>
          <thead>
            <tr>
              <td />
              {columns.map(({ id }) => {
                const flag = flagUrl(placeOf(id)?.countryCode ?? "");
                return (
                  <th key={id} scope="col">
                    {flag && <img src={flag} alt="" width={20} height={15} />}
                    {nameOf(id)}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visible.map((id) => {
              const most = Math.max(...columns.map(({ values }) => values[id] ?? 0));
              return (
                <tr key={id} data-on={(onMetric && metric === id) || undefined}>
                  <th scope="row">
                    {onMetric ? (
                      <button
                        type="button"
                        aria-pressed={metric === id}
                        onClick={() => onMetric(id)}
                      >
                        {label(id)}
                      </button>
                    ) : (
                      label(id)
                    )}
                  </th>
                  {columns.map((column) => {
                    const own = column.values[id];
                    return (
                      <td key={column.id}>
                        {value(column, id)}
                        {info[id]!.zero && typeof own === "number" && most > 0 && (
                          <span className="relief-bar" aria-hidden="true">
                            <i style={{ width: `${Math.max(0, own / most) * 100}%` }} />
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {more}
      {onMetric && <p className="plate-note">{t("relief.facts.tap")}</p>}
      <p className="plate-note">{sources}.</p>
    </Section>
  );
}
