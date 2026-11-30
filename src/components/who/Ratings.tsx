/**
 * Five-step ratings: a picker for the form, and a compact meter for the list.
 */

export function RatingMeter({ value, label }: { value: number; label: string }) {
  return (
    <span className="flex items-center gap-2" aria-label={`${label}: ${value} of 5`}>
      <span aria-hidden className="flex gap-0.5">
        {[1, 2, 3, 4, 5].map((step) => (
          <span
            key={step}
            className="h-2.5 w-2 rounded-[2px]"
            style={{ background: step <= value ? "var(--accent)" : "var(--grid)" }}
          />
        ))}
      </span>
    </span>
  );
}

export function RatingPicker({
  id,
  label,
  value,
  labels,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  labels: readonly string[];
  onChange: (value: number) => void;
}) {
  return (
    <div role="radiogroup" aria-labelledby={id} className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span id={id} className="text-sm font-medium">
          {label}
        </span>
        <span className="text-sm text-accent">{labels[value - 1]}</span>
      </div>
      <div className="grid grid-cols-5 gap-1.5">
        {[1, 2, 3, 4, 5].map((step) => {
          const on = step <= value;
          return (
            <button
              key={step}
              type="button"
              role="radio"
              aria-checked={step === value}
              aria-label={`${step} - ${labels[step - 1]}`}
              onClick={() => onChange(step)}
              className="h-9 rounded-md border text-sm font-semibold tabular"
              style={{
                background: on ? "color-mix(in srgb, var(--accent) 22%, transparent)" : "var(--surface-sunken)",
                borderColor: step === value ? "var(--accent)" : "var(--border)",
                color: on ? "var(--ink)" : "var(--ink-muted)",
              }}
            >
              {step}
            </button>
          );
        })}
      </div>
    </div>
  );
}
