import Link from "next/link";
import { formatPrice } from "@/lib/format";
import { CHART_COLOR, type DashboardTop } from "./types";

interface Row {
  key: string;
  label: string;
  href?: string;
  /** The number the bar is drawn from, shown at the bar's end. */
  amount: number;
  amountText: string;
  /** Second number for the row label, e.g. "₹3.3L". */
  sub: string;
}

/** A ranked list with thin magnitude bars in one hue; the value sits at the end of each bar. */
function RankedList({ title, rows, empty }: { title: string; rows: Row[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.amount));
  return (
    <div className="rounded-lg border border-sand bg-white p-5">
      <h3 className="font-serif text-lg text-ink">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-ink/60">{empty}</p>
      ) : (
        <ol className="mt-3 space-y-3">
          {rows.map((r, i) => (
            <li key={r.key} className="text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate">
                  <span className="mr-1.5 text-ink/50 tabular-nums">{i + 1}.</span>
                  {r.href ? (
                    <Link href={r.href} className="hover:text-gold-dark hover:underline" title={r.label}>
                      {r.label}
                    </Link>
                  ) : (
                    <span title={r.label}>{r.label}</span>
                  )}
                </span>
                <span className="shrink-0 text-xs text-ink/55">{r.sub}</span>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <div className="h-2 flex-1 rounded-r bg-transparent">
                  <div className="h-2 rounded-r" style={{ width: `${Math.max(2, (r.amount / max) * 100)}%`, backgroundColor: CHART_COLOR }} />
                </div>
                <span className="w-20 shrink-0 text-right text-xs font-medium tabular-nums text-ink">{r.amountText}</span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

const money = (n: number) => formatPrice(Math.round(n));
/** ₹3.3L / ₹1.2Cr: short enough to sit at the end of a bar. */
const compact = (n: number) =>
  n >= 1_00_00_000 ? `₹${(n / 1_00_00_000).toFixed(1)}Cr` : n >= 1_00_000 ? `₹${(n / 1_00_000).toFixed(1)}L` : n >= 1000 ? `₹${(n / 1000).toFixed(1)}K` : money(n);

export function TopLists({ data }: { data: DashboardTop }) {
  const span = `last ${data.days} days`;
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <RankedList
        title="Best-selling products"
        empty={`No sales in the ${span}.`}
        rows={data.products.map((p) => ({
          key: p.productId,
          label: p.name,
          href: p.slug ? `/products/${p.slug}` : undefined,
          amount: p.units,
          amountText: `${p.units.toLocaleString("en-IN")} sold`,
          sub: compact(p.value),
        }))}
      />
      <RankedList
        title="Top categories"
        empty={`No sales in the ${span}.`}
        rows={data.categories.map((c) => ({ key: c.name, label: c.name, amount: c.value, amountText: compact(c.value), sub: `${c.units.toLocaleString("en-IN")} pieces` }))}
      />
      <RankedList
        title="Top cities"
        empty={`No orders in the ${span}.`}
        rows={data.cities.map((c) => ({ key: c.city, label: c.city, amount: c.orders, amountText: `${c.orders.toLocaleString("en-IN")} orders`, sub: compact(c.value) }))}
      />
    </div>
  );
}
