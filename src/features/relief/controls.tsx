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
