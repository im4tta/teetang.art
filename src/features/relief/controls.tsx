/** Small controls shared by the relief page and its Studio. */
import type { ReactNode } from "react";

/** A labelled slider with its value and, when it has one, an Auto button. */
export function Range({
  id,
  label,
  display,
  min,
  max,
  step,
  value,
  onChange,
  auto,
}: {
  id: string;
  label: string;
  display: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
  auto?: { label: string; on: boolean; reset: () => void };
}) {
  return (
    <div className="plate-field">
      <div className="plate-field__row">
        <label className="plate-field__label" htmlFor={id}>
          {label}
        </label>
        <output className="plate-field__value" htmlFor={id}>
          {display}
        </output>
        {auto && (
          <button
            type="button"
            className="plate-chip"
            aria-pressed={auto.on}
            aria-label={`${label}: ${auto.label}`}
            onClick={auto.reset}
          >
            {auto.label}
          </button>
        )}
      </div>
      <input
        id={id}
        type="range"
        className="plate-range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}

/** A colour and, when it has been changed, a way back to the look's own. */
export function ColorField({
  label,
  value,
  resetLabel,
  onChange,
  onReset,
}: {
  label: string;
  /** With "#". */
  value: string;
  resetLabel?: string;
  onChange: (hex: string) => void;
  onReset?: () => void;
}) {
  return (
    <div className="relief-color">
      <label className="plate-color">
        <input
          type="color"
          value={value}
          onChange={(event) => onChange(event.target.value.slice(1))}
        />
        <span>{label}</span>
      </label>
      {onReset && (
        <button
          type="button"
          className="plate-chip"
          aria-label={`${label}: ${resetLabel}`}
          onClick={onReset}
        >
          {resetLabel}
        </button>
      )}
    </div>
  );
}

export function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="plate-switch">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

/** A row of choices, one of them on. */
export function Choice<T extends string | number>({
  label,
  options,
  value,
  onChange,
  showLabel = true,
}: {
  label: string;
  options: readonly { id: T; text: string; font?: string }[];
  value: T;
  onChange: (id: T) => void;
  showLabel?: boolean;
}) {
  const row = (
    <div
      className="plate-segmented plate-segmented--wide"
      role={showLabel ? undefined : "group"}
      aria-label={showLabel ? undefined : label}
    >
      {options.map(({ id, text, font }) => (
        <button
          key={id}
          type="button"
          data-font={font}
          aria-pressed={value === id}
          onClick={() => onChange(id)}
        >
          {text}
        </button>
      ))}
    </div>
  );
  if (!showLabel) return row;
  return (
    <fieldset className="plate-field">
      <legend className="plate-field__label">{label}</legend>
      {row}
    </fieldset>
  );
}

export function Section({
  title,
  children,
  open = true,
}: {
  title: string;
  children: ReactNode;
  open?: boolean;
}) {
  return (
    <details className="studio-section" open={open}>
      <summary>
        <span>{title}</span>
      </summary>
      <div className="studio-section__body">{children}</div>
    </details>
  );
}
