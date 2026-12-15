import { Droplets } from "lucide-react";
import { useI18n } from "@/context/i18n/context";
import type { TranslationKey } from "@/context/i18n/types";
import { TRAIL_COLORS } from "../routes";
import type { TrailPointKind, TrailSummary } from "../trail";
import { POINT_STYLE } from "../trailStyle";

const km = (metres: number) => (metres / 1000).toFixed(1);
const metres = (value: number) => Math.round(value).toLocaleString("en-US");

/** "7 h 10 min". */
function useDuration(minutes: number): string {
  const { t } = useI18n();
  const hours = Math.floor(minutes / 60);
  return `${hours ? `${hours} ${t("plate.trail.hours")} ` : ""}${Math.round(minutes % 60)} ${t("plate.trail.minutes")}`;
}

function DistanceCard({ summary }: { summary: TrailSummary }) {
  const { t } = useI18n();
  const time = useDuration(summary.minutes);
  const parts = [
    { key: "up", label: t("plate.trail.up"), value: summary.upM },
    { key: "down", label: t("plate.trail.down"), value: summary.downM },
    { key: "flat", label: t("plate.trail.flat"), value: summary.flatM },
  ];
  const longest = Math.max(1, ...parts.map((p) => p.value));
  return (
    <section className="trail-card" aria-label={t("plate.trail.distance")}>
      <header>
        <h3>{t("plate.trail.distance")}</h3>
        <strong data-testid="trail-length">{km(summary.length)} km</strong>
      </header>
      <div className="trail-bars trail-bars--parts" role="list">
        {parts.map((part) => (
          <div key={part.key} className="trail-bar" role="listitem" data-part={part.key}>
            <span className="trail-bar__label">{part.label}</span>
            <span className="trail-bar__cell">
              <span
                className="trail-bar__fill"
                style={{ height: `${Math.max(4, (part.value / longest) * 100)}%` }}
              />
            </span>
            <span className="trail-bar__value">{km(part.value)} km</span>
          </div>
        ))}
      </div>
      <p className="trail-time" data-testid="trail-time">
        {t("plate.trail.about")} <strong>{time}</strong> {t("plate.trail.onFoot")}
      </p>
    </section>
  );
}

function GainCard({ summary }: { summary: TrailSummary }) {
  const { t } = useI18n();
  const biggest = Math.max(1, ...summary.sections.map((s) => s.gain));
  return (
    <section className="trail-card" aria-label={t("plate.trail.gain")}>
      <header>
        <h3>{t("plate.trail.gain")}</h3>
        <strong data-testid="trail-ascent">+{metres(summary.ascent)} m</strong>
      </header>
      <div className="trail-bars trail-bars--sections" role="list">
        {summary.sections.map((section) => (
          <div key={section.from} className="trail-bar" role="listitem">
            <span className="trail-bar__cell">
              <span
                className="trail-bar__fill"
                style={{ height: `${Math.max(3, (section.gain / biggest) * 100)}%` }}
                title={`+${metres(section.gain)} m`}
              />
            </span>
            <span className="trail-bar__value">{Math.round(section.to / 100) / 10} km</span>
          </div>
        ))}
      </div>
      <p className="trail-time">
        {t("plate.trail.highest")} <strong>{metres(summary.max)} m</strong> ·{" "}
        {t("plate.trail.lowest")} <strong>{metres(summary.min)} m</strong> ·{" "}
        {t("plate.trail.descent")} <strong>{metres(summary.descent)} m</strong>
      </p>
    </section>
  );
}

function PointsCard({ summary }: { summary: TrailSummary }) {
  const { t } = useI18n();
  const detailOf = (kind: TrailPointKind, detail?: number): string => {
    if (detail === undefined) return "";
    if (kind === "steep") return `${Math.round(Math.abs(detail))}% ${t("plate.trail.gradient")}`;
    if (kind === "water") {
      return `${t("plate.trail.drains")} ${detail < 10 ? detail.toFixed(1) : Math.round(detail)} km²`;
    }
    if (kind === "ridge") return `${Math.round(detail)} m ${t("plate.trail.aboveAround")}`;
    return "";
  };
  return (
    <section className="trail-card trail-card--points" aria-label={t("plate.trail.points")}>
      <header>
        <h3>{t("plate.trail.points")}</h3>
        {summary.streamCount > 0 && (
          <span className="trail-badge" title={t("plate.trail.streams")}>
            <Droplets size={14} aria-hidden="true" /> {summary.streamCount}
          </span>
        )}
      </header>
      <ol className="trail-points">
        {summary.points.map((point, index) => {
          const style = POINT_STYLE[point.kind];
          const Icon = style.icon;
          const detail = detailOf(point.kind, point.detail);
          return (
            <li key={`${point.kind}-${index}`} data-kind={point.kind}>
              <span className="trail-points__icon" style={{ borderColor: style.color }}>
                <Icon size={16} color={style.color} aria-hidden="true" />
              </span>
              <span className="trail-points__name">
                {t(`plate.trail.point.${point.kind}` as TranslationKey)}
                {detail && <small>{detail}</small>}
              </span>
              <span className="trail-points__km">{km(point.distance)} km</span>
              <span className="trail-points__height">{metres(point.elevation)} m</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Legend() {
  const { t } = useI18n();
  return (
    <div className="trail-legend" role="group" aria-label={t("plate.trail.legend")}>
      {TRAIL_COLORS.map((color, level) => (
        <span key={color}>
          <i style={{ background: color }} aria-hidden="true" />
          {t(`plate.trail.level${level}` as TranslationKey)}
        </span>
      ))}
    </div>
  );
}

function Notes({ countryCode }: { countryCode: string }) {
  const { t } = useI18n();
  return (
    <div className="trail-notes">
      {countryCode === "KH" && <p className="trail-notes__warn">{t("plate.trail.kh.mines")}</p>}
      {countryCode === "KH" && <p>{t("plate.trail.kh.rain")}</p>}
      <p>{t("plate.trail.note")}</p>
    </div>
  );
}

interface TrailCardsProps {
  summary: TrailSummary;
  /** The place's country code, for local advice. */
  countryCode: string;
}

/** The hike at a glance, stacked: for the phone's sheet. */
export default function TrailCards({ summary, countryCode }: TrailCardsProps) {
  return (
    <div className="trail-cards">
      <DistanceCard summary={summary} />
      <GainCard summary={summary} />
      <PointsCard summary={summary} />
      <Legend />
      <Notes countryCode={countryCode} />
    </div>
  );
}

/** The same cards laid over the plate on a wide screen: two figures bottom left, the points right. */
export function TrailDock({ summary, countryCode }: TrailCardsProps) {
  return (
    <div className="trail-dock trail-cards">
      <div className="trail-dock__stats">
        <DistanceCard summary={summary} />
        <GainCard summary={summary} />
        <div className="trail-dock__legend">
          <Legend />
        </div>
      </div>
      <div className="trail-dock__points">
        <PointsCard summary={summary} />
        <Notes countryCode={countryCode} />
      </div>
    </div>
  );
}
