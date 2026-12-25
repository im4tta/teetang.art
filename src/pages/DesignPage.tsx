/** Design Studio: anyone makes a map picture of their own, from a template or an empty page. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  Heart,
  ImagePlus,
  List,
  Lock,
  LockOpen,
  Map as MapIcon,
  Plus,
  QrCode,
  Redo2,
  Shapes,
  Trash2,
  Type,
  Undo2,
} from "lucide-react";
import Toaster from "@/components/ui/Toaster";
import { AppProviders } from "@/context/AppProviders";
import { useI18n } from "@/context/i18n/context";
import { RADII, readArea } from "@/features/area/areaLink";
import { distanceText } from "@/features/area/mainPlaces";
import { shrinkPhoto, usePhotos } from "@/features/area/photos";
import { drawDesign, type Supplies } from "@/features/design/drawDesign";
import { CheckField, ColorField, PickField } from "@/features/design/Fields";
import { readFont, useFonts } from "@/features/design/fonts";
import ItemPanel, { Icons } from "@/features/design/ItemPanel";
import {
  code,
  icon,
  image,
  list,
  mapItem,
  newId,
  OUTLINES,
  PATTERNS,
  readDesign,
  resized,
  shape,
  SIZES,
  text,
  WIDE,
  type Design,
  type Item,
  type Part,
  type Size,
} from "@/features/design/model";
import { outlinePath } from "@/features/design/outlines";
import Sheet from "@/features/design/Sheet";
import {
  allDesigns,
  keepDesign,
  openDesign,
  removeDesign,
  type Kept,
} from "@/features/design/store";
import { makeDesign, TEMPLATES, type About, type Say } from "@/features/design/templates";
import { useGround } from "@/features/design/useGround";
import { useHistory } from "@/features/design/useHistory";
import { useNear } from "@/features/design/useNear";
import PlaceSearch from "@/features/shop/PlaceSearch";
import { directionsUrl } from "@/features/shop/shopLink";
import { triggerDownloadBlob } from "@/services/export/fileDownloader";
import { createPdfBlobFromCanvas } from "@/services/export/pdfExporter";
import { notify } from "@/services/notify";
import { getQrCodeDataUrl } from "@/utils/qrCode";
import "@/styles/plate.css";
import "@/styles/shop.css";
import "@/styles/design.css";

const SIZE_NAMES = Object.keys(SIZES) as Size[];
const NOTHING: Supplies = {
  photos: new Map(),
  ground: null,
  codes: new Map(),
  near: [],
  photoHint: "",
};

/** The design on a canvas this many pixels wide. */
function pictureOf(design: Design, supplies: Supplies, wide: number): HTMLCanvasElement {
  const by = wide / WIDE;
  const canvas = Object.assign(document.createElement("canvas"), {
    width: wide,
    height: Math.round(SIZES[design.size].h * by),
  });
  const ctx = canvas.getContext("2d")!;
  ctx.scale(by, by);
  drawDesign(ctx, design, supplies);
  return canvas;
}

function Frame({ actions, children }: { actions?: ReactNode; children: ReactNode }) {
  const { t, lang, toggleLang } = useI18n();
  return (
    <div className="plate-page shop-page design-page">
      <header className="plate-header">
        <Link to="/" className="plate-brand" aria-label={t("plate.home")}>
          <img src="/assets/logo.svg" alt="" width={28} height={28} />
          <span>teetang.art</span>
        </Link>
        <h1 className="plate-header__title">{t("design.title")}</h1>
        {actions}
        <button
          type="button"
          className="plate-icon-btn plate-lang"
          onClick={toggleLang}
          aria-label={lang === "en" ? "Switch to Khmer" : "ប្ដូរទៅអង់គ្លេស"}
        >
          {lang === "en" ? "KH" : "EN"}
        </button>
      </header>
      {children}
      <Toaster />
    </div>
  );
}

const asNew = (design: Design): Kept => ({ id: newId(), at: Date.now(), look: "", design });

// ── Where to start ──

