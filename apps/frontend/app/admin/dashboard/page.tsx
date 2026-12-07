"use client";

import { useState } from "react";
import Link from "next/link";
import { BadgeCheck, Package, Users } from "lucide-react";
import { api } from "@/lib/api";
import { formatDateTime, formatMoney, humanize } from "@/lib/format";
import type { Order } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { Badge, orderStatusTone } from "@/components/ui/Badge";
import { buttonClasses } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/States";
import { AdminDashboardStatsSkeleton, AdminDashboardPanelsSkeleton, AdminChartSkeleton } from "@/components/admin/AdminSkeletons";
import { DataTable, PageHeader } from "@/components/admin/AdminKit";
import type { Column } from "@/components/admin/AdminKit";
import { PeriodTiles } from "@/components/admin/dashboard/PeriodTiles";
import { SalesChart, type Metric } from "@/components/admin/dashboard/SalesChart";
import { AttentionBox, StatusBoxes } from "@/components/admin/dashboard/StatusAndAttention";
import { TopLists } from "@/components/admin/dashboard/TopLists";
import { RANGES, type DashboardSummary, type DashboardTop, type Range, type SalesDay } from "@/components/admin/dashboard/types";

const QUICK_LINKS = [
  { href: "/admin/orders", label: "Manage orders" },
  { href: "/admin/products", label: "Add or edit products" },
  { href: "/admin/reviews", label: "Moderate reviews" },
  { href: "/admin/users", label: "Customers" },
];

export default function AdminDashboardPage() {
  const [range, setRange] = useState<Range>(30);
  const summary = useApi(async () => (await api.get<DashboardSummary>("/admin/dashboard")).data);
  const [metric, setMetric] = useState<Metric>("value");
  const [asTable, setAsTable] = useState(false);
  // Tagged with its range: useApi keeps the previous data while loading and after an error, and that must not pass for the new range.
  const sales = useApi(async () => ({ range, days: (await api.get<SalesDay[]>(`/admin/dashboard/sales?days=${range}`)).data }), [range]);
  const top = useApi(async () => (await api.get<DashboardTop>(`/admin/dashboard/top?days=${range}`)).data, [range]);
  // First page only: 25 rows, of which the newest 5 are shown.
  const recent = useApi(async () => (await api.get<Order[]>("/admin/orders?page=1")).data.slice(0, 5));

  const columns: Column<Order>[] = [
    { key: "invoice", header: "Order", render: (o) => <span className="font-medium">#{o.invoiceId}</span> },
    { key: "customer", header: "Customer", render: (o) => o.user?.name ?? "-" },
    { key: "date", header: "Placed", render: (o) => formatDateTime(o.createdAt) },
    { key: "amount", header: "Total", render: (o) => formatMoney(o.amount) },
    { key: "status", header: "Status", render: (o) => <Badge tone={orderStatusTone(o.orderStatus)}>{humanize(o.orderStatus)}</Badge> },
  ];

  const s = summary.data;
  return (
    <div>
      <PageHeader title="Dashboard" description="How the store is doing right now." />

      {/* Headline numbers */}
      {summary.loading && !s ? (
        <AdminDashboardStatsSkeleton />
      ) : summary.message && !s ? (
        <ErrorState message={summary.message} onRetry={summary.reload} />
      ) : s ? (
        <PeriodTiles data={s} />
      ) : null}

      {/* Status and attention */}
      {s ? (
        <div className="content-reveal mt-6 grid gap-4 lg:grid-cols-2">
          <StatusBoxes counts={s.statusCounts} />
          <div className="space-y-4">
            <AttentionBox a={s.attention} />
            <div className="grid grid-cols-2 gap-4 text-sm">
              <Link href="/admin/products" className="flex items-center gap-3 rounded-lg border border-sand bg-white p-4 hover:border-gold">
                <Package className="h-5 w-5 text-gold-dark" aria-hidden />
                <span>
                  <span className="block font-serif text-2xl text-ink">{s.totalProducts.toLocaleString("en-IN")}</span>
                  <span className="text-ink/60">active products</span>
                </span>
              </Link>
              <Link href="/admin/users" className="flex items-center gap-3 rounded-lg border border-sand bg-white p-4 hover:border-gold">
                <Users className="h-5 w-5 text-gold-dark" aria-hidden />
                <span>
                  <span className="block font-serif text-2xl text-ink">{s.totalUsers.toLocaleString("en-IN")}</span>
                  <span className="text-ink/60">customers</span>
                </span>
              </Link>
            </div>
          </div>
        </div>
      ) : summary.loading ? (
        <div className="mt-6">
          <AdminDashboardPanelsSkeleton />
        </div>
      ) : null}

      {/* Trends: one range control drives the chart and the rankings */}
      <section aria-labelledby="trends" className="mt-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="trends" className="font-serif text-xl text-ink">
            Trends
          </h2>
          <div role="group" aria-label="Time range" className="inline-flex rounded-md border border-sand bg-white p-0.5 text-sm">
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={range === r}
                onClick={() => setRange(r)}
                className={`rounded px-3 py-1 ${range === r ? "bg-ink text-white" : "text-ink/70 hover:text-ink"}`}
              >
                {r} days
              </button>
            ))}
          </div>
        </div>

        {sales.message ? (
          <ErrorState message={`Could not load sales for the last ${range} days. ${sales.message}`} onRetry={sales.reload} />
        ) : sales.data?.range === range ? (
          <SalesChart days={sales.data.days} metric={metric} onMetric={setMetric} asTable={asTable} onAsTable={setAsTable} />
        ) : (
          <AdminChartSkeleton />
        )}

        <div className="mt-4">
          {top.message ? (
            <ErrorState message={`Could not load the rankings for the last ${range} days. ${top.message}`} onRetry={top.reload} />
          ) : top.data?.days === range ? (
            <TopLists data={top.data} />
          ) : (
            <AdminDashboardPanelsSkeleton columns={3} />
          )}
        </div>
      </section>

      <section aria-labelledby="recent-orders" className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="recent-orders" className="font-serif text-xl text-ink">
            Recent orders
          </h2>
          <Link href="/admin/orders" className="text-sm font-medium text-gold-dark hover:underline">
            View all
          </Link>
        </div>
        {recent.message && !recent.data ? (
          <ErrorState message={recent.message} onRetry={recent.reload} />
        ) : (
          <DataTable columns={columns} rows={recent.data} loading={recent.loading && !recent.data} emptyTitle="No orders yet" emptyDescription="New orders will show up here." />
        )}
      </section>

      <section aria-labelledby="quick-links" className="mt-8">
        <h2 id="quick-links" className="mb-3 font-serif text-xl text-ink">
          Quick links
        </h2>
        <div className="flex flex-wrap gap-3">
          {QUICK_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={buttonClasses("outline")}>
              <BadgeCheck className="h-4 w-4" aria-hidden /> {l.label}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
