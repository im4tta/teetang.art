/** Town Studio: any round piece of the map as a 3D model, to change and keep. */
import { useEffect, useEffectEvent, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import Toaster from "@/components/ui/Toaster";
import { AppProviders } from "@/context/AppProviders";
import { useI18n } from "@/context/i18n/context";
import {
  CITIES,
  keepTowns,
  NO_WORK,
  readTown,
  readTowns,
  townQuery,
  type Asked,
  type SavedTown,
  type Work,
} from "@/features/town/plan";
import { keyOf, unpack } from "@/features/town/parcel";
import { projectOf, workOf } from "@/features/town/projects";
import TownEditor from "@/features/town/TownEditor";
import TownPicker, { type Choice } from "@/features/town/TownPicker";
import { notify } from "@/services/notify";
import "@/styles/plate.css";
import "@/styles/shop.css";
import "@/styles/town.css";

/** One place and size is one town. */
const idOf = (choice: Asked) => townQuery({ ...choice, name: "" });

function TownStudio() {
  const { t, lang, toggleLang } = useI18n();
  const [query] = useSearchParams();
  const navigate = useNavigate();
  const [towns, setTowns] = useState(readTowns);
  const { search, hash } = useLocation();
  // A plan that came with the link is first put among the towns of this device.
  const sent = hash.startsWith("#w=") ? hash.slice(3) : "";
  const asked = sent ? null : readTown(query.toString());
  const [choice, setChoice] = useState<Choice>(
    () => asked ?? { lat: CITIES[0].lat, lon: CITIES[0].lon, radius: 1000, name: t("town.pp") },
  );
  const id = asked && idOf(asked);
  // The town as it was when it was opened; the editor has it from then on.
  const [open, setOpen] = useState<SavedTown | null>(null);
  if ((open?.id ?? null) !== id)
    setOpen(
      asked && id
        ? (towns.find((town) => town.id === id) ?? {
            ...asked,
            id,
            made: 0,
            approved: false,
            work: projectOf(asked.project) ? workOf(projectOf(asked.project)!) : NO_WORK,
          })
        : null,
    );

  useEffect(() => {
    document.title = `${open?.name || t("town.title")} · teetang.art`;
  }, [t, open]);

  const store = (next: SavedTown[]) => {
    setTowns(next);
    if (!keepTowns(next)) notify(t("town.full"), { tone: "error" });
  };

  const receive = useEffectEvent((text: string, work: Work | null) => {
    const place = readTown(search);
    if (!work || !place) {
      notify(t("town.badLink"), { tone: "error" });
      return void navigate("/town", { replace: true });
    }
    const town = { ...place, key: keyOf(text) };
    const id = idOf(town);
    const kept = readTowns();
    if (!kept.some((other) => other.id === id))
      store([{ ...town, id, made: Date.now(), approved: false, work }, ...kept]);
    void navigate(`/town${townQuery(town)}`, { replace: true });
  });
  useEffect(() => {
    if (!sent) return;
    let stale = false;
    void unpack(sent).then((work) => {
      if (!stale) receive(sent, work);
    });
    return () => {
      stale = true;
    };
  }, [sent]);

  if (sent)
    return (
      <div className="plate-page town-page">
        <p className="town-opening" role="status">
          {t("town.opening")}
        </p>
      </div>
    );

  if (open)
    return (
      <div className="plate-page town-page">
        <TownEditor
          key={open.id}
          town={open}
          onKeep={(town) => {
            const kept = readTowns();
            const made = kept.find((other) => other.id === town.id)?.made ?? Date.now();
            store([{ ...town, made }, ...kept.filter((other) => other.id !== town.id)]);
          }}
          onBack={() => void navigate("/town")}
        />
        <Toaster />
      </div>
    );

  return (
    <div className="plate-page town-page">
      <header className="plate-header">
        <Link to="/" className="plate-brand" aria-label={t("plate.home")}>
          <img src="/assets/logo.svg" alt="" width={28} height={28} />
          <span>teetang.art</span>
        </Link>
        <h1 className="plate-header__title">{t("town.title")}</h1>
        <button
          type="button"
          className="plate-icon-btn plate-lang"
          onClick={toggleLang}
          aria-label={lang === "en" ? "Switch to Khmer" : "ប្ដូរទៅអង់គ្លេស"}
        >
          {lang === "en" ? "KH" : "EN"}
        </button>
      </header>
      <TownPicker
        choice={choice}
        onChoice={setChoice}
        towns={towns}
        onBuild={() => void navigate(`/town${townQuery(choice)}`)}
        onOpen={(town) => void navigate(`/town${townQuery(town)}`)}
        onProject={({ id, name, nameKm, lat, lon, radius }) =>
          void navigate(
            `/town${townQuery({ lat, lon, radius, name: lang === "km" ? nameKm : name, project: id })}`,
          )
        }
        onDelete={(town) => {
          if (window.confirm(t("town.sure"))) store(towns.filter((other) => other.id !== town.id));
        }}
      />
      <Toaster />
    </div>
  );
}

export default function TownPage() {
  return (
    <AppProviders>
      <TownStudio />
    </AppProviders>
  );
}