function TemplateLook({ design, letters }: { design: Design; letters: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { t } = useI18n();
  const hint = t("design.photoHere");
  useEffect(() => {
    const canvas = ref.current!;
    const by = 540 / WIDE;
    canvas.width = 540;
    canvas.height = SIZES[design.size].h * by;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(by, by);
    drawDesign(ctx, design, { ...NOTHING, photoHint: hint });
  }, [design, letters, hint]);
  return <canvas ref={ref} aria-hidden="true" />;
}

function Start({ onOpen }: { onOpen: (kept: Kept) => void }) {
  const { t, lang } = useI18n();
  const [about, setAbout] = useState<About>(() => {
    const from = readArea(window.location.search);
    const { lat, lon, radius, name, title, script, banner } = from;
    return { lat, lon, radius, place: name, title, line: script || banner };
  });
  const [kept, setKept] = useState<Kept[]>([]);
  useEffect(() => {
    allDesigns()
      .then(setKept)
      // Without storage there is nothing to go back to.
      .catch(() => {});
  }, []);
  useEffect(() => {
    document.title = `${t("design.title")} · teetang.art`;
  }, [t]);

  const say: Say = (key) => t(`design.say.${key}`);
  const looks = TEMPLATES.map((template) => ({
    template,
    design: makeDesign(template, about, say, about.place || t(`design.template.${template}`)),
  }));
  const letters = useFonts(
    { items: looks.flatMap(({ design }) => design.items), fonts: [] },
    false,
  );
  const begin = (design: Design) => onOpen(asNew(design));

  const read = async (file: File) => {
    const design = readDesign(await file.text());
    if (design) begin(design);
    else notify(t("design.badFile"), { tone: "error" });
  };

  return (
    <Frame>
      <main className="design-start">
        <h2>{t("design.start")}</h2>
        <p className="shop-hint">{t("design.startHint")}</p>
        <div className="design-about">
          <PlaceSearch
            label={t("shop.search")}
            near={about}
            onFound={(spot, label) =>
              setAbout({ ...about, ...spot, place: about.place || (label?.split(",")[0] ?? "") })
            }
          />
          <label className="shop-field">
            <span>{t("area.name")}</span>
            <input
              type="text"
              maxLength={60}
              value={about.place}
              onChange={(event) => setAbout({ ...about, place: event.target.value })}
            />
          </label>
        </div>
        <ul className="design-looks">
          {looks.map(({ template, design }) => (
            <li key={template}>
              <button type="button" onClick={() => begin(design)}>
                <TemplateLook design={design} letters={letters} />
                <b>{t(`design.template.${template}`)}</b>
              </button>
            </li>
          ))}
        </ul>
        <div className="design-mine">
          <h2>{t("design.mine")}</h2>
          <label className="design-btn">
            {t("design.openFile")}
            <input
              type="file"
              accept=".json,application/json"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void read(file);
              }}
            />
          </label>
        </div>
        <p className="shop-hint">{t(kept.length ? "design.mineHint" : "design.mineNone")}</p>
        <ul className="design-looks">
          {kept.map((one) => (
            <li key={one.id}>
              <button type="button" onClick={() => onOpen(one)}>
                <img src={one.look} alt="" />
                <b>{one.design.name}</b>
                <small>
                  {new Date(one.at).toLocaleDateString(lang === "km" ? "km-KH" : "en-GB")}
                </small>
              </button>
              <button
                type="button"
                className="design-remove"
                aria-label={`${t("design.delete")} ${one.design.name}`}
                onClick={() => {
                  if (!window.confirm(t("design.sure"))) return;
                  void removeDesign(one.id).then(() =>
                    setKept((old) => old.filter(({ id }) => id !== one.id)),
                  );
                }}
              >
                <Trash2 size={18} />
              </button>
            </li>
          ))}
        </ul>
      </main>
    </Frame>
  );
}

// ── The Studio itself ──

const TABS = ["add", "edit", "layers", "page", "place"] as const;
type Tab = (typeof TABS)[number];

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);

