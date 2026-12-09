"use client";

import { Suspense, useEffect, useState } from "react";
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
import { BULK_ORDER_MAX, BulkStatusBar } from "@/components/admin/orders/BulkStatusBar";
import { OrderDetailModal } from "@/components/admin/orders/OrderDetailModal";
import { ORDERS_REFRESH_EVENT } from "@/components/admin/orders/useNewOrders";
import { ORDER_STATUSES } from "@/components/admin/orders/transitions";
import { ExportOrdersControls } from "@/components/admin/reports/ExportOrdersControls";
import { SHIPMENT_STATUS_LABELS } from "@ecommerce/shared-types";
import { shipmentTone } from "@/components/admin/shipping/shipmentUi";

/**
 * `?status=SHIPPED` (e.g. from the dashboard) opens the list already filtered; `?q=` (e.g. from the activity log)
 * opens it already searched.
 */
function OrdersView() {
  const router = useRouter();
  const params = useSearchParams();
  // The URL is the only source of the filter, so the sidebar link and back/forward always match what is shown.
  const fromUrl = params.get("status") ?? "";
  const status = (ORDER_STATUSES as readonly string[]).includes(fromUrl) ? fromUrl : "";
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [initialQ] = useState(() => (params.get("q") ?? "").trim().slice(0, 100));
  const [q, setQ] = useState(initialQ);
  // The page belongs to the status it was picked under; any status change (select or URL) starts again at page 1.
  const [paging, setPaging] = useState({ status, page: 1 });
  if (paging.status !== status) setPaging({ status, page: 1 });
  const page = paging.status === status ? paging.page : 1;
  const setPage = (p: number) => setPaging({ status, page: p });
  const list = useApi(() => api.get<Order[]>(`/admin/orders${qs({ status, q, page })}`), [status, q, page]);
  const { loading, message, reload } = list;
  const data = list.data?.data;
  const pages = list.data?.pagination?.totalPages ?? 1;

  // "Show" on the new-order toast refreshes the list.
  useEffect(() => {
    window.addEventListener(ORDERS_REFRESH_EVENT, reload);
    return () => window.removeEventListener(ORDERS_REFRESH_EVENT, reload);
  }, [reload]);

  // Always show the freshest copy of the open order (it changes after a reload).
  const selected = data?.find((o) => o.id === selectedId) ?? null;

  // Full orders are kept so the selection survives paging and searching; like the page, it belongs to one status filter.
  const [selection, setSelection] = useState({ status, picked: new Map<string, Order>() });
  if (selection.status !== status) setSelection({ status, picked: new Map() });
  const pickedMap = selection.status === status ? selection.picked : new Map<string, Order>();
  // The freshest copy of each picked order (after a reload); orders cancelled meanwhile drop out.
  const picked = [...pickedMap.values()].map((o) => data?.find((d) => d.id === o.id) ?? o).filter((o) => o.orderStatus !== "CANCELED");
  const full = picked.length >= BULK_ORDER_MAX;
  const updatePicked = (change: (next: Map<string, Order>) => void) =>
    setSelection((prev) => {
      const next = new Map(prev.status === status ? prev.picked : []);
      change(next);
      return { status, picked: next };
    });
  const toggle = (o: Order, on: boolean) =>
    updatePicked((next) => {
      if (on) next.set(o.id, o);
      else next.delete(o.id);
    });
  const selectable = (data ?? []).filter((o) => o.orderStatus !== "CANCELED");
  const pagePicked = selectable.length > 0 && selectable.every((o) => pickedMap.has(o.id));
  const pageFits = picked.length + selectable.filter((o) => !pickedMap.has(o.id)).length <= BULK_ORDER_MAX;
  const togglePage = (on: boolean) =>
    updatePicked((next) => {
      for (const o of selectable) {
        if (on) next.set(o.id, o);
        else next.delete(o.id);
      }
    });
  const keepOnly = (ids: string[]) =>
    updatePicked((next) => {
      for (const id of [...next.keys()]) if (!ids.includes(id)) next.delete(id);
    });

  const columns: Column<Order>[] = [
    {
      key: "pick",
      header: "Select",
      render: (o) => {
        const on = o.orderStatus !== "CANCELED" && pickedMap.has(o.id);
        return (
          <input
            type="checkbox"
            className="h-4 w-4 accent-gold-dark disabled:opacity-40"
            aria-label={`Select order #${o.invoiceId}`}
            disabled={o.orderStatus === "CANCELED" || (!on && full)}
            title={!on && full ? `At most ${BULK_ORDER_MAX} orders at a time` : undefined}
            checked={on}
            onChange={(e) => toggle(o, e.target.checked)}
          />
        );
      },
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
    {
      key: "status",
      header: "Status",
      render: (o) => {
        const parcel = o.shipments?.[0];
        return (
          <div className="flex flex-col items-start gap-1">
            <Badge tone={orderStatusTone(o.orderStatus)}>{humanize(o.orderStatus)}</Badge>
            {parcel && (
              <span className="text-xs text-ink/60" title={parcel.lastError ?? undefined}>
                <Badge tone={parcel.lastError ? "danger" : shipmentTone(parcel.status)}>{parcel.lastError ? "Booking incomplete" : SHIPMENT_STATUS_LABELS[parcel.status]}</Badge>
              </span>
            )}
          </div>
        );
      },
    },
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
          defaultValue={initialQ}
          onSearch={(text) => {
            setQ(text);
            setPage(1);
          }}
        />
        <ExportOrdersControls status={status} />
        {selectable.length > 0 && (
          <label className="flex items-center gap-2 text-sm text-ink/80">
            <input
              type="checkbox"
              className="h-4 w-4 accent-gold-dark disabled:opacity-40"
              checked={pagePicked}
              disabled={!pagePicked && !pageFits}
              title={!pagePicked && !pageFits ? `At most ${BULK_ORDER_MAX} orders at a time` : undefined}
              onChange={(e) => togglePage(e.target.checked)}
            />
            Select this page
          </label>
        )}
        <BulkStatusBar
          selected={picked}
          onClear={() => setSelection({ status, picked: new Map() })}
          onApplied={(failedIds) => {
            keepOnly(failedIds);
            reload();
          }}
        />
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
