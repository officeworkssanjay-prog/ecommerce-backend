import { humanize } from "@/lib/format";
import type { AuditChanges } from "@/lib/types";

function show(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/** Field-by-field changes of one activity row: field — old → new. */
export function ChangesList({ changes, id }: { changes: AuditChanges; id?: string }) {
  return (
    <dl id={id} className="mt-2 space-y-1.5 rounded-md border border-sand bg-cream/60 p-3 text-xs">
      {Object.entries(changes).map(([field, change]) => (
        <div key={field} className="grid gap-x-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
          <dt className="font-semibold text-ink/70">{humanize(field.replace(/([a-z])([A-Z])/g, "$1_$2"))}</dt>
          <dd className="break-words text-ink">
            <span className="text-ink/55">{show(change?.from)}</span>
            <span aria-hidden> → </span>
            <span className="sr-only"> changed to </span>
            <span className="font-medium">{show(change?.to)}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
