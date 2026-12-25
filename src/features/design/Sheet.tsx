/** The page being designed: tap to choose, drag to move, pull the handles to size and turn. */
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useI18n } from "@/context/i18n/context";
import { drawDesign, heightOf, type Supplies } from "./drawDesign";
import { SIZES, WIDE, type Design, type Item, type Part } from "./model";

const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const;
/** Units within which things click into line. */
const NEAR = 9;
const LEAST = 24;

interface SheetProps {
  design: Design;
  supplies: Supplies;
  /** Changes when the letters have come. */
  letters: number;
  selected: Item | undefined;
  onSelect: (id: string | null) => void;
  onEditWords: () => void;
  onChange: (id: string, part: Part, step: string) => void;
}

interface Held {
  grip: "move" | "turn" | "side" | "corner";
  /** Which corner or side. */
  sx: number;
  sy: number;
  item: Item;
  h: number;
  x: number;
  y: number;
  step: string;
}

const turned = (x: number, y: number, degrees: number): [number, number] => {
  const a = (degrees * Math.PI) / 180;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
};

export default function Sheet({
  design,
  supplies,
  letters,
  selected,
  onSelect,
  onEditWords,
  onChange,
}: SheetProps) {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const held = useRef<Held | null>(null);
  const steps = useRef(0);
  const [wide, setWide] = useState(0);
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({});
  const { h: tall } = SIZES[design.size];
  const near = supplies.near.length;

  useEffect(() => {
    const canvas = canvasRef.current!;
    const watch = new ResizeObserver(([entry]) => setWide(entry!.contentRect.width));
    watch.observe(canvas);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !wide) return;
    const pixels = (wide * Math.min(3, window.devicePixelRatio || 1)) / WIDE;
    canvas.width = Math.round(WIDE * pixels);
    canvas.height = Math.round(tall * pixels);
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(pixels, 0, 0, pixels, 0, 0);
    drawDesign(ctx, design, supplies);
  }, [design, supplies, letters, wide, tall]);

  const at = (event: { clientX: number; clientY: number }): [number, number] => {
    const box = canvasRef.current!.getBoundingClientRect();
    const scale = WIDE / box.width;
    return [(event.clientX - box.left) * scale, (event.clientY - box.top) * scale];
  };

  /** The topmost thing here; what is chosen already comes first. */
  const hit = (x: number, y: number) => {
    const under = design.items.filter((item) => {
      if (item.hidden || item.locked) return false;
      const [dx, dy] = turned(x - item.x, y - item.y, -item.turn);
      // Small things are still easy to touch.
      const room = 10;
      return Math.abs(dx) <= item.w / 2 + room && Math.abs(dy) <= heightOf(item, near) / 2 + room;
    });
    return under.find(({ id }) => id === selected?.id) ?? under[under.length - 1];
  };

  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || held.current) return;
    const [x, y] = at(event);
    const handle = (event.target as Element).closest<HTMLElement>("[data-grip]")?.dataset;
    const item = handle ? selected : hit(x, y);
    if (item?.id !== selected?.id) onSelect(item?.id ?? null);
    if (!item) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    held.current = {
      grip: (handle?.grip as Held["grip"] | undefined) ?? "move",
      sx: Number(handle?.sx ?? 0),
      sy: Number(handle?.sy ?? 0),
      item,
      h: heightOf(item, near),
      x,
      y,
      step: `drag-${steps.current++}`,
    };
  };

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const hold = held.current;
    if (!hold) return;
    const { item, grip, sx, sy, h, step } = hold;
    const [x, y] = at(event);
    if (grip === "turn") {
      let turn = (Math.atan2(y - item.y, x - item.x) * 180) / Math.PI + 90;
      const straight = Math.round(turn / 45) * 45;
      if (Math.abs(turn - straight) < 4) turn = straight;
      onChange(item.id, { turn: Math.round(((turn + 540) % 360) - 180) }, step);
      return;
    }
    if (grip === "move") {
      let [nx, ny] = [item.x + x - hold.x, item.y + y - hold.y];
      const lines: { x?: number; y?: number } = {};
      const others = design.items.filter(({ id, hidden }) => id !== item.id && !hidden);
      for (const [line, offsets] of [
        ...[0, WIDE / 2, WIDE].map((v) => [v, [-item.w / 2, 0, item.w / 2]] as const),
        ...others.map((other) => [other.x, [0]] as const),
      ]) {
        const offset = offsets.find((by) => Math.abs(nx + by - line) < NEAR);
        if (offset === undefined || lines.x !== undefined) continue;
        nx = line - offset;
        lines.x = line;
      }
      for (const [line, offsets] of [
        ...[0, tall / 2, tall].map((v) => [v, [-h / 2, 0, h / 2]] as const),
        ...others.map((other) => [other.y, [0]] as const),
      ]) {
        const offset = offsets.find((by) => Math.abs(ny + by - line) < NEAR);
        if (offset === undefined || lines.y !== undefined) continue;
        ny = line - offset;
        lines.y = line;
      }
      setGuides(lines);
      // Never lost beside the page.
      onChange(
        item.id,
        { x: Math.max(0, Math.min(WIDE, nx)), y: Math.max(0, Math.min(tall, ny)) },
        step,
      );
      return;
    }
    // The other corner stays where it is.
    const [ax, ay] = turned((-sx * item.w) / 2, (-sy * h) / 2, item.turn);
    const [px, py] = turned(x - item.x - ax, y - item.y - ay, -item.turn);
    const most = WIDE * 2;
    let w = Math.min(most, Math.max(LEAST, px * sx));
    let nh = grip === "side" ? h : Math.min(most, Math.max(LEAST, py * sy));
    const lettered = item.type === "text" || item.type === "list";
    if (grip === "corner" && (lettered || item.type === "icon" || item.type === "code")) {
      const by = Math.max(w / item.w, nh / h);
      [w, nh] = [item.w * by, h * by];
    }
    const [mx, my] = turned((sx * w) / 2, (sy * nh) / 2, item.turn);
    const part: Part = { w, x: item.x + ax + mx, y: item.y + ay + my };
    if (lettered) {
      if (grip === "corner") part.px = Math.max(8, (item.px * w) / item.w);
      else part.y = item.y;
    } else part.h = nh;
    onChange(item.id, part, step);
  };

  const up = () => {
    held.current = null;
    setGuides({});
  };

  const share = (v: number, of: number) => `${(v / of) * 100}%`;
  return (
    <div
      className="design-sheet"
      style={{ aspectRatio: `${WIDE} / ${tall}`, "--ratio": WIDE / tall } as React.CSSProperties}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onDoubleClick={() => selected?.type === "text" && onEditWords()}
    >
      <canvas ref={canvasRef} role="img" aria-label={design.name} />
      {guides.x !== undefined && (
        <i className="design-guide" data-way="down" style={{ left: share(guides.x, WIDE) }} />
      )}
      {guides.y !== undefined && (
        <i className="design-guide" data-way="across" style={{ top: share(guides.y, tall) }} />
      )}
      {selected && !selected.hidden && (
        <div
          className="design-hold"
          data-locked={selected.locked}
          style={{
            left: share(selected.x - selected.w / 2, WIDE),
            top: share(selected.y - heightOf(selected, near) / 2, tall),
            width: share(selected.w, WIDE),
            height: share(heightOf(selected, near), tall),
            transform: `rotate(${selected.turn}deg)`,
          }}
        >
          {!selected.locked && (
            <>
              {CORNERS.map(([sx, sy]) => (
                <span
                  key={`${sx}${sy}`}
                  className="design-grip"
                  data-grip="corner"
                  data-sx={sx}
                  data-sy={sy}
                  style={{ left: `${(sx + 1) * 50}%`, top: `${(sy + 1) * 50}%` }}
                />
              ))}
              {(selected.type === "text" || selected.type === "list") &&
                [-1, 1].map((sx) => (
                  <span
                    key={sx}
                    className="design-grip design-grip--side"
                    data-grip="side"
                    data-sx={sx}
                    data-sy={0}
                    style={{ left: `${(sx + 1) * 50}%`, top: "50%" }}
                  />
                ))}
              <span
                className="design-grip design-grip--turn"
                data-grip="turn"
                title={t("design.turn")}
                style={{
                  left: "50%",
                  top: selected.y < tall * 0.12 ? "calc(100% + 30px)" : "-30px",
                }}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}
