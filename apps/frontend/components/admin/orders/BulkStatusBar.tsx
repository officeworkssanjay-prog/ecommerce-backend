"use client";

import { useState } from "react";
import Link from "next/link";
import { Printer, Truck } from "lucide-react";
import { BULK_SHIP_MAX, type BulkShipResult } from "@ecommerce/shared-types";
import { api, errorMessage } from "@/lib/api";
import { humanize } from "@/lib/format";
import { printUrl } from "@/lib/invoice";
import type { BulkOrderStatusResult, Order, OrderStatus } from "@/lib/types";
import { Button, buttonClasses } from "@/components/ui/Button";
import { useFeedback } from "@/components/ui/Feedback";
import { Select } from "@/components/ui/Field";
import { BulkResultModal } from "./BulkResultModal";
import { useShippingSettings } from "@/components/admin/shipping/useShippingSettings";
import { ORDER_STATUSES, nextStatuses } from "./transitions";

/** Same limit as BULK_ORDER_MAX in @ecommerce/shared-types (the server enforces it). */
export const BULK_ORDER_MAX = 100;
const MAX_PRINT = 50;
const TARGETS = ORDER_STATUSES.filter((s) => s !== "PENDING");

const orders = (n: number) => `${n} order${n === 1 ? "" : "s"}`;

/** Mirrors the server: only unpaid cash-on-delivery orders that are not cancelled can be marked as paid. */
const canMarkPaid = (o: Order) => o.paymentMethod === "COD" && o.paymentStatus === "UNPAID" && o.orderStatus !== "CANCELED";

/**
 * Actions for the orders picked on the Orders page: change their status, mark them paid, or print them.
 * `onApplied` gets the ids that failed, so only those stay selected.
 */
export function BulkStatusBar({ selected, onClear, onApplied }: { selected: Order[]; onClear: () => void; onApplied: (failedIds: string[]) => void }) {
  const { confirm, toast } = useFeedback();
  const [status, setStatus] = useState<OrderStatus | "">("");
  const [payment, setPayment] = useState<"" | "PAID">("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<BulkOrderStatusResult | null>(null);
  const [shipping, setShipping] = useState(false);
  const { shiprocket } = useShippingSettings();

  const n = selected.length;
  if (n === 0 && !result) return null;

  const apply = async () => {
    if (!status && !payment) return;
    const lines: string[] = [];
    if (status) {
      const movable = selected.filter((o) => nextStatuses(o).includes(status)).length;
      lines.push(
        movable === n
          ? `All ${orders(n)} can move to ${humanize(status)}.`
          : `${movable} of ${n} can move to ${humanize(status)}; the others will be skipped and listed.`
      );
    }
    if (payment) {
      const payable = selected.filter(canMarkPaid).length;
      lines.push(
        payable === n
          ? `All ${orders(n)} are unpaid cash-on-delivery orders and will be marked as paid.`
          : `${payable} of ${n} are unpaid cash-on-delivery orders that can be marked as paid; the others will be skipped.`
      );
    }
    if (status === "CANCELED") lines.push("Their items go back into stock and coupon uses are released. This cannot be undone.");

    const ok = await confirm({
      title: status ? `Change ${orders(n)} to ${humanize(status)}?` : `Mark ${orders(n)} as paid?`,
      message: lines.join(" "),
      confirmLabel: status === "CANCELED" ? "Cancel orders" : "Apply",
      danger: status === "CANCELED",
    });
    if (!ok) return;

    setBusy(true);
    try {
      const body = { ids: selected.map((o) => o.id), ...(status ? { orderStatus: status } : {}), ...(payment ? { paymentStatus: payment } : {}) };
      const { data } = await api.post<BulkOrderStatusResult>("/admin/orders/bulk-status", body);
      setStatus("");
      setPayment("");
      if (data.failed.length === 0) {
        toast.success(`Updated ${orders(data.updated)}${data.unchanged > 0 ? `, ${data.unchanged} already had this status` : ""}`);
      } else {
        setResult(data);
      }
      onApplied(data.failed.map((f) => f.id));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const ship = async () => {
    const ready = selected.filter((o) => o.orderStatus === "PROCESSED_AND_READY_TO_SHIP" && !(o.shipments?.length ?? 0)).length;
    const ok = await confirm({
      title: `Book ${orders(n)} with Shiprocket?`,
      message: `${ready === n ? `All ${orders(n)} are` : `${ready} of ${n} are`} ready to ship and not booked yet; each gets Shiprocket’s recommended courier, a pickup and a label. The others will be skipped and listed. This can take a few seconds per order.`,
      confirmLabel: "Book parcels",
    });
    if (!ok) return;
    setShipping(true);
    try {
      const { data } = await api.post<BulkShipResult>("/admin/shipments/bulk", { ids: selected.map((o) => o.id) });
      if (data.failed.length === 0) toast.success(`Booked ${orders(data.shipped)}`);
      else setResult({ updated: data.shipped, unchanged: 0, failed: data.failed });
      for (const w of data.warnings) toast.info(`#${w.invoiceId}: ${w.message}`);
      onApplied(data.failed.map((f) => f.id));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setShipping(false);
    }
  };

  return (
    <>
      {n > 0 && (
        <div role="region" aria-label="Selected orders" className="flex w-full flex-wrap items-center gap-3 rounded-lg border border-gold/50 bg-parchment/50 px-3 py-2">
          <span className="text-sm font-semibold text-ink" aria-live="polite">
            {n} selected
          </span>
          <Button size="sm" variant="ghost" onClick={onClear}>
            Clear
          </Button>
          {n >= BULK_ORDER_MAX && (
            <span role="status" className="text-sm text-danger">
              At most {BULK_ORDER_MAX} orders at a time
            </span>
          )}
          <Select aria-label="Change order status" value={status} onChange={(e) => setStatus(e.target.value as OrderStatus | "")} className="w-56">
            <option value="">Change status…</option>
            {TARGETS.map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </Select>
          <Select aria-label="Payment" value={payment} onChange={(e) => setPayment(e.target.value as "" | "PAID")} className="w-40">
            <option value="">Payment…</option>
            <option value="PAID">Mark as paid</option>
          </Select>
          <Button onClick={() => void apply()} disabled={!status && !payment} loading={busy}>
            Apply
          </Button>
          {shiprocket &&
            (n > BULK_SHIP_MAX ? (
              <p role="status" className="text-sm text-danger">
                Select at most {BULK_SHIP_MAX} orders to book
              </p>
            ) : (
              <Button variant="outline" icon={<Truck className="h-4 w-4" aria-hidden />} loading={shipping} onClick={() => void ship()}>
                Book with Shiprocket
              </Button>
            ))}
          {n > MAX_PRINT ? (
            <p role="status" className="text-sm text-danger">
              Select at most {MAX_PRINT} orders to print
            </p>
          ) : (
            <Link href={printUrl(selected.map((o) => o.id))} target="_blank" className={buttonClasses("outline")}>
              <Printer className="h-4 w-4" aria-hidden /> Print selected ({n})
            </Link>
          )}
        </div>
      )}
      <BulkResultModal result={result} onClose={() => setResult(null)} />
    </>
  );
}
