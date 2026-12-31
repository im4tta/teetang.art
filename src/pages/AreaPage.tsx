/** Area map: a project and the main places around it, as a picture to post. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Map as MaplibreMap } from "maplibre-gl";
import { Download, Eye, EyeOff, ImagePlus, MapPin, Shapes, Share2, Trash2 } from "lucide-react";
import Toaster from "@/components/ui/Toaster";
import { AppProviders } from "@/context/AppProviders";
import { useI18n } from "@/context/i18n/context";
import {
  areaQuery,
  areaUrl,
  detailsOf,
  keepChanges,
  LOOKS,
  NO_CHANGES,
  RADII,
  readArea,
  readChanges,
  WITH_CODE,
  type Area,
  type Changes,
  type Edit,
  type Part,
} from "@/features/area/areaLink";
import AreaMap from "@/features/area/AreaMap";
import {
  frame,
  isCovered,
  SCRIPT_FONT,
  TITLE_FONT,
  type Picture,
  type ShownPlace,
} from "@/features/area/drawArea";
import { KRAMA_FONT } from "@/features/area/drawKrama";
import { LIGHT_FONT } from "@/features/area/drawLight";
import { LOTUS_FONT } from "@/features/area/drawLotus";
import { groupOf, GROUPS, ROMDOUL_FONT } from "@/features/area/drawRomdoul";
import { loadLines, type FoundLine } from "@/features/area/loadLines";
import { loadPlaces } from "@/features/area/loadPlaces";
import {
  distanceText,
  firstChoice,
  isItself,
  KINDS,
  mainPlaces,
  metresApart,
  rivalKind,
  type AreaPlace,
  type Kind,
  type RawPlace,
} from "@/features/area/mainPlaces";
import { CREDIT, SIDE } from "@/features/area/pen";
import { shrinkPhoto, usePhotos } from "@/features/area/photos";
import { savePicture } from "@/features/area/savePicture";
import { newId } from "@/features/design/model";
import { keepDesign } from "@/features/design/store";
import { overPicture } from "@/features/design/templates";
import { directionsUrl } from "@/features/shop/shopLink";
import { plateBounds } from "@/features/plate/geo";
import PlaceSearch from "@/features/shop/PlaceSearch";
import { triggerDownloadBlob } from "@/services/export/fileDownloader";
import { notify } from "@/services/notify";
import { getQrCodeDataUrl } from "@/utils/qrCode";
import { shareOrCopy } from "@/services/share/shareSheet";
import "@/styles/plate.css";
import "@/styles/shop.css";
import "@/styles/area.css";

const RINGS: Record<number, number[]> = { 1: [0.5, 1], 2: [1, 2], 3: [1, 2, 3], 5: [1, 2, 5] };

/** The headline's fonts, fetched only here. */
function useHeadlineFonts() {
  const [loaded, setLoaded] = useState(0);
  useEffect(() => {
    const id = "area-fonts";
    if (!document.getElementById(id)) {
      const family = (name: string) => `family=${name.replace(/ /g, "+")}`;
      document.head.append(
        Object.assign(document.createElement("link"), {
          id,
          rel: "stylesheet",
          href: `https://fonts.googleapis.com/css2?${family(TITLE_FONT)}:wght@400;600;700&${family(SCRIPT_FONT)}&${family(LOTUS_FONT)}&${family(LIGHT_FONT)}:wght@300;700&${family(ROMDOUL_FONT)}:wght@600;700&${family(KRAMA_FONT)}&family=Moul&display=swap`,
          onload: () => {
            const wanted = [
              ...[400, 600, 700].map((weight) => `${weight} 40px "${TITLE_FONT}"`),
              ...[300, 700].map((weight) => `${weight} 40px "${LIGHT_FONT}"`),
              ...[600, 700].map((weight) => `${weight} 40px "${ROMDOUL_FONT}"`),
              `40px "${KRAMA_FONT}"`,
              `40px "${SCRIPT_FONT}"`,
              `40px "${LOTUS_FONT}"`,
            ];
            void Promise.allSettled([
              ...wanted.map((font) => document.fonts.load(font)),
              document.fonts.load('40px "Moul"', "ក"),
              document.fonts.load('600 23px "Kantumruy Pro"', "ក"),
            ]).then(() => setLoaded((n) => n + 1));
          },
        }),
      );
    }
  }, []);
  return loaded;
}

