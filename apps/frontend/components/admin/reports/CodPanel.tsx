"use client";

import { useState } from "react";
import { reportFileName } from "@ecommerce/shared-types";
import type { CancellationByPincode, CancellationByState, CodReport, CodUnreconciledRow } from "@ecommerce/shared-types";
import { api, qs } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import { Badge } from "@/components/ui/Badge";
import { ErrorState, Skeleton } from "@/components/ui/States";
import { DataTable } from "@/components/admin/AdminKit";
import type { Column } from "@/components/admin/AdminKit";
import { AdminDashboardPanelsSkeleton } from "@/components/admin/AdminSkeletons";
import { SkeletonRegion } from "@/components/ui/Skeletons";
import { DownloadCsvButton } from "./DownloadCsvButton";
import { RangeToggle } from "./RangeToggle";
import { StatTile, count, percent } from "./StatTile";
import { localDay } from "./dates";

const DAY_OPTIONS: { value: number; label: string }[] = [
  { value: 30, label: "30 days" },
  { value: 90, label: "90 days" },
];

const rateTone = (rate: number) => (rate >= 0.3 ? "danger" : rate >= 0.15 ? "gold" : "neutral");
const place = (city: string | null, state: string | null) => [city, state].filter(Boolean).join(", ") || "-";
const daysAgo = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));

const EMPTY_CANCEL = { title: "No cancellations to show", description: "Only places with at least 5 COD orders and one cancellation are listed." };

function TilesSkeleton() {
  return (
    <SkeletonRegion className="grid gap-4 sm:grid-cols-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="space-y-2 rounded-lg border border-sand bg-white p-4">
          <Skeleton className="h-8 w-28" />
          <Skeleton className="h-4 w-36" />
        </div>
      ))}
    </SkeletonRegion>
  );
}

export function CodPanel() {
  const [days, setDays] = useState(30);
  const [page, setPage] = useState(1);
  const summary = useApi(async () => (await api.get<CodReport>(`/admin/reports/cod${qs({ days })}`)).data, [days]);
  const list = useApi(() => api.get<CodUnreconciledRow[]>(`/admin/reports/cod/unreconciled${qs({ page })}`), [page]);

  // "To reconcile" is all-time, so any loaded summary serves it; the cancellation figures belong to one window.
  const u = summary.data?.unreconciled;
  const win = summary.data?.days === days ? summary.data : null;
  const rows = list.data?.data;

  const unreconciledColumns: Column<CodUnreconciledRow>[] = [
    { key: "invoice", header: "Order", render: (o) => <span className="font-medium">#{o.invoiceId}</span> },
    { key: "placed", header: "Placed", render: (o) => formatDate(o.createdAt) },
    {
      key: "customer",
      header: "Customer",
      render: (o) => (
        <div>
          <div>{o.customerName}</div>
          {o.phone && <div className="text-xs text-ink/55">{o.phone}</div>}
        </div>
      ),
    },
    { key: "place", header: "Place", render: (o) => place(o.city, o.state) },
    { key: "amount", header: "Amount", className: "text-right", render: (o) => formatMoney(o.amount) },
    { key: "courier", header: "Courier", render: (o) => o.courierName ?? "-" },
    { key: "tracking", header: "Tracking no", render: (o) => o.trackingNumber ?? "-" },
  ];
  const rateCell = (row: { rate: number }) => <Badge tone={rateTone(row.rate)}>{percent(row.rate)}</Badge>;
  const stateColumns: Column<CancellationByState>[] = [
    { key: "state", header: "State" },
    { key: "orders", header: "Orders", className: "text-right", render: (row) => count(row.orders) },
    { key: "cancelled", header: "Cancelled", className: "text-right", render: (row) => count(row.cancelled) },
    { key: "rate", header: "Rate", render: rateCell },
  ];
  const pincodeColumns: Column<CancellationByPincode>[] = [
    { key: "pincode", header: "Pincode" },
    { key: "place", header: "Place", render: (row) => place(row.city, row.state) },
    { key: "orders", header: "Orders", className: "text-right", render: (row) => count(row.orders) },
    { key: "cancelled", header: "Cancelled", className: "text-right", render: (row) => count(row.cancelled) },
    { key: "rate", header: "Rate", render: rateCell },
  ];

  return (
    <div className="space-y-10">
      <section aria-labelledby="cod-reconcile">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="cod-reconcile" className="font-serif text-xl text-ink">
            Cash to reconcile
          </h2>
          <DownloadCsvButton endpoint="/admin/reports/cod/unreconciled.csv" fileName={reportFileName.codUnreconciled(localDay())} disabled={!u || u.orders === 0} />
        </div>
        <p className="mb-4 text-sm text-ink/60">
          Delivered cash-on-delivery orders not yet marked paid. Mark them paid from the Orders page once the courier remits the cash.
        </p>
        {summary.message && !u ? (
          <ErrorState message={summary.message} onRetry={summary.reload} />
        ) : !u ? (
          <TilesSkeleton />
        ) : (
          <div className="content-reveal grid gap-4 sm:grid-cols-3">
            <StatTile label="Orders" value={count(u.orders)} />
            <StatTile label="Amount to collect" value={formatMoney(u.amount)} />
            <StatTile
              label="Oldest"
              value={u.oldestAt ? formatDate(u.oldestAt) : "-"}
              sub={u.oldestAt ? `placed ${count(daysAgo(u.oldestAt))} days ago` : undefined}
            />
          </div>
        )}
        <div className="mt-4" aria-live="polite">
          {list.message && !rows ? (
            <ErrorState message={list.message} onRetry={list.reload} />
          ) : (
            <DataTable
              columns={unreconciledColumns}
              rows={rows}
              loading={list.loading && !rows}
              emptyTitle="Nothing to reconcile"
              server={{ page: list.data?.pagination?.page ?? page, totalPages: list.data?.pagination?.totalPages ?? 1, onPage: setPage }}
            />
          )}
        </div>
      </section>

      <section aria-labelledby="cod-cancellations">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="cod-cancellations" className="font-serif text-xl text-ink">
            Cancellations
          </h2>
          <RangeToggle label="Time range" options={DAY_OPTIONS} value={days} onChange={setDays} />
        </div>
        {summary.message ? (
          <ErrorState message={`Could not load cancellations for the last ${days} days. ${summary.message}`} onRetry={summary.reload} />
        ) : !win ? (
          <AdminDashboardPanelsSkeleton />
        ) : (
          <div className="content-reveal">
            <p className="mb-4 text-sm text-ink/70">
              {count(win.window.cancelled)} of {count(win.window.orders)} COD orders placed in the last {win.days} days were cancelled ({percent(win.window.rate)}).
            </p>
            <div className="grid gap-4 lg:grid-cols-2">
              <section aria-labelledby="cod-by-state">
                <h3 id="cod-by-state" className="mb-3 font-serif text-lg text-ink">
                  By state
                </h3>
                <DataTable columns={stateColumns} rows={win.byState} emptyTitle={EMPTY_CANCEL.title} emptyDescription={EMPTY_CANCEL.description} />
              </section>
              <section aria-labelledby="cod-by-pincode">
                <h3 id="cod-by-pincode" className="mb-3 font-serif text-lg text-ink">
                  By pincode
                </h3>
                <DataTable columns={pincodeColumns} rows={win.byPincode} emptyTitle={EMPTY_CANCEL.title} emptyDescription={EMPTY_CANCEL.description} />
              </section>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
