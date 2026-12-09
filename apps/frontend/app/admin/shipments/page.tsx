"use client";

import { useState } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { SHIPMENT_VIEWS } from "@ecommerce/shared-types";
import { api, errorMessage, qs } from "@/lib/api";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import type { ShipmentListRow } from "@/lib/types";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonClasses } from "@/components/ui/Button";
import { useFeedback } from "@/components/ui/Feedback";
import { ErrorState } from "@/components/ui/States";
import { DataTable, PageHeader } from "@/components/admin/AdminKit";
import type { Column } from "@/components/admin/AdminKit";
import { SearchBox } from "@/components/admin/SearchBox";
import { CodRemittanceCard } from "@/components/admin/shipping/CodRemittanceCard";
import { ShippingCostCard } from "@/components/admin/shipping/ShippingCostCard";
import { PROBLEM_TEXT, shipmentTone } from "@/components/admin/shipping/shipmentUi";
import { cn } from "@/lib/cn";

type View = (typeof SHIPMENT_VIEWS)[number];
const TABS: [View, string][] = [
  ["problems", "Needs attention"],
  ["active", "On the way"],
  ["all", "All parcels"],
];

export default function ShipmentsPage() {
  const { confirm, toast } = useFeedback();
  const [view, setView] = useState<View>("problems");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const list = useApi(() => api.get<ShipmentListRow[]>(`/admin/shipments${qs({ view, q, page })}`), [view, q, page]);
  const rows = list.data?.data;

  const act = async (key: string, action: () => Promise<{ message?: string }>) => {
    setBusy(key);
    try {
      const res = await action();
      if (res.message) toast.success(res.message);
      list.reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const ndr = async (r: ShipmentListRow, action: "re-attempt" | "return") => {
    const ok = await confirm({
      title: action === "re-attempt" ? `Deliver order #${r.order.invoiceId} again?` : `Return the parcel of order #${r.order.invoiceId}?`,
      message: action === "re-attempt" ? `Buyer: ${r.order.customer}, ${r.order.phone}. Calling them first helps the next attempt succeed.` : "The order is cancelled automatically when the parcel is back.",
      confirmLabel: action === "re-attempt" ? "Deliver again" : "Return parcel",
      danger: action === "return",
    });
    if (ok) await act(`ndr-${r.id}`, () => api.post(`/admin/shipments/${r.id}/ndr`, { action }));
  };

  const resolve = async (r: ShipmentListRow) => {
    const ok = await confirm({
      title: "Mark as handled?",
      message: r.order.orderStatus === "CANCELED" ? "The order is already cancelled. The parcel leaves this list." : "The parcel leaves this list. To cancel the order as well, open the order.",
      confirmLabel: "Mark handled",
    });
    if (ok) await act(`resolve-${r.id}`, () => api.post(`/admin/shipments/${r.id}/resolve`, { cancelOrder: false }));
  };

  const columns: Column<ShipmentListRow>[] = [
    {
      key: "order",
      header: "Order",
      render: (r) => (
        <div>
          <Link href={`/admin/orders?q=${r.order.invoiceId}`} className="font-medium underline-offset-2 hover:underline">
            #{r.order.invoiceId}
          </Link>
          <div className="text-xs text-ink/55">
            {r.order.customer} · {r.order.pincode}
          </div>
        </div>
      ),
    },
    {
      key: "parcel",
      header: "Parcel",
      render: (r) => (
        <div>
          <div>{r.courierName ?? "No courier yet"}</div>
          <div className="font-mono text-xs text-ink/55">{r.awb ?? "-"}</div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => (
        <div className="flex flex-col items-start gap-1">
          <Badge tone={shipmentTone(r.status)}>{r.statusLabel}</Badge>
          {r.problem && (
            <span className="text-xs text-danger" title={PROBLEM_TEXT[r.problem].help}>
              {PROBLEM_TEXT[r.problem].label}
            </span>
          )}
        </div>
      ),
    },
    {
      key: "detail",
      header: "Details",
      render: (r) => (
        <div className="max-w-xs text-xs text-ink/70">
          {r.lastError ?? (r.ndrReason ? `${r.ndrAttempts} failed attempt(s): ${r.ndrReason}` : r.lastEventAt ? `Last update ${formatDateTime(r.lastEventAt)}` : `Booked ${formatDate(r.createdAt)}`)}
          <div className="text-ink/50">
            {r.order.paymentMethod === "COD" ? `COD ${formatMoney(r.order.amount)}` : "Prepaid"}
            {r.ndrAction ? ` · asked: ${r.ndrAction}` : ""}
          </div>
        </div>
      ),
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (r) => (
        <div className="flex flex-wrap justify-end gap-2">
          {r.status === "UNDELIVERED" && (
            <>
              <Button size="sm" loading={busy === `ndr-${r.id}`} onClick={() => void ndr(r, "re-attempt")}>
                Deliver again
              </Button>
              <Button size="sm" variant="outline" disabled={busy === `ndr-${r.id}`} onClick={() => void ndr(r, "return")}>
                Return
              </Button>
            </>
          )}
          {(r.problem === "RETURNED" || r.problem === "LOST") && (
            <Button size="sm" variant="outline" loading={busy === `resolve-${r.id}`} onClick={() => void resolve(r)}>
              Mark handled
            </Button>
          )}
          {r.awb && r.active && !["DELIVERED", "RTO_DELIVERED", "CANCELED", "LOST"].includes(r.status) && (
            <Button size="sm" variant="ghost" aria-label={`Sync tracking for order #${r.order.invoiceId}`} loading={busy === `sync-${r.id}`} onClick={() => void act(`sync-${r.id}`, () => api.post(`/admin/shipments/${r.id}/sync`))}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden />
            </Button>
          )}
          {r.labelUrl && (
            <a href={r.labelUrl} target="_blank" rel="noopener noreferrer" className={buttonClasses("ghost", "sm")}>
              Label
            </a>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-8">
      <div>
        <PageHeader
          title="Parcels"
          description="Parcels booked through Shiprocket. Tracking updates arrive by webhook; the daily sync and the button below catch anything missed."
          actions={
            <Button variant="outline" icon={<RefreshCw className="h-4 w-4" aria-hidden />} loading={busy === "sync-due"} onClick={() => void act("sync-due", () => api.post("/admin/shipments/sync-due"))}>
              Sync tracking now
            </Button>
          }
        />
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div role="tablist" aria-label="Which parcels" className="flex rounded-md border border-sand bg-white p-1">
            {TABS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={view === key}
                className={cn("rounded px-3 py-1.5 text-sm", view === key ? "bg-ink text-white" : "text-ink/70 hover:text-ink")}
                onClick={() => {
                  setView(key);
                  setPage(1);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <SearchBox
            label="Order no. or AWB"
            onSearch={(text) => {
              setQ(text);
              setPage(1);
            }}
          />
        </div>
        {list.error && !rows ? (
          <ErrorState message={list.message} onRetry={list.reload} />
        ) : (
          <DataTable
            columns={columns}
            rows={rows}
            loading={list.loading}
            emptyTitle={view === "problems" ? "No parcel needs attention" : "No parcels"}
            emptyDescription={view === "problems" ? "Failed deliveries, returns, losses and stuck bookings show up here." : "Parcels appear once orders are booked with Shiprocket."}
            server={{ page: list.data?.pagination?.page ?? page, totalPages: list.data?.pagination?.totalPages ?? 1, onPage: setPage }}
          />
        )}
      </div>
      <CodRemittanceCard />
      <ShippingCostCard />
    </div>
  );
}
