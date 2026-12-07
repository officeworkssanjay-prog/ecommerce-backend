"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Printer } from "lucide-react";
import { api, qs } from "@/lib/api";
import { formatDateTime, formatMoney, humanize } from "@/lib/format";
import type { Order } from "@/lib/types";
import { printUrl } from "@/lib/invoice";
import { useApi } from "@/lib/useApi";
import { Badge, orderStatusTone } from "@/components/ui/Badge";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Select } from "@/components/ui/Field";
import { ErrorState } from "@/components/ui/States";
import { DataTable, PageHeader } from "@/components/admin/AdminKit";
import { AdminPageSkeleton } from "@/components/admin/AdminSkeletons";
import { SearchBox } from "@/components/admin/SearchBox";
import type { Column } from "@/components/admin/AdminKit";
import { OrderDetailModal } from "@/components/admin/orders/OrderDetailModal";
import { ORDER_STATUSES } from "@/components/admin/orders/transitions";
import { ExportOrdersControls } from "@/components/admin/reports/ExportOrdersControls";

const MAX_PRINT = 50;

/** `?status=SHIPPED` (e.g. from the dashboard) opens the list already filtered. */
function OrdersView() {
  const router = useRouter();
  const params = useSearchParams();
  // The URL is the only source of the filter, so the sidebar link and back/forward always match what is shown.
  const fromUrl = params.get("status") ?? "";
  const status = (ORDER_STATUSES as readonly string[]).includes(fromUrl) ? fromUrl : "";
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  // The page belongs to the status it was picked under; any status change (select or URL) starts again at page 1.
  const [paging, setPaging] = useState({ status, page: 1 });
  if (paging.status !== status) setPaging({ status, page: 1 });
  const page = paging.status === status ? paging.page : 1;
  const setPage = (p: number) => setPaging({ status, page: p });
  const list = useApi(() => api.get<Order[]>(`/admin/orders${qs({ status, q, page })}`), [status, q, page]);
  const { loading, message, reload } = list;
  const data = list.data?.data;
  const pages = list.data?.pagination?.totalPages ?? 1;

  // Always show the freshest copy of the open order (it changes after a reload).
  const selected = data?.find((o) => o.id === selectedId) ?? null;

  // Only orders still on screen count; cancelled orders are never printed.
  const printable = (data ?? []).filter((o) => o.orderStatus !== "CANCELED");
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const picked = printable.filter((o) => checked.has(o.id)).map((o) => o.id);
  const allIds = printable.slice(0, MAX_PRINT).map((o) => o.id);
  const allPicked = allIds.length > 0 && allIds.every((id) => checked.has(id));
  const toggle = (id: string, on: boolean) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const columns: Column<Order>[] = [
    {
      key: "pick",
      header: "Print",
      render: (o) => (
        <input
          type="checkbox"
          className="h-4 w-4 accent-gold-dark"
          aria-label={`Select order #${o.invoiceId} for printing`}
          disabled={o.orderStatus === "CANCELED"}
          checked={o.orderStatus !== "CANCELED" && checked.has(o.id)}
          onChange={(e) => toggle(o.id, e.target.checked)}
        />
      ),
    },
    { key: "invoice", header: "Order", render: (o) => <span className="font-medium">#{o.invoiceId}</span> },
    {
      key: "customer",
      header: "Customer",
      render: (o) => (
        <div>
          <div>{o.user?.name ?? "-"}</div>
          <div className="text-xs text-ink/55">{o.user?.email}</div>
        </div>
      ),
    },
    { key: "date", header: "Placed", render: (o) => formatDateTime(o.createdAt) },
    { key: "items", header: "Items", render: (o) => o.productQty },
    { key: "amount", header: "Total", render: (o) => formatMoney(o.amount) },
    {
      key: "payment",
      header: "Payment",
      render: (o) => (
        <div className="flex flex-col items-start gap-1">
          <span className="text-xs text-ink/60">{o.paymentMethod}</span>
          <Badge tone={o.paymentStatus === "PAID" ? "success" : "gold"}>{o.paymentStatus === "PAID" ? "Paid" : "Unpaid"}</Badge>
        </div>
      ),
    },
    { key: "status", header: "Status", render: (o) => <Badge tone={orderStatusTone(o.orderStatus)}>{humanize(o.orderStatus)}</Badge> },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (o) => (
        <div className="flex justify-end gap-2">
          {o.orderStatus !== "CANCELED" && (
            <Link href={printUrl([o.id])} target="_blank" className={buttonClasses("outline", "sm")} aria-label={`Print label and bill for order #${o.invoiceId}`}>
              <Printer className="h-3.5 w-3.5" aria-hidden /> Print
            </Link>
          )}
          <Button size="sm" variant="outline" onClick={() => setSelectedId(o.id)} aria-label={`View order #${o.invoiceId}`}>
            View
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader title="Orders" description="Review orders and move them through fulfilment." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Select aria-label="Filter by order status" value={status} onChange={(e) => router.replace(`/admin/orders${qs({ status: e.target.value })}`, { scroll: false })}
          className="w-64"
        >
          <option value="">All statuses</option>
          {ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {humanize(s)}
            </option>
          ))}
        </Select>
        <SearchBox
          label="Order no., customer, phone or AWB"
          onSearch={(text) => {
            setQ(text);
            setPage(1);
          }}
        />
        <ExportOrdersControls status={status} />
        {allIds.length > 0 && (
          <label className="flex items-center gap-2 text-sm text-ink/80">
            <input type="checkbox" className="h-4 w-4 accent-gold-dark" checked={allPicked} onChange={(e) => setChecked(new Set(e.target.checked ? allIds : []))} />
            Select this page
          </label>
        )}
        {picked.length > MAX_PRINT ? (
          <p role="status" className="text-sm text-danger">
            Select at most {MAX_PRINT} orders to print
          </p>
        ) : (
          picked.length > 0 && (
            <Link href={printUrl(picked)} target="_blank" className={buttonClasses("primary")}>
              <Printer className="h-4 w-4" aria-hidden /> Print selected ({picked.length})
            </Link>
          )
        )}
      </div>
      <div aria-live="polite">
        {message && !data ? (
          <ErrorState message={message} onRetry={reload} />
        ) : (
          <DataTable columns={columns} rows={data} loading={loading && !data} emptyTitle={q ? "No orders match your search" : status ? "No orders with this status" : "No orders yet"} server={{ page: list.data?.pagination?.page ?? page, totalPages: pages, onPage: setPage }} />
        )}
      </div>
      <OrderDetailModal order={selected} onClose={() => setSelectedId(null)} onChanged={reload} />
    </div>
  );
}

export default function AdminOrdersPage() {
  return (
    <Suspense fallback={<AdminPageSkeleton />}>
      <OrdersView />
    </Suspense>
  );
}
