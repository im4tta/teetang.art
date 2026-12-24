/** Everything that can be changed about the chosen thing. */
import type { RefObject } from "react";
import { Bold, Italic, Trash2, Upload } from "lucide-react";
import { useI18n } from "@/context/i18n/context";
import { DRAWINGS, type Drawing } from "./drawings";
import { CheckField, ColorField, PickField, RangeField } from "./Fields";
import { family, FONTS } from "./fonts";
import { GROUNDS, OUTLINES, type GroundColors, type Item, type Part } from "./model";

const GROUND_PARTS = ["land", "green", "building", "water", "small", "big"] as const;

interface ItemPanelProps {
  item: Item;
  ownFonts: string[];
  swatches: string[];
  wordsRef: RefObject<HTMLTextAreaElement | null>;
  onChange: (part: Part, step?: string) => void;
  onPhoto: () => void;
  onFont: () => void;
}

export default function ItemPanel({
  item,
  ownFonts,
  swatches,
  wordsRef,
  onChange,
  onPhoto,
  onFont,
}: ItemPanelProps) {
  const { t } = useI18n();
  /** One change after another to the same thing is one step to undo. */
  const set = <K extends keyof Part>(key: K, value: Part[K]) =>
    onChange({ [key]: value }, `${item.id}-${key}`);
  const color = (key: "color" | "fill" | "fill2" | "edge" | "accent" | "ink", none = false) => (
    <ColorField
      label={t(`design.${key}`)}
      value={(item as unknown as Record<string, string>)[key] ?? ""}
      none={none}
      swatches={swatches}
      onChange={(value) => set(key, value)}
    />
  );
  const outline = "outline" in item && (
    <PickField
      label={t("design.outline")}
      value={item.outline}
      options={OUTLINES}
      nameOf={(one) => t(`design.outline.${one}`)}
      onChange={(value) => set("outline", value)}
    />
  );
  const edge = "edgeWidth" in item && (
    <>
      {color("edge", true)}
      {item.edge && (
        <RangeField
          label={t("design.edgeWidth")}
          value={item.edgeWidth}
          min={1}
          max={60}
          onChange={(value) => set("edgeWidth", value)}
        />
      )}
    </>
  );
  const letters = (item.type === "text" || item.type === "list") && (
    <>
      <div className="design-row">
        <PickField
          label={t("design.font")}
          value={item.font}
          options={[...ownFonts, ...Object.keys(FONTS)]}
          nameOf={(font) => font}
          onChange={(value) => set("font", value)}
        />
        <button type="button" className="design-btn" onClick={onFont}>
          <Upload size={18} /> {t("design.ownFont")}
        </button>
      </div>
      <p className="design-sample" style={{ fontFamily: family(item.font) }}>
        Aa ភូមិ 123
      </p>
      <RangeField
        label={t("design.px")}
        value={Math.round(item.px)}
        min={10}
        max={260}
        onChange={(value) => set("px", value)}
      />
    </>
  );

  return (
    <div className="design-fields">
      {item.type === "text" && (
        <>
          <label className="design-words">
            <span>{t("design.text")}</span>
            <textarea
              ref={wordsRef}
              rows={3}
              maxLength={600}
              value={item.text}
              onChange={(event) => set("text", event.target.value)}
            />
          </label>
          {letters}
          <div className="design-row">
            <button
              type="button"
              className="design-btn"
              aria-label={t("design.bold")}
              aria-pressed={item.bold}
              onClick={() => onChange({ bold: !item.bold })}
            >
              <Bold size={20} />
            </button>
            <button
              type="button"
              className="design-btn"
              aria-label={t("design.italic")}
              aria-pressed={item.italic}
              onClick={() => onChange({ italic: !item.italic })}
            >
              <Italic size={20} />
            </button>
            <PickField
              label={t("design.align")}
              value={item.align}
              options={["left", "center", "right"] as const}
              nameOf={(one) => t(`design.align.${one}`)}
              onChange={(value) => set("align", value)}
            />
          </div>
          {color("color")}
          {color("edge", true)}
          <RangeField
            label={t("design.spacing")}
            value={item.spacing}
            min={-6}
            max={60}
            onChange={(value) => set("spacing", value)}
          />
          <RangeField
            label={t("design.line")}
            value={item.line}
            min={0.8}
            max={2.4}
            step={0.05}
            onChange={(value) => set("line", value)}
          />
        </>
      )}
      {item.type === "image" && (
        <>
          <div className="design-row">
            <button type="button" className="design-btn design-btn--main" onClick={onPhoto}>
              <Upload size={18} /> {t(item.photo ? "design.otherPhoto" : "design.choosePhoto")}
            </button>
            {item.photo && (
              <button
                type="button"
                className="design-btn"
                aria-label={t("design.noPhoto")}
                onClick={() => onChange({ photo: "" })}
              >
                <Trash2 size={18} />
              </button>
            )}
          </div>
          {outline}
          <CheckField
            label={t("design.whole")}
            value={item.whole}
            onChange={(value) => onChange({ whole: value })}
          />
          {edge}
        </>
      )}
      {item.type === "shape" && (
        <>
          {outline}
          {color("fill", true)}
          {item.fill && color("fill2", true)}
          {edge}
        </>
      )}
      {item.type === "icon" && (
        <>
          <Icons chosen={item.icon} onPick={(icon) => onChange({ icon })} />
          {color("color")}
        </>
      )}
      {item.type === "map" && (
        <>
          {outline}
          <span className="design-label">{t("design.ground")}</span>
          <div className="design-grounds">
            {Object.entries(GROUNDS).map(([name, ground]) => (
              <button
                key={name}
                type="button"
                aria-label={t(`design.ground.${name as "paper"}`)}
                aria-pressed={JSON.stringify(ground) === JSON.stringify(item.colors)}
                onClick={() => onChange({ colors: ground })}
              >
                {[ground.land, ground.water, ground.big].map((part) => (
                  <i key={part} style={{ background: part }} />
                ))}
              </button>
            ))}
          </div>
          <details>
            <summary>{t("design.ownColors")}</summary>
            {GROUND_PARTS.map((part) => (
              <ColorField
                key={part}
                label={t(`design.ground.${part}`)}
                value={item.colors[part]}
                swatches={[]}
                onChange={(value) =>
                  onChange(
                    { colors: { ...item.colors, [part]: value } as GroundColors },
                    `${item.id}-ground-${part}`,
                  )
                }
              />
            ))}
          </details>
          <PickField
            label={t("design.marks")}
            value={item.marks}
            options={["names", "numbers", "none"] as const}
            nameOf={(one) => t(`design.marks.${one}`)}
            onChange={(value) => set("marks", value)}
          />
          <RangeField
            label={t("design.px")}
            value={Math.round(item.px)}
            min={12}
            max={48}
            onChange={(value) => set("px", value)}
          />
          {color("accent")}
          {color("ink")}
          <CheckField
            label={t("design.ring")}
            value={item.ring}
            onChange={(value) => onChange({ ring: value })}
          />
          {edge}
        </>
      )}
      {item.type === "list" && (
        <>
          {letters}
          {color("color")}
          {color("accent")}
          <CheckField
            label={t("design.numbered")}
            value={item.numbered}
            onChange={(value) => onChange({ numbered: value })}
          />
          <CheckField
            label={t("design.far")}
            value={item.far}
            onChange={(value) => onChange({ far: value })}
          />
        </>
      )}
      {item.type === "code" && (
        <label className="design-words">
          <span>{t("design.link")}</span>
          <input
            type="text"
            maxLength={300}
            placeholder={t("design.linkHint")}
            value={item.link}
            onChange={(event) => set("link", event.target.value)}
          />
        </label>
      )}
      <RangeField
        label={t("design.opacity")}
        value={Math.round(item.opacity * 100)}
        min={5}
        max={100}
        onChange={(value) => set("opacity", value / 100)}
      />
      <RangeField
        label={t("design.turn")}
        value={item.turn}
        min={-180}
        max={180}
        onChange={(value) => set("turn", value)}
      />
      <CheckField
        label={t("design.shadow")}
        value={item.shadow}
        onChange={(value) => onChange({ shadow: value })}
      />
    </div>
  );
}

export function Icons({ chosen, onPick }: { chosen?: Drawing; onPick: (icon: Drawing) => void }) {
  return (
    <div className="design-icons">
      {(Object.keys(DRAWINGS) as Drawing[]).map((name) => (
        <button
          key={name}
          type="button"
          aria-label={name.replace(/-/g, " ")}
          aria-pressed={chosen === name}
          onClick={() => onPick(name)}
        >
          <svg viewBox="0 0 24 24" width={24} height={24} aria-hidden="true">
            <path d={DRAWINGS[name]} />
          </svg>
        </button>
      ))}
    </div>
  );
}
