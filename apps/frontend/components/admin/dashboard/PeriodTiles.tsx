import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import { formatPrice } from "@/lib/format";
import type { DashboardPeriod, DashboardSummary } from "./types";

/** "▲ 12% vs yesterday": arrow, number and words, so the direction never depends on color alone. */
function Change({ now, before, against }: { now: number; before: number; against: string }) {
  if (before === 0) {
    return <p className="mt-1 text-xs text-ink/55">{now === 0 ? `Nothing ${against} either` : `Nothing ${against}`}</p>;
  }
  const pct = Math.round(((now - before) / before) * 100);
  const Icon = pct > 0 ? TrendingUp : pct < 0 ? TrendingDown : Minus;
  const tone = pct > 0 ? "text-success" : pct < 0 ? "text-danger" : "text-ink/55";
  return (
    <p className={`mt-1 flex items-center gap-1 text-xs font-medium ${tone}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      <span>
        {pct > 0 ? "Up" : pct < 0 ? "Down" : "Same as"} {pct !== 0 && `${Math.abs(pct)}%`} <span className="font-normal text-ink/55">vs {against}</span>
      </span>
    </p>
  );
}

function PeriodTile({ label, period, against }: { label: string; period: DashboardPeriod; against: string }) {
  return (
    <div className="rounded-lg border border-sand bg-white p-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-ink/60">{label}</p>
      <p className="mt-2 font-serif text-3xl text-ink">{formatPrice(Math.round(period.value))}</p>
      <p className="mt-0.5 text-sm text-ink/70">
        {period.orders.toLocaleString("en-IN")} {period.orders === 1 ? "order" : "orders"}
      </p>
      <Change now={period.value} before={period.previousValue} against={against} />
    </div>
  );
}

function MoneyTile({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <div className="rounded-lg border border-sand bg-white p-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-ink/60">{label}</p>
      <p className="mt-2 font-serif text-3xl text-ink">{formatPrice(Math.round(value))}</p>
      <p className="mt-1 text-xs text-ink/55">{hint}</p>
    </div>
  );
}

/** Sales today / last 7 days / this month with a comparison, then money ordered, collected and still due on COD. */
export function PeriodTiles({ data }: { data: DashboardSummary }) {
  const { today, week, month } = data.periods;
  return (
    <div className="content-reveal space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <PeriodTile label="Today" period={today} against="this time yesterday" />
        <PeriodTile label="Last 7 days" period={week} against="the 7 days before" />
        <PeriodTile label="This month" period={month} against="same days last month" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <MoneyTile label="Order value" value={data.orderValue} hint="Cash on delivery orders and paid online orders, not cancelled" />
        <MoneyTile label="Collected" value={data.collected} hint="Orders marked paid (online, and COD once paid)" />
        <MoneyTile
          label="Cash on delivery due"
          value={data.codDue}
          hint={`${data.codDueOrders.toLocaleString("en-IN")} COD ${data.codDueOrders === 1 ? "order" : "orders"} not marked paid yet`}
        />
      </div>
    </div>
  );
}
