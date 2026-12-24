/** The controls the Studio's panels are made of. */
import { useI18n } from "@/context/i18n/context";

export function ColorField({
  label,
  value,
  onChange,
  none = false,
  swatches,
}: {
  label: string;
  value: string;
  onChange: (color: string) => void;
  /** Whether it may be left without a colour. */
  none?: boolean;
  swatches: string[];
}) {
  const { t } = useI18n();
  return (
    <div className="design-color">
      <span>{label}</span>
      <div>
        <input
          type="color"
          aria-label={label}
          data-none={!value}
          value={value || "#ffffff"}
          onChange={(event) => onChange(event.target.value)}
        />
        {none && (
          <button type="button" aria-pressed={!value} onClick={() => onChange("")}>
            {t("design.none")}
          </button>
        )}
        {swatches.map((color) => (
          <button
            key={color}
            type="button"
            className="design-swatch"
            aria-label={`${label} ${color}`}
            aria-pressed={value === color}
            onClick={() => onChange(color)}
          >
            <i style={{ background: color }} />
          </button>
        ))}
      </div>
    </div>
  );
}

export function RangeField({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="design-range">
      <span>
        {label} <b>{Math.round(value * 100) / 100}</b>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

export function CheckField({
  label,
  name,
  value,
  onChange,
}: {
  label: string;
  /** Said aloud when there is no label to read. */
  name?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="design-check">
      <input
        type="checkbox"
        aria-label={name}
        checked={value}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}

export function PickField<T extends string>({
  label,
  value,
  options,
  nameOf,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  nameOf: (option: T) => string;
  onChange: (value: T) => void;
}) {
  return (
    <label className="design-pick">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map((option) => (
          <option key={option} value={option}>
            {nameOf(option)}
          </option>
        ))}
      </select>
    </label>
  );
}
