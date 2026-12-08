"use client";

/** Segmented control in the dashboard's "Time range" style. */
export function RangeToggle<V extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: V; label: string }[];
  value: V;
  onChange: (value: V) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-md border border-sand bg-white p-0.5 text-sm">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded px-3 py-1 ${value === o.value ? "bg-ink text-white" : "text-ink/70 hover:text-ink"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
