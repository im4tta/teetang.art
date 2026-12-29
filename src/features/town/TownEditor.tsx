/** A town in 3D: first drawn as a plan, then built, to look at, measure and change. */
import { useCallback, useEffect, useReducer, useRef, useState, type PointerEvent } from "react";
import {
  Bridge,
  Building2,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Eraser,
  Hand,
  House,
  Maximize,
  Minus,
  Moon,
  MousePointer2,
  MoveHorizontal,
  MoveVertical,
  Navigation2,
  Orbit,
  Palette,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Route,
  Ruler,
  Share2,
  Sun,
  Sunset,
  Trash2,
  TreePalm,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useI18n } from "@/context/i18n/context";
import { triggerDownloadBlob } from "@/services/export/fileDownloader";
import { notify } from "@/services/notify";
import { shareOrCopy, SITE_URL } from "@/services/share/shareSheet";
import { drafting, thumbnail } from "./blueprint";
import { paints, styleOf } from "./models";
import { pack } from "./parcel";
import {
  fitChange,
  FLOOR,
  inward,
  outward,
  NO_WORK,
  standing,
  STYLES,
  townQuery,
  type Change,
  type Flat,
  type SavedTown,
  type Shape,
  type Style,
  type Thing,
  type Work,
} from "./plan";
import ProjectCard from "./ProjectCard";
import { between, projectOf, workOf } from "./projects";
import { survey, treeSize, type Survey } from "./survey";
import { LIGHTS, TownScene, type Light } from "./TownScene";
import TownShow from "./TownShow";

const TOOLS = [
  ["orbit", Orbit],
  ["pan", Hand],
  ["select", MousePointer2],
  ["measure", Ruler],
  ["erase", Eraser],
  ["house", House],
  ["tower", Building2],
  ["tree", TreePalm],
  ["bridge", Bridge],
  ["road", Route],
] as const satisfies readonly (readonly [string, LucideIcon])[];
type Tool = (typeof TOOLS)[number][0];
const LAMPS = { day: Sun, dusk: Sunset, night: Moon } as const;

const COLOURS = [
  "#f7efda", "#ffffff", "#cfdcec", "#dedee2", "#e6d6b4", "#cdeadb",
  "#a5cf5f", "#f0c057", "#e8824a", "#d4574b", "#a88bc9", "#3d7fd6",
]; // prettier-ignore
const CREDIT = "© OpenStreetMap contributors · OpenFreeMap · Google Open Buildings";
/** Milliseconds the plan takes to be drawn. */
const DRAWING = 5200;
/** Pixels a finger may slip in a tap. */
const SLIP = 7;
const MOST_UNDO = 100;
/** Pixels from the middle of a thing to its nearest grips. */
const GRIP = 46;

interface History {
  past: Work[];
  now: Work;
  future: Work[];
}
type Step = { do: Work } | "undo" | "redo";

function turnPage({ past, now, future }: History, step: Step): History {
  if (step === "undo")
    return past.length
      ? { past: past.slice(0, -1), now: past[past.length - 1]!, future: [now, ...future] }
      : { past, now, future };
  if (step === "redo")
    return future.length
      ? { past: [...past, now], now: future[0]!, future: future.slice(1) }
      : { past, now, future };
  return { past: [...past.slice(1 - MOST_UNDO), now], now: step.do, future: [] };
}

const changed = (work: Work, id: string, change: Change): Work => ({
  ...work,
  changes: { ...work.changes, [id]: fitChange({ ...work.changes[id], ...change }) },
});

function without(work: Work, id: string): Work {
  if (!work.added.some((thing) => thing.id === id)) return changed(work, id, { gone: true });
  const { [id]: _, ...changes } = work.changes;
  return { changes, added: work.added.filter((thing) => thing.id !== id) };
}

