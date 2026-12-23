/** Groups of settings that the relief page and its Studio both offer. */
import { useI18n } from "@/context/i18n/context";
import { LABEL_FONTS } from "../plate/extras";
import { ColorField, Choice, Range, Switch } from "./controls";
import { DEFAULT_COLORS, type Filaments } from "./reliefPaint";
import { RELIEF_CELLS, type Caption, type ReliefSettings } from "./reliefSettings";

interface PanelProps {
  settings: ReliefSettings;
  onChange: (patch: Partial<ReliefSettings>) => void;
}

const percent = (value: number) => `${Math.round(value * 100)}%`;

export function TerrainControls({ settings, onChange }: PanelProps) {
  const { t } = useI18n();
  return (
    <>
      <Choice
        label={t("studio.detail")}
        options={RELIEF_CELLS.map(({ cells, id }) => ({
          id: cells as number,
          text: t(`studio.detail.${id}`),
        }))}
        value={settings.cells}
        onChange={(cells) => onChange({ cells })}
      />
      <Range
        id="rs-smooth"
        label={t("studio.smooth")}
        value={settings.smooth}
        display={String(settings.smooth)}
        min={0}
        max={6}
        step={1}
        onChange={(smooth) => onChange({ smooth })}
      />
      <Range
        id="rs-trim-low"
        label={t("studio.trimLow")}
        value={settings.trimLow}
        display={percent(settings.trimLow)}
        min={0}
        max={0.8}
        step={0.01}
        onChange={(trimLow) => onChange({ trimLow })}
      />
      <Range
        id="rs-trim-high"
        label={t("studio.trimHigh")}
        value={settings.trimHigh}
        display={percent(settings.trimHigh)}
        min={0}
        max={0.5}
        step={0.01}
        onChange={(trimHigh) => onChange({ trimHigh })}
      />
    </>
  );
}

const FILAMENT_KEYS = ["base", "land", "city", "water"] as const;

export function FilamentColours({
  settings,
  filaments,
  onChange,
}: PanelProps & { filaments: Filaments }) {
  const { t } = useI18n();
  return (
    <>
      <div className="relief-colors">
        {FILAMENT_KEYS.map((key, k) => (
          <ColorField
            key={key}
            label={t(`relief.color.${key}`)}
            value={filaments[key]}
            onChange={(hex) => {
              const colors = settings.colors.split("-");
              colors[k] = hex;
              onChange({ colors: colors.join("-") });
            }}
          />
        ))}
      </div>
      <button
        type="button"
        className="plate-btn plate-btn--soft"
        disabled={settings.colors === DEFAULT_COLORS}
        onClick={() => onChange({ colors: DEFAULT_COLORS })}
      >
        {t("relief.resetColours")}
      </button>
    </>
  );
}

export function WordFields({
  caption,
  onChange,
}: { caption: Caption } & Omit<PanelProps, "settings">) {
  const { t } = useI18n();
  return (["kicker", "title", "line"] as const).map((key) => (
    <label key={key} className="plate-field">
      <span className="plate-field__label">
        {t(key === "title" ? "relief.titleField" : `relief.${key}`)}
      </span>
      <input
        type="text"
        className="plate-input"
        value={caption[key]}
        maxLength={90}
        onChange={(event) => onChange({ [key]: event.target.value })}
      />
    </label>
  ));
}

export function NameplateControls({
  settings,
  filaments,
  onChange,
}: PanelProps & { filaments: Filaments }) {
  const { t } = useI18n();
  const auto = t("plate.adj.auto");
  return (
    <>
      <Switch
        label={t("relief.nameplate")}
        checked={settings.nameplate}
        onChange={(nameplate) => onChange({ nameplate })}
      />
      {settings.nameplate && (
        <>
          <div className="relief-colors">
            <ColorField
              label={t("relief.np.plate")}
              value={filaments.label}
              resetLabel={auto}
              onChange={(plateColor) => onChange({ plateColor })}
              onReset={settings.plateColor ? () => onChange({ plateColor: "" }) : undefined}
            />
            <ColorField
              label={t("relief.np.letters")}
              value={filaments.letters}
              resetLabel={auto}
              onChange={(letterColor) => onChange({ letterColor })}
              onReset={settings.letterColor ? () => onChange({ letterColor: "" }) : undefined}
            />
          </div>
          <Choice
            label={t("relief.np.font")}
            options={LABEL_FONTS.map((id) => ({ id, text: t(`plate.font.${id}`), font: id }))}
            value={settings.plateFont}
            onChange={(plateFont) => onChange({ plateFont })}
          />
          <Choice
            label={t("relief.np.style")}
            options={(["raised", "engraved"] as const).map((id) => ({
              id,
              text: t(`plate.relief.${id}`),
            }))}
            value={settings.plateRaised ? "raised" : "engraved"}
            onChange={(id) => onChange({ plateRaised: id === "raised" })}
          />
          {!settings.plateRaised && <p className="plate-note">{t("relief.np.engravedHint")}</p>}
          <Range
            id="np-width"
            label={t("relief.np.width")}
            value={settings.plateWidth}
            display={percent(settings.plateWidth)}
            min={0.4}
            max={1}
            step={0.02}
            onChange={(plateWidth) => onChange({ plateWidth })}
          />
          <Range
            id="np-text"
            label={t("relief.np.text")}
            value={settings.plateText}
            display={percent(settings.plateText)}
            min={0.6}
            max={1.8}
            step={0.05}
            onChange={(plateText) => onChange({ plateText })}
          />
          <Range
            id="np-relief"
            label={t("relief.np.relief")}
            value={settings.plateRelief}
            display={`${settings.plateRelief.toFixed(1)} mm`}
            min={0.4}
            max={3}
            step={0.1}
            onChange={(plateRelief) => onChange({ plateRelief })}
          />
          <Range
            id="np-thick"
            label={t("relief.np.thick")}
            value={settings.plateThick || Math.max(settings.baseMm * 0.55, 2.8)}
            display={`${(settings.plateThick || Math.max(settings.baseMm * 0.55, 2.8)).toFixed(1)} mm`}
            min={1}
            max={20}
            step={0.5}
            onChange={(plateThick) => onChange({ plateThick })}
            auto={{
              label: auto,
              on: settings.plateThick === 0,
              reset: () => onChange({ plateThick: 0 }),
            }}
          />
          <Range
            id="np-gap"
            label={t("relief.np.gap")}
            value={settings.plateGap}
            display={`${settings.plateGap} mm`}
            min={0}
            max={30}
            step={1}
            onChange={(plateGap) => onChange({ plateGap })}
          />
          <p className="plate-note">{t("relief.np.gapHint")}</p>
          <div className="plate-toggles">
            <Switch
              label={t("relief.np.lines")}
              checked={settings.plateLines}
              onChange={(plateLines) => onChange({ plateLines })}
            />
            <Switch
              label={t("relief.np.frame")}
              checked={settings.plateFrame}
              onChange={(plateFrame) => onChange({ plateFrame })}
            />
            <Switch
              label={t("relief.np.compass")}
              checked={settings.plateCompass}
              onChange={(plateCompass) => onChange({ plateCompass })}
            />
          </div>
        </>
      )}
    </>
  );
}
