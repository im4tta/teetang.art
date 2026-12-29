/** Town Studio: any round piece of the map as a 3D model, to change and keep. */
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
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
  type SavedTown,
} from "@/features/town/plan";
import TownEditor from "@/features/town/TownEditor";
import TownPicker, { type Choice } from "@/features/town/TownPicker";
import { notify } from "@/services/notify";
import "@/styles/plate.css";
import "@/styles/shop.css";
import "@/styles/town.css";

/** One place and size is one town. */
const idOf = (choice: Choice) => townQuery({ ...choice, name: "" });

function TownStudio() {
  const { t, lang, toggleLang } = useI18n();
  const [query] = useSearchParams();
  const navigate = useNavigate();
  const [towns, setTowns] = useState(readTowns);
  const asked = readTown(query.toString());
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
            work: NO_WORK,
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
