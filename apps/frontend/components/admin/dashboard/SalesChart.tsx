"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatPrice } from "@/lib/format";
import { CHART_COLOR, type SalesDay } from "./types";

export type Metric = "value" | "orders";

const dayLabel = (iso: string, long = false) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", long ? { weekday: "short", day: "numeric", month: "short" } : { day: "numeric", month: "short" });

/** 0 / 1,000 / 2,000 under ten thousand; 10K / 1.2L style above it. */
const tick = (metric: Metric) => (n: number) => {
  if (metric === "orders") return n.toLocaleString("en-IN");
  if (n >= 1_00_00_000) return `₹${(n / 1_00_00_000).toLocaleString("en-IN", { maximumFractionDigits: 1 })}Cr`;
  if (n >= 1_00_000) return `₹${(n / 1_00_000).toLocaleString("en-IN", { maximumFractionDigits: 1 })}L`;
  if (n >= 10_000) return `₹${Math.round(n / 1000)}K`;
  return `₹${n.toLocaleString("en-IN")}`;
};

function TooltipBox({ active, payload }: { active?: boolean; payload?: { payload: SalesDay }[] }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded-md border border-sand bg-white px-3 py-2 text-sm shadow-md">
      <p className="font-semibold text-ink">{dayLabel(d.date, true)}</p>
      <p className="text-ink/80">{formatPrice(Math.round(d.value))}</p>
      <p className="text-ink/60">
        {d.orders.toLocaleString("en-IN")} {d.orders === 1 ? "order" : "orders"}
      </p>
    </div>
  );
}

interface Props {
  days: SalesDay[];
  // Owned by the page so the choice survives the chart being swapped for a skeleton on a range change.
  metric: Metric;
  onMetric: (m: Metric) => void;
  asTable: boolean;
  onAsTable: (v: boolean) => void;
}

/** Daily sales as columns. One measure at a time (money or order count), never two y-axes. */
export function SalesChart({ days, metric, onMetric, asTable, onAsTable }: Props) {
  const total = days.reduce((s, d) => s + d[metric], 0);
  const best = days.reduce((a, d) => (d[metric] > a[metric] ? d : a), days[0]);
  const title = metric === "value" ? "Sales per day" : "Orders per day";

  return (
    <div className="rounded-lg border border-sand bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-serif text-lg text-ink">{title}</h3>
          <p className="text-sm text-ink/60">
            {metric === "value" ? formatPrice(Math.round(total)) : `${total.toLocaleString("en-IN")} orders`} in {days.length} days
            {best && best[metric] > 0 && ` · best day ${dayLabel(best.date)}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div role="group" aria-label="What to show" className="inline-flex rounded-md border border-sand p-0.5 text-sm">
            {(["value", "orders"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={metric === m}
                onClick={() => onMetric(m)}
                className={`rounded px-3 py-1 ${metric === m ? "bg-ink text-white" : "text-ink/70 hover:text-ink"}`}
              >
                {m === "value" ? "Sales" : "Orders"}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => onAsTable(!asTable)} className="rounded-md border border-sand px-3 py-1 text-sm text-ink/70 hover:text-ink">
            {asTable ? "Chart" : "Table"}
          </button>
        </div>
      </div>

      {asTable ? (
        <div className="mt-4 max-h-72 overflow-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">{title}</caption>
            <thead className="sticky top-0 bg-white text-left text-xs uppercase tracking-wider text-ink/60">
              <tr>
                <th className="py-2 font-semibold">Day</th>
                <th className="py-2 text-right font-semibold">Orders</th>
                <th className="py-2 text-right font-semibold">Sales</th>
              </tr>
            </thead>
            <tbody>
              {[...days].reverse().map((d) => (
                <tr key={d.date} className="border-t border-sand">
                  <td className="py-1.5">{dayLabel(d.date, true)}</td>
                  <td className="py-1.5 text-right tabular-nums">{d.orders.toLocaleString("en-IN")}</td>
                  <td className="py-1.5 text-right tabular-nums">{formatPrice(Math.round(d.value))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="mt-4 h-64" role="img" aria-label={`${title}, last ${days.length} days. Use the Table button for the numbers.`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={days} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap={days.length > 40 ? 1 : "20%"}>
              <CartesianGrid vertical={false} stroke="#ebdcc9" strokeWidth={1} />
              <XAxis
                dataKey="date"
                tickFormatter={(v: string) => dayLabel(v)}
                tickLine={false}
                axisLine={{ stroke: "#ebdcc9" }}
                tick={{ fill: "#221517", fillOpacity: 0.6, fontSize: 12 }}
                minTickGap={24}
              />
              <YAxis
                tickFormatter={tick(metric)}
                tickLine={false}
                axisLine={false}
                tick={{ fill: "#221517", fillOpacity: 0.6, fontSize: 12 }}
                width={56}
                allowDecimals={false}
              />
              <Tooltip content={<TooltipBox />} cursor={{ fill: "#ebdcc9", fillOpacity: 0.4 }} />
              <Bar dataKey={metric} fill={CHART_COLOR} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
