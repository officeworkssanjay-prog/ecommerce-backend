"use client";

import { useState } from "react";
import { REPORT_TOP_CUSTOMERS_CSV, reportFileName } from "@ecommerce/shared-types";
import type { CustomerReport, CustomerReportRange, StateSales, TopCustomer } from "@ecommerce/shared-types";
import { api, qs } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import { ErrorState } from "@/components/ui/States";
import { DataTable } from "@/components/admin/AdminKit";
import type { Column } from "@/components/admin/AdminKit";
import { AdminDashboardStatsSkeleton } from "@/components/admin/AdminSkeletons";
import { DownloadCsvButton } from "./DownloadCsvButton";
import { RangeToggle } from "./RangeToggle";
import { StatTile, count, percent } from "./StatTile";

const RANGE_OPTIONS: { value: CustomerReportRange; label: string }[] = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "365", label: "365 days" },
  { value: "all", label: "All time" },
];

type Ranked = TopCustomer & { rank: number };

export function CustomersPanel() {
  const [range, setRange] = useState<CustomerReportRange>("90");
  const state = useApi(async () => (await api.get<CustomerReport>(`/admin/reports/customers${qs({ range })}`)).data, [range]);
  // The previous range's data stays in useApi while loading; never show it under the new range.
  const r = state.data?.range === range ? state.data : null;
  const s = r?.summary;
  const top: Ranked[] | undefined = r?.top.map((c, i) => ({ ...c, rank: i + 1 }));

  const topColumns: Column<Ranked>[] = [
    { key: "rank", header: "#", render: (c) => c.rank },
    {
      key: "customer",
      header: "Customer",
      render: (c) => (
        <div>
          <div>{c.name}</div>
          <div className="text-xs text-ink/55">{c.email}</div>
        </div>
      ),
    },
    { key: "orders", header: "Orders", className: "text-right", render: (c) => count(c.orders) },
    { key: "spend", header: "Spend", className: "text-right", render: (c) => formatMoney(c.spend) },
    { key: "last", header: "Last order", render: (c) => formatDate(c.lastOrderAt) },
  ];
  const stateColumns: Column<StateSales>[] = [
    { key: "state", header: "State" },
    { key: "orders", header: "Orders", className: "text-right", render: (row) => count(row.orders) },
    { key: "customers", header: "Customers", className: "text-right", render: (row) => count(row.customers) },
    { key: "spend", header: "Spend", className: "text-right", render: (row) => formatMoney(row.spend) },
  ];

  return (
    <section aria-labelledby="customers-heading">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="customers-heading" className="font-serif text-xl text-ink">
          Customers
        </h2>
        <RangeToggle label="Time range" options={RANGE_OPTIONS} value={range} onChange={setRange} />
      </div>

      {state.message ? (
        <ErrorState message={state.message} onRetry={state.reload} />
      ) : !s ? (
        <AdminDashboardStatsSkeleton />
      ) : (
        <div className="content-reveal grid gap-4 sm:grid-cols-3 xl:grid-cols-6">
          <StatTile label="Customers who ordered" value={count(s.activeCustomers)} />
          <StatTile label="New customers" value={count(s.newCustomers)} sub="first order in this period" />
          <StatTile label="Returning customers" value={count(s.returningCustomers)} />
          <StatTile
            label={`Repeat customers (${percent(s.activeCustomers ? s.repeatCustomers / s.activeCustomers : 0)})`}
            value={count(s.repeatCustomers)}
            sub="2+ orders ever"
          />
          <StatTile label="Orders" value={count(s.orders)} />
          <StatTile label="Spend" value={formatMoney(s.spend)} />
        </div>
      )}

      {!state.message && (
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <section aria-labelledby="top-customers">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 id="top-customers" className="font-serif text-lg text-ink">
                  Top customers
                </h3>
                <p className="text-xs text-ink/55">The file holds up to {REPORT_TOP_CUSTOMERS_CSV.toLocaleString("en-IN")} customers.</p>
              </div>
              <DownloadCsvButton endpoint={`/admin/reports/customers.csv${qs({ range })}`} fileName={reportFileName.customers(range)} label="Export CSV" size="sm" disabled={!r || r.top.length === 0} />
            </div>
            <DataTable columns={topColumns} rows={top} loading={!r} emptyTitle="No customers in this period" />
          </section>
          <section aria-labelledby="orders-by-state">
            <h3 id="orders-by-state" className="mb-3 font-serif text-lg text-ink">
              Orders by state (top 15)
            </h3>
            <DataTable columns={stateColumns} rows={r?.byState} loading={!r} emptyTitle="No orders in this period" />
          </section>
        </div>
      )}

      <p className="mt-4 text-sm text-ink/60">Only sales count. Ranges are rolling (the last N days up to now).</p>
    </section>
  );
}
