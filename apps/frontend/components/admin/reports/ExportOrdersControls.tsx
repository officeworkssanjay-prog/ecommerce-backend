"use client";

import { useState } from "react";
import { reportFileName } from "@ecommerce/shared-types";
import { qs } from "@/lib/api";
import { humanize } from "@/lib/format";
import { Input, Select } from "@/components/ui/Field";
import { ORDER_STATUSES } from "@/components/admin/orders/transitions";
import { DownloadCsvButton } from "./DownloadCsvButton";
import { last30, lastMonth, localDay, monthStart, thisMonth, type DayRange } from "./dates";

const PRESETS: { label: string; range: () => DayRange }[] = [
  { label: "This month", range: thisMonth },
  { label: "Last month", range: lastMonth },
  { label: "Last 30 days", range: last30 },
];

/**
 * Date range and CSV button for the orders export. Compact (the Orders page) takes its status from the
 * page's filter; `showFilters` (the Reports page) adds status, payment method and presets.
 */
export function ExportOrdersControls({ status: fixedStatus, showFilters = false }: { status?: string; showFilters?: boolean }) {
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(() => localDay());
  const [pickedStatus, setPickedStatus] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const today = localDay();

  const status = (showFilters ? pickedStatus : fixedStatus) || undefined;
  const method = (showFilters ? paymentMethod : "") || undefined;
  const invalid = Boolean(from && to && from > to);
  const missing = !from || !to;
  const rangeError = invalid ? "From date must be on or before To date" : undefined;
  const params = { from, to, status, paymentMethod: method };
  const button = (
    <DownloadCsvButton
      endpoint={`/admin/reports/orders.csv${qs(params)}`}
      fileName={reportFileName.orders(params)}
      disabled={invalid || missing}
      variant={showFilters ? "primary" : "outline"}
      title={showFilters ? undefined : "Uses the status filter and these dates"}
    />
  );

  if (!showFilters) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Input type="date" aria-label="From date" className="w-40" value={from} max={today} onChange={(e) => setFrom(e.target.value)} />
        <span className="text-sm text-ink/60" aria-hidden>
          to
        </span>
        <Input type="date" aria-label="To date" className="w-40" value={to} max={today} onChange={(e) => setTo(e.target.value)} />
        {button}
        {rangeError && (
          <p role="alert" className="w-full text-xs text-danger">
            {rangeError}
          </p>
        )}
      </div>
    );
  }

  const presetActive = (r: DayRange) => r.from === from && r.to === to;
  return (
    <div className="space-y-4">
      <div role="group" aria-label="Quick ranges" className="inline-flex rounded-md border border-sand bg-white p-0.5 text-sm">
        {PRESETS.map((p) => {
          const r = p.range();
          const active = presetActive(r);
          return (
            <button
              key={p.label}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setFrom(r.from);
                setTo(r.to);
              }}
              className={`rounded px-3 py-1 ${active ? "bg-ink text-white" : "text-ink/70 hover:text-ink"}`}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Input type="date" label="From" value={from} max={today} onChange={(e) => setFrom(e.target.value)} />
        <Input type="date" label="To" value={to} max={today} error={rangeError} onChange={(e) => setTo(e.target.value)} />
        <Select label="Order status" value={pickedStatus} onChange={(e) => setPickedStatus(e.target.value)}>
          <option value="">All statuses</option>
          {ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {humanize(s)}
            </option>
          ))}
        </Select>
        <Select label="Payment method" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
          <option value="">All payment methods</option>
          <option value="COD">Cash on delivery</option>
          <option value="RAZORPAY">Online (Razorpay)</option>
        </Select>
      </div>
      <div>{button}</div>
    </div>
  );
}
