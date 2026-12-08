"use client";

import { useState } from "react";
import Link from "next/link";
import { reportFileName } from "@ecommerce/shared-types";
import type { GstPlaceRow, GstRateRow, GstReport } from "@ecommerce/shared-types";
import { api, qs } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Field";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { DataTable } from "@/components/admin/AdminKit";
import type { Column } from "@/components/admin/AdminKit";
import { AdminDashboardStatsSkeleton, AdminChartSkeleton } from "@/components/admin/AdminSkeletons";
import { DownloadCsvButton } from "./DownloadCsvButton";
import { StatTile, count } from "./StatTile";
import { currentMonth } from "./dates";

const SUPPLY: Record<GstPlaceRow["supply"], { label: string; tone: "success" | "info" | "danger" }> = {
  intra: { label: "Intra-state", tone: "success" },
  inter: { label: "Inter-state", tone: "info" },
  unknown: { label: "Not recognised", tone: "danger" },
};

export function GstPanel() {
  const [picked, setPicked] = useState(currentMonth);
  // A cleared month field means "this month", which is also what the API does without `month`.
  const month = picked || currentMonth();
  const state = useApi(async () => (await api.get<GstReport>(`/admin/reports/gst${qs({ month })}`)).data, [month]);
  // useApi keeps the previous month's data while loading; it must not pass for the new month.
  const r = state.data?.month === month ? state.data : null;

  const toolbar = (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <Input type="month" label="Month" value={picked} max={currentMonth()} onChange={(e) => setPicked(e.target.value)} className="w-48" />
      <DownloadCsvButton endpoint={`/admin/reports/gst.csv${qs({ month })}`} fileName={reportFileName.gst(month)} disabled={!r || !r.configured || r.totals.orders === 0} />
    </div>
  );

  if (state.message) {
    return (
      <div>
        {toolbar}
        <ErrorState message={state.message} onRetry={state.reload} />
      </div>
    );
  }
  if (!r) {
    return (
      <div>
        {toolbar}
        <div className="space-y-4">
          <AdminDashboardStatsSkeleton />
          <AdminChartSkeleton />
        </div>
      </div>
    );
  }

  if (!r.configured) {
    return (
      <div>
        {toolbar}
        <div className="rounded-lg border border-gold/60 bg-parchment p-4 text-sm">
          GST is not set up. Add the store GSTIN and GST rate in Settings to get this report.{" "}
          <Link href="/admin/settings" className="font-medium text-gold-dark hover:underline">
            Open settings
          </Link>
        </div>
      </div>
    );
  }

  const t = r.totals;
  const hasUnassigned = r.byPlace.some((p) => p.unassigned > 0);
  const money = (key: "taxable" | "cgst" | "sgst" | "igst" | "unassigned" | "total", header: string) => ({
    key,
    header,
    className: "text-right",
    render: (row: GstRateRow | GstPlaceRow) => formatMoney(row[key]),
  });

  const rateColumns: Column<GstRateRow>[] = [
    { key: "rate", header: "Rate", render: (row) => (row.rate > 0 ? `${row.rate}%` : "0% (no GST)") },
    { key: "orders", header: "Orders", className: "text-right", render: (row) => count(row.orders) },
    money("taxable", "Taxable"),
    money("cgst", "CGST"),
    money("sgst", "SGST"),
    money("igst", "IGST"),
    money("total", "Total"),
  ];
  const placeColumns: Column<GstPlaceRow>[] = [
    { key: "state", header: "State" },
    { key: "code", header: "Code", render: (row) => row.stateCode ?? "-" },
    { key: "supply", header: "Supply", render: (row) => <Badge tone={SUPPLY[row.supply].tone}>{SUPPLY[row.supply].label}</Badge> },
    { key: "orders", header: "Orders", className: "text-right", render: (row) => count(row.orders) },
    money("taxable", "Taxable"),
    money("cgst", "CGST"),
    money("sgst", "SGST"),
    money("igst", "IGST"),
    ...(hasUnassigned ? [money("unassigned", "Unassigned")] : []),
    money("total", "Total"),
  ];

  return (
    <div>
      {toolbar}
      <p className="mb-4 text-sm text-ink/70">
        Seller GSTIN {r.seller.gstin}
        {r.seller.legalName && <> · {r.seller.legalName}</>}
        {r.seller.state && (
          <>
            {" "}
            · registered in {r.seller.state} ({r.seller.stateCode})
          </>
        )}
      </p>
      {t.orders === 0 ? (
        <div className="rounded-lg border border-sand bg-white">
          <EmptyState title="No sales in this month" />
        </div>
      ) : (
        <div className="content-reveal space-y-6">
          <div className="grid gap-4 sm:grid-cols-3 xl:grid-cols-6">
            <StatTile label="Orders" value={count(t.orders)} />
            <StatTile label="Taxable value" value={formatMoney(t.taxable)} />
            <StatTile label="CGST" value={formatMoney(t.cgst)} />
            <StatTile label="SGST" value={formatMoney(t.sgst)} />
            <StatTile label="IGST" value={formatMoney(t.igst)} />
            <StatTile label="Total incl. GST" value={formatMoney(t.total)} />
            {t.unassigned > 0 && <StatTile label="Unassigned GST" value={formatMoney(t.unassigned)} sub="delivery state not recognised" />}
          </div>
          <section aria-labelledby="gst-by-rate">
            <h2 id="gst-by-rate" className="mb-3 font-serif text-xl text-ink">
              By GST rate
            </h2>
            <DataTable columns={rateColumns} rows={r.byRate} />
          </section>
          <section aria-labelledby="gst-by-place">
            <h2 id="gst-by-place" className="mb-3 font-serif text-xl text-ink">
              By place of supply
            </h2>
            <DataTable columns={placeColumns} rows={r.byPlace} />
          </section>
          <div className="space-y-1 text-sm text-ink/60">
            <p>Only sales count: not cancelled, and cash on delivery or paid online.</p>
            {r.untaxedOrders > 0 && (
              <p>
                {count(r.untaxedOrders)} orders have no GST rate saved (placed before GST was set up) and are counted at 0%, no tax. Their printed bills may show today&apos;s rate.
              </p>
            )}
            {r.unknownPlaceOrders > 0 && (
              <p>
                {count(r.unknownPlaceOrders)} orders have a delivery state that isn&apos;t recognised; their tax is shown as Unassigned instead of CGST/SGST or IGST.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
