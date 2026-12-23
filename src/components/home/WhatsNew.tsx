import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { APP_VERSION, UPDATES_URL } from "@/services/config";
import { formatKhmerDate } from "@/utils/khmerDate";
import { useI18n } from "@/context/i18n/words";

/** The parts of updates.json the home page shows; the editor's pop-up reads the same file. */
interface Point {
  type: string;
  text: string;
  km?: string;
}

interface Release {
  version: string;
  date: string;
  summary?: {
    title?: string;
    titleKm?: string;
    image?: string | null;
    link?: string;
    linkLabel?: string;
    linkLabelKm?: string;
    points: Point[];
  };
}

const ICONS: Record<string, string> = { new: "✨", improved: "🚀", fixed: "🛠️", perf: "⚡" };

/** How many versions the home page shows, newest first. */
const SHOWN = 2;

/** "What's new" on the home page: the release notes of this version and the one before it. */
export default function WhatsNew() {
  const [releases, setReleases] = useState<Release[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(UPDATES_URL, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : []))
      .then((data: Release[]) => {
        if (!Array.isArray(data)) return;
        // Newest first; notes newer than this build of the site are skipped.
        const from = Math.max(
          0,
          data.findIndex((item) => item.version === APP_VERSION),
        );
        setReleases(
          data
            .slice(from)
            .filter((item) => item.summary?.points?.length)
            .slice(0, SHOWN),
        );
      })
      .catch(() => {
        // Release notes are optional; the section keeps its link to the plate.
      });
    return () => controller.abort();
  }, []);

  const shown: (Release | null)[] = releases.length ? releases : [null];

  return (
    <section id="whats-new" className="home-whats-new" data-reveal>
      <div className="container">
        {shown.map((release) => (
          <ReleaseCard key={release?.version ?? "none"} release={release} />
        ))}
      </div>
    </section>
  );
}

function ReleaseCard({ release }: { release: Release | null }) {
  const { t, lang } = useI18n();
  const summary = release?.summary;
  const pick = (en?: string, km?: string) => (lang === "km" ? km || en : en || km);
  const dated = (day: string) =>
    lang === "km"
      ? formatKhmerDate(day)
      : new Date(`${day}T00:00:00`).toLocaleDateString("en-GB", { dateStyle: "long" });
  const link = summary?.link ?? "/plate";
  const label = pick(summary?.linkLabel, summary?.linkLabelKm) || t("home.go.plate");

  return (
    <article className="home-whats-new__release" data-version={release?.version}>
      <div className="home-section-header">
        <span className="home-section-tag">
          {t("updates.whatsNew")}
          {release ? ` · ${release.version}` : ""}
        </span>
        <h2 className="home-section-h">
          {pick(summary?.title, summary?.titleKm) || t("home.go.plate")}
        </h2>
        {release && <p className="home-section-sub">{dated(release.date)}</p>}
      </div>

      <div className="home-whats-new__card">
        <Link to={link} className="home-whats-new__media" aria-label={label}>
          <img
            src={summary?.image || "/assets/updates/plate-3d.webp"}
            alt=""
            width={900}
            height={585}
            loading="lazy"
            decoding="async"
          />
        </Link>
        <div className="home-whats-new__body">
          {summary && (
            <ul className="home-whats-new__list">
              {summary.points.map((point, index) => (
                <li key={index}>
                  <span aria-hidden="true">{ICONS[point.type] ?? "✨"}</span>
                  <span>{pick(point.text, point.km)}</span>
                </li>
              ))}
            </ul>
          )}
          <Link to={link} className="home-btn home-btn-primary home-whats-new__cta">
            {label} <ArrowRight size={18} />
          </Link>
        </div>
      </div>
    </article>
  );
}
