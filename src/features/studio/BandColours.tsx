/** Filament colours stacked by height: how many, which, and where each one starts. */
import { useI18n } from "@/context/i18n/context";
import type { TranslationKey } from "@/context/i18n/types";
import { COLOR_SETS, LAYER_HEIGHTS, MAX_BANDS, type PrintSettings } from "./studioSettings";

const mm = (value: number, digits = 1) => `${value.toFixed(digits)} mm`;

export default function BandColours({
  print,
  changes,
  onChange,
  onGuide,
}: {
  print: PrintSettings;
  /** Heights of the colour changes, from changeHeights. */
  changes: number[];
  onChange: (patch: Partial<PrintSettings>) => void;
  onGuide: () => void;
}) {
  const { t } = useI18n();

  const setCut = (index: number, value: number) => {
    const cuts = [...print.cuts];
    cuts[index] = value;
    // Keep colour changes in order from the bed up.
    for (let k = index + 1; k < cuts.length; k++) cuts[k] = Math.max(cuts[k], value);
    for (let k = index - 1; k >= 0; k--) cuts[k] = Math.min(cuts[k], value);
    onChange({ cuts });
  };

  const setBands = (bands: number) => {
    const cuts = Array.from({ length: MAX_BANDS - 1 }, (_, k) =>
      k < bands - 1 ? (k + 1) / bands : print.cuts[k],
    );
    onChange({ bands, cuts });
  };

  return (
    <>
      <fieldset className="plate-field">
        <legend className="plate-field__label">{t("studio.bands")}</legend>
        <div className="plate-segmented plate-segmented--wide">
          {Array.from({ length: MAX_BANDS }, (_, k) => k + 1).map((bands) => (
            <button
              key={bands}
              type="button"
              aria-pressed={print.bands === bands}
              onClick={() => setBands(bands)}
            >
              {bands}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="studio-sets" role="group" aria-label={t("studio.colourSets")}>
        {COLOR_SETS.map((set) => (
          <button
            key={set.id}
            type="button"
            className="studio-set"
            onClick={() => onChange({ colors: set.colors })}
          >
            <span aria-hidden="true">
              {set.colors.slice(0, Math.max(2, print.bands)).map((color, k) => (
                <i key={k} style={{ background: color }} />
              ))}
            </span>
            {t(`studio.set.${set.id}` as TranslationKey)}
          </button>
        ))}
      </div>
      <ol className="studio-bands">
        {Array.from({ length: print.bands }, (_, k) => (
          <li key={k} className="studio-band">
            <label className="plate-color">
              <input
                type="color"
                value={print.colors[k]}
                onChange={(event) => {
                  const colors = [...print.colors];
                  colors[k] = event.target.value;
                  onChange({ colors });
                }}
              />
              <span className="visually-hidden">
                {t("studio.colour")} {k + 1}
              </span>
            </label>
            {k === 0 ? (
              <span className="studio-band__text">{t("studio.firstColour")}</span>
            ) : (
              <div className="studio-band__cut">
                <span className="studio-band__text">
                  {t("studio.changeAt")} <strong>{mm(changes[k - 1] ?? 0, 2)}</strong>
                  <small>
                    {" "}
                    · {t("studio.layer")} {Math.round((changes[k - 1] ?? 0) / print.layerMm) + 1}
                  </small>
                </span>
                <input
                  type="range"
                  className="plate-range"
                  aria-label={`${t("studio.changeAt")} ${k + 1}`}
                  min={0}
                  max={1}
                  step={0.01}
                  value={print.cuts[k - 1]}
                  onChange={(event) => setCut(k - 1, Number(event.target.value))}
                />
              </div>
            )}
          </li>
        ))}
      </ol>
      <fieldset className="plate-field">
        <legend className="plate-field__label">{t("studio.layerHeight")}</legend>
        <div className="plate-chips">
          {LAYER_HEIGHTS.map((layer) => (
            <button
              key={layer}
              type="button"
              className="plate-chip"
              aria-pressed={print.layerMm === layer}
              onClick={() => onChange({ layerMm: layer })}
            >
              {layer} mm
            </button>
          ))}
        </div>
      </fieldset>
      {print.bands > 1 && (
        <button type="button" className="plate-btn plate-btn--soft" onClick={onGuide}>
          {t("studio.guide")}
        </button>
      )}
    </>
  );
}
