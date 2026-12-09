import { formatDateTime } from "@/lib/format";
import type { ShipmentEventRow } from "@/lib/types";
import { cn } from "@/lib/cn";

/** Tracking scans, newest first. Repeated labels in a row are shown once with their latest details. */
export function ParcelTimeline({ events, max = 12, className }: { events: ShipmentEventRow[]; max?: number; className?: string }) {
  const rows = events.filter((e, i) => i === 0 || e.label !== events[i - 1].label || e.location !== events[i - 1].location).slice(0, max);
  if (rows.length === 0) return null;
  return (
    <ol className={cn("relative ml-2 border-l border-sand", className)} aria-label="Parcel tracking">
      {rows.map((e, i) => (
        <li key={e.id} className="mb-3 ml-4 last:mb-0">
          <span aria-hidden className={cn("absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full border border-white", i === 0 ? "bg-gold" : "bg-sand")} />
          <p className={cn("text-sm", i === 0 ? "font-semibold text-ink" : "text-ink/80")}>{e.label}</p>
          <p className="text-xs text-ink/55">
            <time dateTime={e.occurredAt}>{formatDateTime(e.occurredAt)}</time>
            {e.location ? ` · ${e.location}` : ""}
          </p>
          {e.activity && e.activity !== e.label && <p className="text-xs text-ink/65">{e.activity}</p>}
        </li>
      ))}
    </ol>
  );
}