/** A button that takes a picture file. */
function PhotoButton({ label, onPhoto }: { label: string; onPhoto: (file: File) => void }) {
  return (
    <label className="area-photo" title={label}>
      <ImagePlus size={20} aria-hidden="true" />
      <input
        type="file"
        accept="image/*"
        aria-label={label}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onPhoto(file);
        }}
      />
    </label>
  );
}

/** Shows or hides one part of the picture. */
function PartButton(props: { label: string; on: boolean; onToggle: () => void }) {
  const Sign = props.on ? Eye : EyeOff;
  return (
    <button type="button" aria-pressed={props.on} onClick={props.onToggle}>
      <Sign size={18} aria-hidden="true" /> <span>{props.label}</span>
    </button>
  );
}

function AreaDesigner() {
  const { t, lang, toggleLang } = useI18n();
  const navigate = useNavigate();
  const [area, setArea] = useState<Area>(() => readArea(window.location.search));
  const [changes, setChanges] = useState<Changes>(() => readChanges(area));
  const [found, setFound] = useState<{ key: string; places: RawPlace[] | null } | null>(null);
  const [placing, setPlacing] = useState(false);
  const [saving, setSaving] = useState(false);
  const mapRef = useRef<MaplibreMap | null>(null);
  const [lines, setLines] = useState<{ key: string; lines: FoundLine[] } | null>(null);
  useHeadlineFonts();

  const change = (part: Partial<Area>) => setArea((old) => ({ ...old, ...part }));
  const edit = (id: string, part: Edit) =>
    setChanges((old) => ({
      ...old,
      edits: { ...old.edits, [id]: { ...old.edits[id], ...part } },
    }));

  useEffect(() => {
    window.history.replaceState(window.history.state, "", `/area${areaQuery(area)}`);
  }, [area]);
  useEffect(() => {
    document.title = `${t("area.title")} · teetang.art`;
  }, [t]);

  // Not on every step of a drag, as there may be many pictures to write.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (changes !== NO_CHANGES && !keepChanges(area, changes)) {
        notify(t("area.full"), { tone: "error" });
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [area, changes, t]);

  const { lat, lon, radius } = area;
  const key = `${lat},${lon},${radius}`;
  useEffect(() => {
    let cancelled = false;
    const bounds = plateBounds(lat, lon, radius * 2);
    // Without names of streets the map is still of use.
    loadLines(bounds, { lat, lon })
      .then((found) => !cancelled && setLines({ key, lines: found }))
      .catch(() => {});
    loadPlaces(bounds)
      .then((places) => !cancelled && setFound({ key, places }))
      .catch(() => !cancelled && setFound({ key, places: null }));
    return () => {
      cancelled = true;
    };
  }, [key, lat, lon, radius]);
  const raw = found?.key === key ? found.places : undefined;

  const offered = useMemo(
    () =>
      raw
        ? mainPlaces(raw, { lat, lon }, radius * 1000, lang).filter(
            (place) => !isItself(place.name, place.metres, area.name),
          )
        : [],
    [raw, lat, lon, radius, lang, area.name],
  );
  const rivals = useMemo(
    () => (raw ? rivalKind(raw, { lat, lon }, area.name) : undefined),
    [raw, lat, lon, area.name],
  );
  const { title, script, banner, look, hide } = area;
  const choose = useCallback(
    (hide: readonly Part[]) => {
      // The rest can still be ticked. What is hidden leaves its room to others.
      const friends = offered.filter(({ kind }) => kind !== rivals && !hide.includes(kind));
      const words = { title, script, banner, look };
      const { y: middle, r } = frame(words);
      const perMetre = r / (radius * 1000);
      const spotOf = (place: AreaPlace): [number, number] | null => {
        const east = metresApart(lat, lon, lat, place.lon) * Math.sign(place.lon - lon);
        const north = metresApart(lat, lon, place.lat, lon) * Math.sign(place.lat - lat);
        const [x, y] = [SIDE / 2 + east * perMetre, middle - north * perMetre];
        return isCovered(words, x, y) ? null : [x, y];
      };
      if (look === "lotus") {
        // Petals open all round, so the places had better lie all round too.
        const angle = ([x, y]: [number, number]) => Math.atan2(y - middle, x - SIDE / 2);
        return firstChoice(friends, spotOf, 11, (a, b) => {
          const turn = Math.abs(angle(a) - angle(b));
          return Math.min(turn, Math.PI * 2 - turn) < 0.17;
        });
      }
      // Stems lift names off the ground, but there is only so much sky.
      if (look === "romdoul") {
        // A few for each petal; numbers need little room.
        return new Set(
          GROUPS.flatMap((group) => [
            ...firstChoice(
              friends.filter(({ kind }) => groupOf(kind) === group),
              spotOf,
              4,
              (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 14,
            ),
          ]),
        );
      }
      if (look === "krama") return firstChoice(friends, spotOf, 9);
      if (look === "light") return firstChoice(friends, spotOf, 10);
      return firstChoice(friends, spotOf);
    },
    [offered, rivals, lat, lon, radius, title, script, banner, look],
  );
  const first = useMemo(() => choose(hide), [choose, hide]);
  const all = useMemo(
    () => [
      ...changes.added
        .map((place) => ({ ...place, metres: metresApart(lat, lon, place.lat, place.lon) }))
        .filter(({ metres }) => metres <= radius * 1000),
      ...offered,
    ],
    [changes.added, offered, lat, lon, radius],
  );
  const added = useMemo(() => new Set(changes.added.map(({ id }) => id)), [changes.added]);
  const isOn = (id: string, chosen = first) =>
    changes.edits[id]?.on ?? (chosen.has(id) || added.has(id));
  const isShown = (place: { id: string; kind: Kind }) =>
    !hide.includes(place.kind) && isOn(place.id);
  const togglePart = (part: Part) =>
    change({ hide: hide.includes(part) ? hide.filter((p) => p !== part) : [...hide, part] });
  const toggleKind = (kind: Kind) => {
    const its = all.filter((place) => place.kind === kind);
    if (its.some(isShown)) return change({ hide: [...hide, kind] });
    const rest = hide.filter((part) => part !== kind);
    change({ hide: rest });
    // Rivals, or places that found no room, are off by themselves: show the best of them.
    const chosen = choose(rest);
    if (!its.some(({ id }) => isOn(id, chosen))) {
      for (const { id } of its.slice(0, 3)) edit(id, { on: true });
    }
  };
  const shown: ShownPlace[] = all.filter(isShown).map((place) => {
    const its = changes.edits[place.id];
    return {
      ...place,
      name: its?.name ?? place.name,
      far: hide.includes("far") ? "" : distanceText(place.metres),
      edit: its,
    };
  });

  const [code, setCode] = useState("");
  const wantsCode = area.code && WITH_CODE.includes(look);
  useEffect(() => {
    if (!wantsCode) return;
    let cancelled = false;
    void getQrCodeDataUrl(directionsUrl({ lat, lon }), 480).then((url) => {
      if (!cancelled) setCode(url);
    });
    return () => {
      cancelled = true;
    };
  }, [wantsCode, lat, lon]);

  const urls = useMemo(
    () => [
      ...Object.values(changes.edits).flatMap(({ photo }) => (photo ? [photo] : [])),
      ...(code ? [code] : []),
    ],
    [changes.edits, code],
  );
  const photos = usePhotos(urls);
  const name = area.name.trim() || t("area.defaultName");
  const picture: Picture = {
    center: { lat, lon },
    name,
    me: changes.edits.me,
    rings: hide.includes("rings") ? [] : (RINGS[radius] ?? [radius]),
    ringText: (km) => `${km} ${t("area.km")}`,
    places: shown,
    lines:
      lines?.key === key
        ? lines.lines
            .filter(({ kind, bridge }) =>
              kind === "water"
                ? !hide.includes("rivers")
                : !hide.includes("streets") && !(bridge && hide.includes("bridge")),
            )
            .map(({ names, kind, spots }) => ({ kind, spots, name: names[lang] }))
        : [],
    title: area.title,
    script: area.script,
    banner: area.banner,
    look: area.look,
    hide,
    groupText: (group) => t(`area.group.${group}`),
    code: wantsCode ? code : "",
    codeText: t("area.scan"),
    credit: CREDIT,
    photos,
  };

  const moveTo = (spot: { lat: number; lon: number }) => {
    const next = { ...area, ...spot };
    setArea(next);
    setChanges(readChanges(next));
    setPlacing(false);
  };

  const move = (id: string, dx: number, dy: number) =>
    setChanges((old) => {
      const its = old.edits[id];
      const moved = { ...its, dx: (its?.dx ?? 0) + dx, dy: (its?.dy ?? 0) + dy };
      return { ...old, edits: { ...old.edits, [id]: moved } };
    });

  const addPhoto = async (id: string, file: File, most: number) => {
    try {
      edit(id, { photo: await shrinkPhoto(file, most), on: true });
    } catch {
      notify(t("area.badPhoto"), { tone: "error" });
    }
  };

  const share = async () => {
    const outcome = await shareOrCopy({ title: name, url: areaUrl(area) });
    if (outcome === "copied") notify(t("shop.copied"));
    if (outcome === "failed") notify(t("shop.failed"), { tone: "error" });
  };

  const save = async () => {
    const map = mapRef.current;
    if (!map) return;
    setSaving(true);
    try {
      const blob = await savePicture(map, picture);
      await triggerDownloadBlob(blob, "area-map.png");
    } catch {
      notify(t("shop.failed"), { tone: "error" });
    } finally {
      setSaving(false);
    }
  };

  const toStudio = async () => {
    const map = mapRef.current;
    if (!map) return;
    setSaving(true);
    try {
      // The Studio names the map's makers itself.
      const blob = await savePicture(map, { ...picture, credit: "" });
      const photo = await shrinkPhoto(new File([blob], "area.png"), 1800);
      const id = newId();
      const about = { lat, lon, radius, place: area.name, title: area.title, line: "" };
      const design = overPicture(about, photo, name);
      await keepDesign({ id, at: Date.now(), look: photo, design });
      navigate(`/design?d=${id}`);
    } catch {
      notify(t("shop.failed"), { tone: "error" });
      setSaving(false);
    }
  };

  return (
    <div className="plate-page shop-page area-page">
      <header className="plate-header">
        <Link to="/" className="plate-brand" aria-label={t("plate.home")}>
          <img src="/assets/logo.svg" alt="" width={28} height={28} />
          <span>teetang.art</span>
        </Link>
        <h1 className="plate-header__title">{t("area.title")}</h1>
        <button
          type="button"
          className="plate-icon-btn plate-lang"
          onClick={toggleLang}
          aria-label={lang === "en" ? "Switch to Khmer" : "ប្ដូរទៅអង់គ្លេស"}
        >
          {lang === "en" ? "KH" : "EN"}
        </button>
      </header>

      <main className="shop-main">
        <section className="area-stage">
          <AreaMap
            mapRef={mapRef}
            picture={picture}
            radius={radius}
            placing={placing}
            onPlace={moveTo}
            onMove={move}
          />
          <p className="shop-hint">
            {t(
              placing
                ? "area.tap"
                : look === "lotus"
                  ? "area.petals"
                  : look === "romdoul"
                    ? "area.groups"
                    : "area.drag",
            )}
          </p>
        </section>

        <section className="shop-panel">
          <h2>{t("area.look")}</h2>
          <div className="shop-tabs area-looks" role="group" aria-label={t("area.look")}>
            {LOOKS.map((look) => (
              <button
                key={look}
                type="button"
                aria-pressed={area.look === look}
                onClick={() => change({ look })}
              >
                {t(`area.look.${look}`)}
              </button>
            ))}
          </div>
          <p className="shop-hint">{t(`area.look.${look}.for`)}</p>
          {WITH_CODE.includes(look) && (
            <label className="area-code">
              <input
                type="checkbox"
                checked={area.code}
                onChange={(event) => change({ code: event.target.checked })}
              />
              {t("area.code")}
            </label>
          )}
          <h2>{t("area.where")}</h2>
          <PlaceSearch label={t("shop.search")} near={{ lat, lon }} onFound={moveTo} />
          <button
            type="button"
            className="shop-button area-place"
            aria-pressed={placing}
            onClick={() => setPlacing(!placing)}
          >
            <MapPin size={20} /> {t("area.place")}
          </button>
          <div className="shop-row">
            <label className="shop-field area-grow">
              <span>{t("area.name")}</span>
              <input
                type="text"
                maxLength={60}
                value={area.name}
                onChange={(event) => change({ name: event.target.value })}
              />
            </label>
            <PhotoButton
              label={t("area.building")}
              onPhoto={(file) => void addPhoto("me", file, 700)}
            />
          </div>
          <p className="shop-hint">{t("area.buildingHint")}</p>

          <h2>{t("area.radius")}</h2>
          <div className="shop-tabs" role="group" aria-label={t("area.radius")}>
            {RADII.map((km) => (
              <button
                key={km}
                type="button"
                aria-pressed={radius === km}
                onClick={() => change({ radius: km })}
              >
                {km} {t("area.km")}
              </button>
            ))}
          </div>

          <h2>{t("area.show")}</h2>
          <p className="shop-hint">{t("area.showHint")}</p>
          <div className="shop-tabs area-parts" role="group" aria-label={t("area.show")}>
            {KINDS.filter((kind) => all.some((place) => place.kind === kind)).map((kind) => (
              <PartButton
                key={kind}
                label={t(`area.kind.${kind}`)}
                on={all.some((place) => place.kind === kind && isShown(place))}
                onToggle={() => toggleKind(kind)}
              />
            ))}
            {detailsOf(look, radius).map((part) => (
              <PartButton
                key={part}
                label={t(`area.part.${part}`)}
                on={!hide.includes(part)}
                onToggle={() => togglePart(part)}
              />
            ))}
          </div>

          <h2>{t("area.words")}</h2>
          {(["title", "script", "banner"] as const).map((field) => (
            <label key={field} className="shop-field">
              <span>{t(`area.word.${field}`)}</span>
              <input
                type="text"
                maxLength={60}
                placeholder={t(`area.word.${field}.example`)}
                value={area[field]}
                onChange={(event) => change({ [field]: event.target.value })}
              />
            </label>
          ))}

          <div className="shop-row">
            <button type="button" className="shop-button" onClick={share}>
              <Share2 size={20} /> {t("shop.share")}
            </button>
            <button
              type="button"
              className="shop-button shop-button--main area-grow"
              disabled={saving}
              onClick={save}
            >
              <Download size={20} /> {t("area.save")}
            </button>
          </div>
          <p className="shop-hint">{t("area.linkHint")}</p>
          <button type="button" className="shop-button" disabled={saving} onClick={toStudio}>
            <Shapes size={20} /> {t("design.fromArea")}
          </button>

          <h2>
            {t("area.places")} ({shown.length})
          </h2>
          <PlaceSearch
            label={t("area.add")}
            near={{ lat, lon }}
            onFound={(spot, label) => {
              if (metresApart(lat, lon, spot.lat, spot.lon) > radius * 1000) {
                notify(t("area.tooFar"), { tone: "error" });
                return;
              }
              const id = `own-${spot.lat.toFixed(6)},${spot.lon.toFixed(6)}`;
              const place = {
                ...spot,
                id,
                name: label?.split(",")[0] ?? t("area.newPlace"),
                kind: "market" as const,
              };
              // What was just added is meant to be seen.
              change({ hide: hide.filter((part) => part !== place.kind) });
              setChanges((old) => ({
                edits: { ...old.edits, [id]: { on: true } },
                added: [place, ...old.added.filter((other) => other.id !== id)],
              }));
            }}
          />
          <p className="shop-hint" role="status">
            {raw === undefined
              ? t("area.loading")
              : raw === null
                ? t("area.failed")
                : t("area.placesHint")}
          </p>
          {KINDS.map((kind) => {
            const its = all.filter((place) => place.kind === kind);
            if (!its.length || hide.includes(kind)) return null;
            return (
              <fieldset key={kind} className="area-kind">
                <legend>{t(`area.kind.${kind}`)}</legend>
                {its.map((place) => (
                  <div key={place.id} className="area-row">
                    <input
                      type="checkbox"
                      checked={isOn(place.id)}
                      aria-label={place.name}
                      onChange={(event) => edit(place.id, { on: event.target.checked })}
                    />
                    <input
                      type="text"
                      maxLength={48}
                      aria-label={t("area.rename")}
                      value={changes.edits[place.id]?.name ?? place.name}
                      onChange={(event) => edit(place.id, { name: event.target.value })}
                    />
                    <span>{distanceText(place.metres)}</span>
                    {changes.edits[place.id]?.photo ? (
                      <button
                        type="button"
                        className="area-photo"
                        aria-label={t("area.removeLogo")}
                        onClick={() => edit(place.id, { photo: undefined })}
                      >
                        <Trash2 size={20} />
                      </button>
                    ) : (
                      <PhotoButton
                        label={t("area.logo")}
                        onPhoto={(file) => void addPhoto(place.id, file, 200)}
                      />
                    )}
                  </div>
                ))}
              </fieldset>
            );
          })}
        </section>
      </main>
      <Toaster />
    </div>
  );
}

export default function AreaPage() {
  return (
    <AppProviders>
      <AreaDesigner />
    </AppProviders>
  );
}
