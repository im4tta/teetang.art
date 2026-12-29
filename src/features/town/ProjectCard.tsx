/** What has been announced of a project, and what is only our drawing. */
import { useState } from "react";
import { Info, X } from "lucide-react";
import { useI18n } from "@/context/i18n/context";
import type { Project } from "./projects";

const FACTS = ["first", "second", "road", "wide", "cost", "when"] as const;

export default function ProjectCard({ project }: { project: Project }) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(() => window.innerWidth >= 900);
  if (!open)
    return (
      <button type="button" className="town-about-open" onClick={() => setOpen(true)}>
        <Info size={18} /> {t("town.about")}
      </button>
    );
  return (
    <section className="town-card town-about">
      <button
        type="button"
        className="town-round"
        aria-label={t("town.close")}
        onClick={() => setOpen(false)}
      >
        <X size={18} />
      </button>
      <h2>{lang === "km" ? project.nameKm : project.name}</h2>
      <ul>
        {FACTS.map((fact) => (
          <li key={fact}>{t(`town.korea.${fact}`)}</li>
        ))}
      </ul>
      <p>{t("town.korea.rough")}</p>
      <p>
        {project.sources.map(({ name, url }) => (
          <a key={url} href={url} target="_blank" rel="noopener">
            {name}
          </a>
        ))}
      </p>
    </section>
  );
}