const metres = (value: number) => (value < 10 ? value.toFixed(1) : String(Math.round(value)));
const apart = (a: Flat, b: Flat) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Degrees that the houses near a spot are turned, for a new one to stand in line. */
function lineUp(things: Thing[], [x, z]: Flat) {
  let [turn, best] = [0, 120];
  for (const thing of things) {
    if (thing.kind === "tree" || thing.kind === "bridge") continue;
    const far = Math.hypot(thing.x - x, thing.z - z);
    if (far < best) [turn, best] = [thing.turn, far];
  }
  return turn;
}

type Pull = "high" | "wide" | "deep" | "move";

export default function TownEditor({
  town,
  onKeep,
  onBack,
}: {
  town: SavedTown;
  onKeep: (town: SavedTown) => void;
  onBack: () => void;
}) {
  const { t, lang } = useI18n();
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const sheet = useRef<HTMLCanvasElement>(null);
  const scene = useRef<TownScene | null>(null);
  const [found, setFound] = useState<Survey | null>(null);
  const [state, setState] = useState<"drawing" | "open" | "failed">("drawing");
  const [again, setAgain] = useState(0);
  const [history, turn] = useReducer(turnPage, { past: [], now: town.work, future: [] });
  /** What a drag shows before it is let go. */
  const [draft, setDraft] = useState<Work | null>(null);
  const [approved, setApproved] = useState(town.approved);
  const [picture, setPicture] = useState(town.picture);
  const [tool, setTool] = useState<Tool>("orbit");
  const [above, setAbove] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [colouring, setColouring] = useState<"wall" | "roof" | null>(null);
  const [ends, setEnds] = useState<Flat[]>([]);
  /** How the next bridge is to be held up. */
  const [style, setStyle] = useState<Style>("one");
  /** What is planned, or only what is there now. */
  const [planned, setPlanned] = useState(true);
  const [light, setLight] = useState<Light>("day");
  /** The scene, while it shows the plan by itself. */
  const [showing, setShowing] = useState<TownScene | null>(null);
  const skip = useRef(false);
  const work = planned ? (draft ?? history.now) : NO_WORK;
  const some = history.now.added.length + Object.keys(history.now.changes).length > 0;

  const things = found && standing(found.things, work);
  const thing = things?.find(({ id }) => id === selected) ?? null;

  const act = (next: Work) => {
    turn({ do: next });
    setApproved(false);
    setPlanned(true);
  };
  const pickTool = (next: Tool) => {
    setTool(next);
    setEnds([]);
    if (next !== "select") setSelected(null);
    setColouring(null);
  };

  // Fetch, draw the plan, and build the town meanwhile.
  const { lat, lon, radius } = town;
  useEffect(() => {
    const stop = new AbortController();
    const { signal } = stop;
    skip.current = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let made: TownScene | null = null;
    const open = async () => {
      const { clientWidth, clientHeight } = stage.current!;
      const draw = drafting(sheet.current!, clientWidth, clientHeight, Math.min(2, devicePixelRatio)); // prettier-ignore
      const read = await survey({ lat, lon }, radius, document.documentElement.lang, signal);
      signal.throwIfAborted();
      made = new TownScene(canvas.current!);
      scene.current = made;
      const upTo = draw(read);
      const drawn = new Promise<void>((done) => {
        const began = performance.now();
        const go = () => {
          if (signal.aborted) return done();
          const part = skip.current ? 1 : (performance.now() - began) / DRAWING;
          if (upTo(part)) done();
          else requestAnimationFrame(go);
        };
        requestAnimationFrame(go);
      });
      await Promise.all([made.build(read, signal), drawn]);
      signal.throwIfAborted();
      made.frameAll(false, true);
      setPicture((old) => old ?? thumbnail(read));
      setFound(read);
      setState("open");
      made.rise();
    };
    open().catch(() => {
      if (!signal.aborted) setState("failed");
    });
    return () => {
      stop.abort();
      made?.dispose();
      scene.current = null;
    };
  }, [lat, lon, radius, again]);

  useEffect(() => {
    if (state === "open" && !showing) scene.current?.show(work);
  }, [work, state, showing]);
  useEffect(() => {
    if (state === "open") scene.current?.light(light);
  }, [light, state]);
  useEffect(() => {
    if (state === "open") scene.current?.select(selected);
  }, [selected, work, state]);
  useEffect(() => scene.current?.measure(ends), [ends]);
  useEffect(() => scene.current?.drags(tool === "pan"), [tool, state]);

  // Kept on this device a moment after the last change.
  const keep = useRef(onKeep);
  useEffect(() => {
    keep.current = onKeep;
  });
  const saved = useRef<SavedTown | null>(null);
  useEffect(() => {
    if (state !== "open") return;
    const next = { ...town, work: history.now, approved, picture };
    saved.current = next;
    const wait = window.setTimeout(() => {
      keep.current(next);
      saved.current = null;
    }, 400);
    return () => window.clearTimeout(wait);
    // The town itself is what is being kept.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history.now, approved, picture, state]);
  useEffect(() => {
    const now = () => {
      if (saved.current) keep.current(saved.current);
      saved.current = null;
    };
    window.addEventListener("pagehide", now);
    return () => {
      window.removeEventListener("pagehide", now);
      now();
    };
  }, []);

  // Labels and grips follow what they belong to.
  const bubble = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLDivElement>(null);
  const needle = useRef<HTMLSpanElement>(null);
  const grips = useRef<Record<string, HTMLButtonElement | null>>({});
  const follow = useCallback(() => {
    const view = scene.current;
    if (!view) return;
    const put = (element: HTMLElement | null | undefined, x: number, y: number) => {
      if (!element) return;
      element.style.left = `${x}px`;
      element.style.top = `${y}px`;
    };
    if (thing) {
      // On a small thing the grips keep a finger's room between them.
      const foot = view.screen([thing.x, 0, thing.z]);
      const top = view.screen([thing.x, thing.high, thing.z]);
      const high = Math.min(top.y, foot.y - GRIP * 1.7);
      put(bubble.current, top.x, high);
      put(grips.current.high, top.x, high);
      for (const side of [-1, 1])
        for (const [name, at] of [
          ["wide", [(side * thing.wide) / 2, 0]],
          ["deep", [0, (side * thing.deep) / 2]],
        ] as [string, Flat][]) {
          const [x, z] = outward(thing, at);
          const seen = view.screen([x, 0, z]);
          const [dx, dy] = [seen.x - foot.x, seen.y - foot.y];
          const more = Math.max(1, GRIP / (Math.hypot(dx, dy) || 1));
          put(grips.current[`${name}${side}`], foot.x + dx * more, foot.y + dy * more);
        }
      const { clientWidth = 0 } = stage.current ?? {};
      const at = bubble.current;
      if (at) {
        // Never past the edge of a small screen, nor under the buttons above.
        const half = at.offsetWidth / 2 + 8;
        at.style.left = `${Math.min(clientWidth - half, Math.max(half, parseFloat(at.style.left)))}px`;
        at.style.top = `${Math.max(at.offsetHeight + 84, parseFloat(at.style.top))}px`;
      }
    }
    if (ends.length === 2) {
      const { x, y } = view.screen([
        (ends[0]![0] + ends[1]![0]) / 2,
        1,
        (ends[0]![1] + ends[1]![1]) / 2,
      ]);
      put(label.current, x, y);
    }
    if (needle.current) needle.current.style.rotate = `${-view.bearing}deg`;
  }, [thing, ends]);
  useEffect(() => {
    if (scene.current) scene.current.onView = follow;
    follow();
  }, [follow, state, colouring]);

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || state !== "open" || showing) return;
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && (key === "z" || key === "y")) {
        event.preventDefault();
        turn(key === "y" || event.shiftKey ? "redo" : "undo");
        setApproved(false);
      } else if (key === "escape") {
        setSelected(null);
        setEnds([]);
      } else if ((key === "delete" || key === "backspace") && selected) {
        turn({ do: without(history.now, selected) });
        setApproved(false);
        setSelected(null);
      }
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [state, selected, showing, history.now]);

  const put = (
    kind: "house" | "tower" | "tree" | "bridge",
    shape: Pick<Shape, "x" | "z"> & Partial<Shape>,
    more = {},
  ) => {
    // prettier-ignore
    const id = `a${crypto.randomUUID().slice(0, 8)}`;
    const size = {
      house: { wide: 11, deep: 8, high: 6.4 },
      tower: { wide: 24, deep: 20, high: 48 },
      tree: treeSize(1.2, true),
      bridge: { wide: 60, deep: 11, high: 8 },
    }[kind];
    act({
      ...history.now,
      added: [...history.now.added, { id, kind, turn: 0, ...size, ...shape, ...more }],
    });
  };

  const tap = (x: number, y: number) => {
    const view = scene.current!;
    if (tool === "orbit" || tool === "pan" || tool === "select") {
      const id = view.hit(x, y);
      if (id && tool !== "select") setTool("select");
      setColouring(null);
      return setSelected(id);
    }
    if (tool === "erase") {
      const id = view.hit(x, y);
      return id ? act(without(history.now, id)) : undefined;
    }
    const spot = view.ground(x, y);
    if (!spot) return;
    if (tool === "measure" || tool === "bridge" || tool === "road") {
      if (ends.length !== 1) return setEnds([spot]);
      if (tool === "measure") return setEnds([ends[0]!, spot]);
      const [a] = ends as [Flat];
      const long = apart(a, spot);
      if (long < 12) return notify(t("town.bridgeShort"));
      // A road goes on from where it ended.
      setEnds(tool === "road" ? [spot] : []);
      const road = tool === "road";
      const wide = { one: 22, two: 22, arch: 16, hung: 11, plain: 11, road: 12 }[road ? "road" : style]; // prettier-ignore
      return put("bridge", {
        ...between(a, spot),
        deep: long < 110 && !road ? 11 : wide,
        high: road ? 1 : Math.min(long < 110 ? 9 : 16, long / 9),
        style: road ? "road" : style,
      });
    }
    put(
      tool,
      {
        x: spot[0],
        z: spot[1],
        turn: tool === "tree" ? Math.random() * 360 : lineUp(things!, spot),
      },
      tool === "tree" ? { palm: true } : {},
    );
  };

  /** A finger on the town: a tap does what the tool says, and the chosen thing can be moved. */
  const finger = useRef<{ id: number; x: number; y: number; slipped: boolean } | null>(null);
  const pull = useRef<{ what: Pull; id: string; from: Thing; x: number; y: number; spot: Flat | null } | null>(null); // prettier-ignore
  const latest = useRef<Work | null>(null);

  const grab = (event: PointerEvent, what: Pull) => {
    if (!thing) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    pull.current = {
      what,
      id: thing.id,
      from: thing,
      x: event.clientX,
      y: event.clientY,
      spot: scene.current!.ground(event.clientX, event.clientY, false),
    };
  };
  const drag = (event: PointerEvent) => {
    const held = pull.current;
    if (!held) return;
    const { what, id, from } = held;
    const spot = scene.current!.ground(event.clientX, event.clientY, what === "move");
    let change: Change | null = null;
    if (what === "high")
      change = { high: Math.max(2.4, from.high + (held.y - event.clientY) * scene.current!.climb(from)) }; // prettier-ignore
    else if (spot && what === "move" && held.spot)
      change = { x: from.x + spot[0] - held.spot[0], z: from.z + spot[1] - held.spot[1] };
    else if (spot && held.spot && what !== "move") {
      // By as much as the finger moved: the grip may stand off the wall.
      const side = what === "wide" ? 0 : 1;
      const out = (at: Flat) => Math.abs(inward(from, at)[side]);
      change = { [what]: Math.max(2, from[what] + 2 * (out(spot) - out(held.spot))) };
    }
    if (!change) return;
    latest.current = changed(history.now, id, change);
    setDraft(latest.current);
  };
  const letGo = () => {
    pull.current = null;
    if (latest.current) act(latest.current);
    latest.current = null;
    setDraft(null);
  };

  const down = (event: PointerEvent) => {
    if (state !== "open") return;
    if (finger.current) {
      // A second finger zooms.
      finger.current.slipped = true;
      return;
    }
    finger.current = { id: event.pointerId, x: event.clientX, y: event.clientY, slipped: false };
    const view = scene.current!;
    if (tool === "select" && selected && view.hit(event.clientX, event.clientY) === selected) {
      view.controls.enabled = false;
      grab(event, "move");
    }
  };
  const slide = (event: PointerEvent) => {
    const at = finger.current;
    if (!at || at.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - at.x, event.clientY - at.y) > SLIP) at.slipped = true;
    if (at.slipped) drag(event);
  };
  const up = (event: PointerEvent) => {
    const at = finger.current;
    if (!at || at.id !== event.pointerId) return;
    finger.current = null;
    if (scene.current) scene.current.controls.enabled = true;
    if (pull.current) {
      letGo();
      return;
    }
    if (!at.slipped && event.type === "pointerup" && event.button === 0)
      tap(event.clientX, event.clientY);
  };

  const resize = (change: Change) => thing && act(changed(history.now, thing.id, change));
  const original = found?.things.find(({ id }) => id === selected) ?? history.now.added.find(({ id }) => id === selected); // prettier-ignore
  const isResized = Boolean(
    thing &&
    original &&
    (["wide", "deep", "high"] as const).some((side) => thing[side] !== original[side]),
  );
  const title = town.name || t("town.unnamed");
  const count = things?.filter(({ kind }) => kind !== "tree" && kind !== "bridge").length ?? 0;
  const nameOf = ({ name, kind, style }: Thing) =>
    name ?? t(kind === "tree" ? "town.tree" : style === "road" ? "town.road" : kind === "bridge" ? "town.bridge" : kind === "house" ? "town.house" : "town.tower"); // prettier-ignore
  const paint = thing && paints(thing);
  const paintable = thing && thing.kind !== "mark" && thing.kind !== "tree" && thing.kind !== "bridge"; // prettier-ignore

  const save = async () => {
    try {
      await triggerDownloadBlob(await scene.current!.picture(title, CREDIT), "town.png");
    } catch {
      notify(t("shop.failed"), { tone: "error" });
    }
  };
  const share = async () => {
    // The changes go along in the link, unless it is an announced project as it was.
    const project = projectOf(town.project);
    const plain = project ? JSON.stringify(history.now) === JSON.stringify(workOf(project)) : !some;
    const query = townQuery({ ...town, key: undefined });
    const plan = plain ? "" : `#w=${await pack(history.now)}`;
    const outcome = await shareOrCopy({ title, url: `${SITE_URL}/town${query}${plan}` });
    if (outcome === "copied") notify(t("shop.copied"));
    if (outcome === "failed") notify(t("shop.failed"), { tone: "error" });
  };

  // On a phone it takes the place of the sizes, under the thumb.
  const small = window.innerWidth < 700;
  const palette = colouring && paint && (
    <div className="town-card town-colours">
      <div className="town-pair" role="group">
        {(["wall", "roof"] as const).map((part) => (
          <button
            key={part}
            type="button"
            aria-pressed={colouring === part}
            onClick={() => setColouring(part)}
          >
            {t(`town.${part}`)}
          </button>
        ))}
      </div>
      <div className="town-swatches">
        {COLOURS.map((colour, i) => (
          <button
            key={colour}
            type="button"
            aria-label={`${t("town.colour")} ${i + 1}`}
            aria-pressed={paint[colouring] === colour}
            style={{ color: colour }}
            onClick={() => resize({ [colouring]: colour })}
          />
        ))}
      </div>
    </div>
  );

  const Lamp = LAMPS[light];
  const road = thing && styleOf(thing) === "road";
  const styling = tool === "bridge" || (thing?.kind === "bridge" && !road);

  /** Now or later, the time of day and the showing; a phone has room for them below. */
  const plans = (
    <>
      {some && (
        <div className="town-pair town-when" role="group" aria-label={t("town.when")}>
          {[false, true].map((later) => (
            <button
              key={String(later)}
              type="button"
              aria-pressed={planned === later}
              onClick={() => {
                setPlanned(later);
                setSelected(null);
              }}
            >
              {t(later ? "town.future" : "town.today")}
            </button>
          ))}
        </div>
      )}
      <div className="town-pair">
        <button
          type="button"
          aria-label={`${t("town.light")}: ${t(`town.${light}`)}`}
          onClick={() => setLight(LIGHTS[(LIGHTS.indexOf(light) + 1) % LIGHTS.length]!)}
        >
          <Lamp size={20} />
        </button>
        <button
          type="button"
          aria-label={t("town.show")}
          onClick={() => {
            pickTool("orbit");
            setPlanned(true);
            setAbove(false);
            setShowing(scene.current);
          }}
        >
          <Play size={20} />
        </button>
      </div>
    </>
  );

  const step = (Icon: LucideIcon, name: string, go: Parameters<TownScene["step"]>[0]) => (
    <button type="button" aria-label={name} onClick={() => scene.current?.step(go)}>
      <Icon size={20} />
    </button>
  );

  return (
    <main
      className="town-editor"
      ref={stage}
      data-state={state}
      data-tool={tool}
      data-above={above}
      data-light={light}
      data-showing={Boolean(showing)}
      lang={lang}
    >
      <div
        className="town-view"
        onPointerDownCapture={down}
        onPointerMove={slide}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <canvas ref={canvas} aria-label={title} />
      </div>

      {state !== "open" && (
        <div className="town-sheet">
          <canvas ref={sheet} />
          <h1>{title}</h1>
          {state === "failed" ? (
            <div className="town-card town-failed" role="alert">
              <p>{t("town.failed")}</p>
              <button
                type="button"
                className="town-build"
                onClick={() => {
                  setState("drawing");
                  setAgain(again + 1);
                }}
              >
                {t("town.again")}
              </button>
            </div>
          ) : (
            <>
              <p className="visually-hidden" role="status">
                {t("town.drawing")}
              </p>
              <button type="button" className="town-skip" onClick={() => (skip.current = true)}>
                {t("town.skip")}
              </button>
            </>
          )}
        </div>
      )}

      <button
        type="button"
        className="town-round town-back"
        aria-label={t("town.back")}
        onClick={onBack}
      >
        <ChevronLeft size={22} />
      </button>

      {state === "open" && showing && (
        <TownShow
          scene={showing}
          work={history.now}
          title={title}
          credit={CREDIT}
          planned={t(projectOf(town.project) ? "town.rough" : "town.planned")}
          onEnd={() => setShowing(null)}
        />
      )}

      {state === "open" && !showing && (
        <>
          <div className="town-info">
            <div className="town-card">
              <h1>{title}</h1>
              <p data-count={count}>
                {t("town.count")
                  .replace("{r}", radius < 1000 ? `${radius} m` : `${radius / 1000} km`)
                  .replace("{n}", count.toLocaleString("en"))}
              </p>
              <small>{t(approved ? "town.isApproved" : "town.notApproved")}</small>
            </div>
            {projectOf(town.project) && !thing && (
              <ProjectCard project={projectOf(town.project)!} />
            )}
            {small && palette}
            {thing && !(small && palette) && (
              <div className="town-card town-sizes">
                <h2>{t("town.sizeOf")}</h2>
                {(["high", "wide", "deep"] as const).map((side) => (
                  <div key={side}>
                    <span>
                      {t(`town.${side}`)} {metres(thing[side])} m
                      {side === "high" && thing.kind !== "tree" && thing.kind !== "bridge" && (
                        <small>
                          {t("town.floors").replace(
                            "{n}",
                            String(Math.max(1, Math.round(thing.high / FLOOR))),
                          )}
                        </small>
                      )}
                    </span>
                    {([-1, 1] as const).map((way) => (
                      <button
                        key={way}
                        type="button"
                        aria-label={`${t(way > 0 ? "town.more" : "town.less")}: ${t(`town.${side}`)}`}
                        onClick={() =>
                          resize({
                            [side]: Math.max(1, thing[side] + way * (side === "high" ? FLOOR : 1)),
                          })
                        }
                      >
                        {way > 0 ? <Plus size={18} /> : <Minus size={18} />}
                      </button>
                    ))}
                  </div>
                ))}
                <button
                  type="button"
                  className="town-original"
                  disabled={!isResized}
                  onClick={() =>
                    original &&
                    resize({ wide: original.wide, deep: original.deep, high: original.high })
                  }
                >
                  {t("town.original")}
                </button>
              </div>
            )}
          </div>

          <div className="town-top">
            <div className="town-pair">
              <button
                type="button"
                aria-label={t("town.undo")}
                disabled={!history.past.length}
                onClick={() => {
                  turn("undo");
                  setApproved(false);
                }}
              >
                <Undo2 size={20} />
              </button>
              <button
                type="button"
                aria-label={t("town.redo")}
                disabled={!history.future.length}
                onClick={() => {
                  turn("redo");
                  setApproved(false);
                }}
              >
                <Redo2 size={20} />
              </button>
            </div>
            <button
              type="button"
              className="town-approve"
              aria-pressed={approved}
              onClick={() => setApproved(!approved)}
            >
              <Check size={18} /> {t(approved ? "town.approved" : "town.approve")}
            </button>
            <div className="town-pair town-views" role="group" aria-label={t("shop.view")}>
              {[false, true].map((flat) => (
                <button
                  key={String(flat)}
                  type="button"
                  aria-pressed={above === flat}
                  onClick={() => {
                    setAbove(flat);
                    scene.current?.frameAll(flat);
                  }}
                >
                  {flat ? "2D" : "3D"}
                </button>
              ))}
            </div>
            {!small && plans}
            <div className="town-pair">
              <button
                type="button"
                aria-label={t("town.whole")}
                onClick={() => scene.current?.frameAll(above)}
              >
                <Maximize size={20} />
              </button>
              <button
                type="button"
                aria-label={t("town.north")}
                onClick={() => scene.current?.step({ north: true })}
              >
                <span ref={needle} className="town-needle">
                  <Navigation2 size={20} />
                </span>
              </button>
            </div>
            <div className="town-steps">
              {step(Plus, t("town.zoomIn"), { zoom: 1.4 })}
              {step(Minus, t("town.zoomOut"), { zoom: 1 / 1.4 })}
              {step(RotateCcw, t("town.turnLeft"), { turn: -30 })}
              {step(RotateCw, t("town.turnRight"), { turn: 30 })}
              {step(ChevronUp, t("town.tiltUp"), { tilt: -12 })}
              {step(ChevronDown, t("town.tiltDown"), { tilt: 12 })}
            </div>
            <div className="town-pair">
              <button type="button" aria-label={t("town.picture")} onClick={() => void save()}>
                <Camera size={20} />
              </button>
              <button type="button" aria-label={t("shop.share")} onClick={() => void share()}>
                <Share2 size={20} />
              </button>
            </div>
          </div>

          {thing && (
            <>
              <div ref={bubble} className="town-bubble">
                {!small && palette}
                <p className="town-card">
                  <strong>{nameOf(thing)}</strong>
                  <small>
                    {t("town.measure.of")
                      .replace("{h}", metres(thing.high))
                      .replace("{l}", metres(Math.max(thing.wide, thing.deep)))}
                  </small>
                </p>
                <div className="town-acts">
                  <button
                    type="button"
                    className="town-round"
                    aria-label={t("town.turnIt")}
                    onClick={() => resize({ turn: thing.turn + 15 })}
                  >
                    <RotateCcw size={18} />
                  </button>
                  <button
                    type="button"
                    className="town-round"
                    aria-label={t("town.turnItBack")}
                    onClick={() => resize({ turn: thing.turn - 15 })}
                  >
                    <RotateCw size={18} />
                  </button>
                  {paintable && (
                    <button
                      type="button"
                      className="town-round"
                      aria-label={t("town.colour")}
                      aria-pressed={Boolean(colouring)}
                      onClick={() => setColouring(colouring ? null : "wall")}
                    >
                      <Palette size={18} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="town-round"
                    aria-label={t("town.remove")}
                    onClick={() => {
                      act(without(history.now, thing.id));
                      setSelected(null);
                    }}
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </div>
              {(["high1", "wide-1", "wide1", "deep-1", "deep1"] as const).map((grip) => {
                const side = grip.slice(0, 4) as Pull & ("high" | "wide" | "deep");
                return (
                  <button
                    key={grip}
                    ref={(element) => {
                      grips.current[side === "high" ? "high" : grip] = element;
                    }}
                    type="button"
                    tabIndex={-1}
                    className="town-grip"
                    data-side={side}
                    aria-label={t(`town.${side}`)}
                    onPointerDown={(event) => grab(event, side)}
                    onPointerMove={drag}
                    onPointerUp={letGo}
                    onPointerCancel={letGo}
                  >
                    <span>
                      {side === "high" ? <MoveVertical size={14} /> : <MoveHorizontal size={14} />}
                    </span>
                  </button>
                );
              })}
            </>
          )}
          {ends.length === 2 && (
            <div ref={label} className="town-card town-distance" role="status">
              {apart(ends[0]!, ends[1]!) < 1000
                ? `${metres(apart(ends[0]!, ends[1]!))} m`
                : `${(apart(ends[0]!, ends[1]!) / 1000).toFixed(2)} km`}
            </div>
          )}

          <div className="town-foot">
            {small && !thing && <div className="town-plans">{plans}</div>}
            {styling && !(small && thing) && (
              <div className="town-styles" role="group" aria-label={t("town.styles")}>
                {STYLES.map((each) => (
                  <button
                    key={each}
                    type="button"
                    aria-pressed={(thing ? styleOf(thing) : style) === each}
                    onClick={() => (thing ? resize({ style: each }) : setStyle(each))}
                  >
                    {t(`town.style.${each}`)}
                  </button>
                ))}
              </div>
            )}
            <p className="town-tip">
              {t(
                ends.length === 1
                  ? "town.tip.end"
                  : tool === "select" && thing
                    ? "town.tip.chosen"
                    : `town.tip.${tool}`,
              )}
            </p>
            <div className="town-tools" role="toolbar" aria-label={t("town.tools")}>
              {TOOLS.map(([name, Icon]) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={tool === name}
                  onClick={() => pickTool(name)}
                >
                  <Icon size={20} />
                  <span>{t(`town.tool.${name}`)}</span>
                </button>
              ))}
            </div>
            <p className="town-credit">
              ©{" "}
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">
                OpenStreetMap
              </a>{" "}
              contributors · OpenFreeMap ·{" "}
              <a
                href="https://sites.research.google/gr/open-buildings/temporal/"
                target="_blank"
                rel="noopener"
              >
                Google Open Buildings
              </a>
            </p>
          </div>
        </>
      )}
    </main>
  );
}
