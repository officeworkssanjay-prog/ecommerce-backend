import type { ReactNode } from "react";

export function StatTile({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-lg border border-sand bg-white p-4">
      <div className="font-serif text-2xl text-ink">{value}</div>
      <div className="text-sm text-ink/60">{label}</div>
      {sub && <div className="mt-0.5 text-xs text-ink/50">{sub}</div>}
    </div>
  );
}

export const count = (n: number) => n.toLocaleString("en-IN");
export const percent = (rate: number) => `${(rate * 100).toFixed(1)}%`;