function Studio({ kept, onClose }: { kept: Kept; onClose: () => void }) {
  const { t, lang } = useI18n();
  const { now: design, change, undo, redo, canUndo, canRedo } = useHistory(kept.design);
  const [chosen, setChosen] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("add");
  const [saving, setSaving] = useState(false);
  const wordsRef = useRef<HTMLTextAreaElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const fontRef = useRef<HTMLInputElement>(null);
  const letters = useFonts(design, tab === "edit");
  const { ground, sharp } = useGround(design);
  const near = useNear(design, lang);
  const item = design.items.find(({ id }) => id === chosen);
  const tall = SIZES[design.size].h;

  // ── QR codes and photos ──
  const { lat, lon } = design;
  const links = design.items.flatMap((one) => (one.type === "code" ? [one.link] : []));
  const linkKey = JSON.stringify([...new Set(links)]);
  const [codes, setCodes] = useState<Map<string, string>>(() => new Map());
  useEffect(() => {
    let cancelled = false;
    const wanted = JSON.parse(linkKey) as string[];
    void Promise.all(
      wanted.map(
        async (link) =>
          [link, await getQrCodeDataUrl(link.trim() || directionsUrl({ lat, lon }), 480)] as const,
      ),
    ).then((made) => !cancelled && setCodes(new Map(made)));
    return () => {
      cancelled = true;
    };
  }, [linkKey, lat, lon]);
  const urls = useMemo(
    () => [
      ...new Set([
        ...design.items.flatMap((one) => (one.type === "image" && one.photo ? [one.photo] : [])),
        ...[...codes.values()].filter(Boolean),
      ]),
    ],
    [design.items, codes],
  );
  const photos = usePhotos(urls);
  const supplies: Supplies = {
    photos,
    ground,
    codes,
    near: near.chosen,
    photoHint: t("design.photoHere"),
  };

  // ── Kept as it is made ──
  const latest = useRef(supplies);
  useEffect(() => {
    latest.current = supplies;
  });
  const [keptAt, setKeptAt] = useState<"yes" | "no" | "">("");
  useEffect(() => {
    const timer = setTimeout(() => {
      const look = pictureOf(design, latest.current, 360).toDataURL("image/webp", 0.75);
      keepDesign({ id: kept.id, at: Date.now(), look, design }).then(
        () => setKeptAt("yes"),
        () => setKeptAt("no"),
      );
    }, 700);
    return () => clearTimeout(timer);
  }, [design, kept.id, ground, photos]);
  useEffect(() => {
    document.title = `${design.name} · teetang.art`;
  }, [design.name]);

  // ── Changes ──
  const put = (part: Partial<Design>, step?: string) =>
    change((old) => ({ ...old, ...part }), step);
  const edit = (id: string, part: Part, step?: string) =>
    change(
      (old) => ({
        ...old,
        items: old.items.map((one) => (one.id === id ? ({ ...one, ...part } as Item) : one)),
      }),
      step,
    );
  const choose = (id: string | null) => {
    setChosen(id);
    if (id) setTab("edit");
    else if (tab === "edit") setTab("add");
  };
  const add = (made: Item) => {
    change((old) => ({ ...old, items: [...old.items, made] }));
    choose(made.id);
  };
  const remove = (id: string) => {
    change((old) => ({ ...old, items: old.items.filter((one) => one.id !== id) }));
    choose(null);
  };
  const copy = (one: Item) => {
    // One real map to a page.
    if (one.type === "map") return;
    add({ ...one, id: newId(), x: Math.min(WIDE, one.x + 30), y: Math.min(tall, one.y + 30) });
  };
  const lift = (id: string, by: 1 | -1) =>
    change((old) => {
      const from = old.items.findIndex((one) => one.id === id);
      const to = from + by;
      if (to < 0 || to >= old.items.length) return old;
      const items = [...old.items];
      [items[from], items[to]] = [items[to]!, items[from]!];
      return { ...old, items };
    });

  const keys = useRef((_event: KeyboardEvent) => {});
  useEffect(() => {
    keys.current = (event) => {
      if (isTyping(event.target)) return;
      const key = event.key.toLowerCase();
      const act = (run: () => void) => {
        event.preventDefault();
        run();
      };
      if (event.ctrlKey || event.metaKey) {
        if (key === "y" || (key === "z" && event.shiftKey)) act(redo);
        else if (key === "z") act(undo);
        else if (key === "d" && item) act(() => copy(item));
        return;
      }
      if (!item) return;
      if (key === "escape") return act(() => choose(null));
      if (item.locked) return;
      if (key === "delete" || key === "backspace") return act(() => remove(item.id));
      const [dx, dy] = (
        { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] } as Record<
          string,
          [number, number]
        >
      )[key] ?? [0, 0];
      if (!dx && !dy) return;
      const by = event.shiftKey ? 10 : 1;
      act(() => edit(item.id, { x: item.x + dx * by, y: item.y + dy * by }, `${item.id}-arrows`));
    };
  });
  useEffect(() => {
    const press = (event: KeyboardEvent) => keys.current(event);
    document.addEventListener("keydown", press);
    return () => document.removeEventListener("keydown", press);
  }, []);

  const takePhoto = async (file: File) => {
    try {
      const photo = await shrinkPhoto(file, 1800);
      if (item?.type === "image") return edit(item.id, { photo });
      const { width, height } = await createImageBitmap(await (await fetch(photo)).blob());
      const by = Math.min(640 / width, 640 / height);
      add(image("rect", WIDE / 2, tall / 2, width * by, height * by, { photo }));
    } catch {
      notify(t("area.badPhoto"), { tone: "error" });
    }
  };
  const takeFont = async (file: File) => {
    try {
      if (file.size > 6_000_000) throw new Error("too big");
      const font = await readFont(file);
      const fonts = [...design.fonts.filter(({ name }) => name !== font.name), font];
      change((old) => ({
        ...old,
        fonts,
        items: old.items.map((one) =>
          one.id === chosen && "font" in one ? { ...one, font: font.name } : one,
        ),
      }));
    } catch {
      notify(t("design.badFont"), { tone: "error" });
    }
  };

  const fileName =
    design.name.replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "design";
  const save = async (kind: "png" | "jpeg" | "pdf") => {
    setSaving(true);
    try {
      await document.fonts.ready;
      const { pixels, cm } = SIZES[design.size];
      const map = await sharp(pixels / WIDE);
      const canvas = pictureOf(design, { ...supplies, ground: map, photoHint: "" }, pixels);
      const blob =
        kind === "pdf"
          ? createPdfBlobFromCanvas(canvas, { widthCm: cm[0], heightCm: cm[1] })
          : await new Promise<Blob>((resolve, reject) =>
              canvas.toBlob(
                (made) => (made ? resolve(made) : reject(new Error("no picture"))),
                `image/${kind}`,
                0.93,
              ),
            );
      if (design.items.some((one) => one.type === "image" && !one.photo && !one.hidden)) {
        notify(t("design.emptyPhoto"));
      }
      await triggerDownloadBlob(blob, `${fileName}.${kind === "jpeg" ? "jpg" : kind}`);
    } catch {
      notify(t("shop.failed"), { tone: "error" });
    } finally {
      setSaving(false);
    }
  };
  const saveFile = () =>
    void triggerDownloadBlob(
      new Blob([JSON.stringify({ teetang: 1, design })], { type: "application/json" }),
      `${fileName}.teetang.json`,
    );

  const swatches = useMemo(() => {
    const used = design.items.flatMap((one) =>
      ["color", "fill", "fill2", "edge", "accent", "ink"].flatMap((key) => {
        const value = (one as unknown as Record<string, unknown>)[key];
        return typeof value === "string" && value ? [value.toLowerCase()] : [];
      }),
    );
    return [...new Set([design.color, ...used, "#ffffff", "#1b1a17"])].slice(0, 8);
  }, [design.items, design.color]);

  const nameOf = (one: Item) =>
    one.type === "text"
      ? one.text.split("\n")[0] || t("design.type.text")
      : t(`design.type.${one.type}`);
  const hasMap = design.items.some(({ type }) => type === "map");
  const middle = [WIDE / 2, tall / 2] as const;

  return (
    <Frame
      actions={
        <>
          <button
            type="button"
            className="plate-icon-btn"
            aria-label={t("design.undo")}
            disabled={!canUndo}
            onClick={undo}
          >
            <Undo2 size={20} />
          </button>
          <button
            type="button"
            className="plate-icon-btn"
            aria-label={t("design.redo")}
            disabled={!canRedo}
            onClick={redo}
          >
            <Redo2 size={20} />
          </button>
        </>
      }
    >
      <main className="design-main">
        <section className="design-stage">
          <Sheet
            design={design}
            supplies={supplies}
            letters={letters}
            selected={item}
            onSelect={choose}
            onEditWords={() => {
              setTab("edit");
              wordsRef.current?.focus();
              wordsRef.current?.select();
            }}
            onChange={edit}
          />
          {item && (
            <div className="design-tools" role="group" aria-label={nameOf(item)}>
              <button type="button" aria-label={t("design.up")} onClick={() => lift(item.id, 1)}>
                <ArrowUp size={20} />
              </button>
              <button type="button" aria-label={t("design.down")} onClick={() => lift(item.id, -1)}>
                <ArrowDown size={20} />
              </button>
              <button
                type="button"
                aria-label={t("design.middleX")}
                onClick={() => edit(item.id, { x: middle[0] })}
              >
                <AlignCenterVertical size={20} />
              </button>
              <button
                type="button"
                aria-label={t("design.middleY")}
                onClick={() => edit(item.id, { y: middle[1] })}
              >
                <AlignCenterHorizontal size={20} />
              </button>
              <button
                type="button"
                aria-label={t(item.locked ? "design.unlock" : "design.lock")}
                onClick={() => edit(item.id, { locked: !item.locked })}
              >
                {item.locked ? <Lock size={20} /> : <LockOpen size={20} />}
              </button>
              {item.type !== "map" && (
                <button type="button" aria-label={t("design.copy")} onClick={() => copy(item)}>
                  <Copy size={20} />
                </button>
              )}
              <button type="button" aria-label={t("design.delete")} onClick={() => remove(item.id)}>
                <Trash2 size={20} />
              </button>
            </div>
          )}
        </section>

        <section className="design-panel">
          <div className="design-tabs" role="group" aria-label={t("design.title")}>
            {TABS.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={tab === name}
                onClick={() => setTab(name)}
              >
                {t(`design.tab.${name}`)}
              </button>
            ))}
          </div>

          {tab === "add" && (
            <>
              <div className="design-add">
                <button
                  type="button"
                  onClick={() => add(text(t("design.newText"), ...middle, 700, 72))}
                >
                  <Type /> {t("design.type.text")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChosen(null);
                    photoRef.current?.click();
                  }}
                >
                  <ImagePlus /> {t("design.type.image")}
                </button>
                <button
                  type="button"
                  disabled={hasMap}
                  onClick={() => add(mapItem("round", ...middle, 760, 620, "paper"))}
                >
                  <MapIcon /> {t("design.type.map")}
                </button>
                <button type="button" onClick={() => add(list(...middle, 640, 30))}>
                  <List /> {t("design.type.list")}
                </button>
                <button type="button" onClick={() => add(code(...middle, 260))}>
                  <QrCode /> {t("design.type.code")}
                </button>
              </div>
              <h2>
                <Shapes size={18} /> {t("design.shapes")}
              </h2>
              <div className="design-icons">
                {OUTLINES.map((outline) => (
                  <button
                    key={outline}
                    type="button"
                    aria-label={t(`design.outline.${outline}`)}
                    onClick={() =>
                      add(
                        outline === "line"
                          ? shape("line", ...middle, 500, 6, "#c0392b")
                          : shape(
                              outline,
                              ...middle,
                              320,
                              outline === "pill" ? 110 : 320,
                              "#c0392b",
                            ),
                      )
                    }
                  >
                    <OutlineLook outline={outline} />
                  </button>
                ))}
              </div>
              <h2>
                <Heart size={18} /> {t("design.icons")}
              </h2>
              <Icons onPick={(name) => add(icon(name, ...middle, 120, "#1b1a17"))} />
            </>
          )}

          {tab === "edit" &&
            (item ? (
              <ItemPanel
                item={item}
                ownFonts={design.fonts.map(({ name }) => name)}
                swatches={swatches}
                wordsRef={wordsRef}
                onChange={(part, step) => edit(item.id, part, step)}
                onPhoto={() => photoRef.current?.click()}
                onFont={() => fontRef.current?.click()}
              />
            ) : (
              <p className="shop-hint">{t("design.pickOne")}</p>
            ))}

          {tab === "layers" && (
            <ul className="design-layers">
              {[...design.items].reverse().map((one) => (
                <li key={one.id} data-chosen={one.id === chosen}>
                  <button type="button" className="design-layer" onClick={() => choose(one.id)}>
                    {nameOf(one)}
                  </button>
                  <button
                    type="button"
                    aria-label={`${t("design.up")}: ${nameOf(one)}`}
                    onClick={() => lift(one.id, 1)}
                  >
                    <ArrowUp size={18} />
                  </button>
                  <button
                    type="button"
                    aria-label={`${t(one.hidden ? "design.show" : "design.hide")}: ${nameOf(one)}`}
                    onClick={() => edit(one.id, { hidden: !one.hidden })}
                  >
                    {one.hidden ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                  <button
                    type="button"
                    aria-label={`${t(one.locked ? "design.unlock" : "design.lock")}: ${nameOf(one)}`}
                    onClick={() => edit(one.id, { locked: !one.locked })}
                  >
                    {one.locked ? <Lock size={18} /> : <LockOpen size={18} />}
                  </button>
                </li>
              ))}
              {!design.items.length && <li className="shop-hint">{t("design.empty")}</li>}
            </ul>
          )}

          {tab === "page" && (
            <div className="design-fields">
              <label className="design-words">
                <span>{t("design.name")}</span>
                <input
                  type="text"
                  maxLength={60}
                  value={design.name}
                  onChange={(event) => put({ name: event.target.value }, "name")}
                />
              </label>
              <PickField
                label={t("design.size")}
                value={design.size}
                options={SIZE_NAMES}
                nameOf={(size) => t(`design.size.${size}`)}
                onChange={(size) => change((old) => resized(old, size))}
              />
              <ColorField
                label={t("design.paper")}
                value={design.color}
                swatches={swatches}
                onChange={(color) => put({ color }, "paper")}
              />
              <ColorField
                label={t("design.fill2")}
                value={design.color2}
                none
                swatches={swatches}
                onChange={(color2) => put({ color2 }, "paper2")}
              />
              <PickField
                label={t("design.pattern")}
                value={design.pattern}
                options={PATTERNS}
                nameOf={(pattern) => t(`design.pattern.${pattern}`)}
                onChange={(pattern) => put({ pattern })}
              />
              {design.pattern !== "none" && (
                <ColorField
                  label={t("design.patternColor")}
                  value={design.patternColor}
                  swatches={swatches}
                  onChange={(patternColor) => put({ patternColor }, "pattern")}
                />
              )}
            </div>
          )}

          {tab === "place" && (
            <div className="design-fields">
              <p className="shop-hint">{t("design.placeHint")}</p>
              <PlaceSearch
                label={t("shop.search")}
                near={design}
                onFound={(spot, label) =>
                  put({ ...spot, near: {}, place: design.place || (label?.split(",")[0] ?? "") })
                }
              />
              <label className="design-words">
                <span>{t("area.name")}</span>
                <input
                  type="text"
                  maxLength={60}
                  value={design.place}
                  onChange={(event) => put({ place: event.target.value }, "place")}
                />
              </label>
              <PickField
                label={t("area.radius")}
                value={String(design.radius)}
                options={RADII.map(String)}
                nameOf={(km) => `${km} ${t("area.km")}`}
                onChange={(km) => put({ radius: Number(km) })}
              />
              {(hasMap || design.items.some(({ type }) => type === "list")) && (
                <>
                  <p className="shop-hint" role="status">
                    {t(
                      near.state === "loading"
                        ? "area.loading"
                        : near.state === "failed"
                          ? "design.nearFailed"
                          : "area.placesHint",
                    )}
                  </p>
                  {near.offered.map((place) => (
                    <div key={place.id} className="design-near">
                      <CheckField
                        label=""
                        name={place.name}
                        value={near.isOn(place.id)}
                        onChange={(on) =>
                          put({
                            near: { ...design.near, [place.id]: { ...design.near[place.id], on } },
                          })
                        }
                      />
                      <input
                        type="text"
                        maxLength={48}
                        aria-label={t("area.rename")}
                        value={design.near[place.id]?.name ?? place.name}
                        onChange={(event) =>
                          put(
                            {
                              near: {
                                ...design.near,
                                [place.id]: { ...design.near[place.id], name: event.target.value },
                              },
                            },
                            `near-${place.id}`,
                          )
                        }
                      />
                      <span>{distanceText(place.metres)}</span>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          <div className="design-save">
            <button
              type="button"
              className="design-btn design-btn--main"
              disabled={saving}
              onClick={() => void save("png")}
            >
              <Download size={20} /> {t("area.save")}
            </button>
            <button
              type="button"
              className="design-btn"
              disabled={saving}
              onClick={() => void save("jpeg")}
            >
              JPG
            </button>
            <button
              type="button"
              className="design-btn"
              disabled={saving}
              onClick={() => void save("pdf")}
            >
              PDF
            </button>
            <button type="button" className="design-btn" onClick={saveFile}>
              {t("design.saveFile")}
            </button>
            <button type="button" className="design-btn" onClick={onClose}>
              <Plus size={18} /> {t("design.others")}
            </button>
          </div>
          <p className="shop-hint" role="status">
            {t(keptAt === "no" ? "design.notKept" : "design.kept")}
          </p>
        </section>
      </main>
      <input
        ref={photoRef}
        className="visually-hidden"
        type="file"
        accept="image/*"
        tabIndex={-1}
        aria-label={t("design.choosePhoto")}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void takePhoto(file);
        }}
      />
      <input
        ref={fontRef}
        className="visually-hidden"
        type="file"
        accept=".ttf,.otf,.woff,.woff2"
        tabIndex={-1}
        aria-label={t("design.ownFont")}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void takeFont(file);
        }}
      />
    </Frame>
  );
}

function OutlineLook({ outline }: { outline: (typeof OUTLINES)[number] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current!.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 32, 32);
    ctx.clearRect(-32, -32, 64, 64);
    ctx.fillStyle = "#c0392b";
    const h = { line: 6, pill: 26, ribbon: 26 }[outline as string] ?? 52;
    ctx.fill(outlinePath(outline, 56, h));
  }, [outline]);
  return <canvas ref={ref} width={64} height={64} aria-hidden="true" />;
}

function DesignStudio() {
  const asked = new URLSearchParams(window.location.search).get("d");
  // Until storage has answered nothing is shown.
  const [open, setOpen] = useState<Kept | null | undefined>(asked ? undefined : null);
  useEffect(() => {
    if (!asked) return;
    let cancelled = false;
    openDesign(asked).then(
      (kept) => !cancelled && setOpen((old) => old ?? kept ?? null),
      () => !cancelled && setOpen((old) => old ?? null),
    );
    return () => {
      cancelled = true;
    };
  }, [asked]);
  const go = (kept: Kept | null) => {
    window.history.replaceState(
      window.history.state,
      "",
      kept ? `/design?d=${kept.id}` : "/design",
    );
    setOpen(kept);
    window.scrollTo(0, 0);
  };
  if (open === undefined) return null;
  return open ? (
    <Studio key={open.id} kept={open} onClose={() => go(null)} />
  ) : (
    <Start onOpen={go} />
  );
}

export default function DesignPage() {
  return (
    <AppProviders>
      <DesignStudio />
    </AppProviders>
  );
}
