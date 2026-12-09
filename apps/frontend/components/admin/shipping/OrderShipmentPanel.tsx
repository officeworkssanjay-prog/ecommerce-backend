"use client";

import { useState } from "react";
import { ExternalLink, FileText, RefreshCw, Truck } from "lucide-react";
import { SHIPMENT_CANCELLABLE } from "@ecommerce/shared-types";
import { api, errorMessage, qs } from "@/lib/api";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import type { AdminShipment, CourierOption, Order } from "@/lib/types";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonClasses } from "@/components/ui/Button";
import { useFeedback } from "@/components/ui/Feedback";
import { FormError, Input } from "@/components/ui/Field";
import { ParcelTimeline } from "@/components/order/ParcelTimeline";
import { PROBLEM_TEXT, shipmentTone } from "./shipmentUi";

type Busy = null | "couriers" | "book" | "sync" | "cancel" | "manifest" | "ndr" | "resolve";

/**
 * Shiprocket parcel of one order: book it (courier, size), then label, pickup, tracking and problems.
 * Every action reports Shiprocket's own message when it fails.
 */
export function OrderShipmentPanel({ order, onChanged }: { order: Order; onChanged: () => void }) {
  const { confirm, toast } = useFeedback();
  const list = useApi(async () => (await api.get<AdminShipment[]>(`/admin/orders/${order.id}/shipments`)).data, [order.id]);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [couriers, setCouriers] = useState<CourierOption[] | null>(null);
  const [courierId, setCourierId] = useState<number | "">("");
  const [size, setSize] = useState({ weightGrams: "", lengthCm: "", breadthCm: "", heightCm: "" });

  const shipments = list.data ?? [];
  const active = shipments.find((s) => s.active) ?? null;
  const past = shipments.filter((s) => s !== active);
  const ready = order.orderStatus === "PROCESSED_AND_READY_TO_SHIP";

  const run = async (kind: Busy, action: () => Promise<string | void>) => {
    setBusy(kind);
    setError(null);
    try {
      const message = await action();
      if (message) toast.success(message);
      list.reload();
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const parcelBody = () => {
    const body: Record<string, number> = {};
    for (const [k, v] of Object.entries(size)) if (v.trim()) body[k] = Number(v);
    return body;
  };

  const loadCouriers = () =>
    run("couriers", async () => {
      const res = await api.get<CourierOption[]>(`/admin/orders/${order.id}/couriers${qs({ weightGrams: size.weightGrams || undefined })}`);
      setCouriers(res.data);
      setCourierId(res.data.find((c) => c.recommended)?.courierId ?? res.data[0]?.courierId ?? "");
      if (res.data.length === 0) setError("No courier serves this pincode for this parcel. Check the address or the parcel size.");
    });

  const book = (retry = false) =>
    run("book", async () => {
      const res = await api.post<AdminShipment>(`/admin/orders/${order.id}/shipments`, retry ? {} : { ...parcelBody(), ...(courierId ? { courierId } : {}) });
      setCouriers(null);
      return res.message;
    });

  const cancelParcel = async (s: AdminShipment) => {
    const ok = await confirm({
      title: "Cancel this parcel?",
      message: "The booking is cancelled at Shiprocket. The order stays ready to ship, so you can book it again (for example with another courier or size).",
      confirmLabel: "Cancel parcel",
      danger: true,
    });
    if (ok) await run("cancel", async () => (await api.post(`/admin/shipments/${s.id}/cancel`)).message);
  };

  const manifest = (s: AdminShipment) =>
    run("manifest", async () => {
      const res = await api.post<AdminShipment>(`/admin/shipments/${s.id}/manifest`);
      if (res.data.manifestUrl) window.open(res.data.manifestUrl, "_blank", "noopener");
    });

  const ndr = async (s: AdminShipment, action: "re-attempt" | "return") => {
    const ok = await confirm({
      title: action === "re-attempt" ? "Ask for another delivery attempt?" : "Ask the courier to return the parcel?",
      message: action === "re-attempt" ? "Call the buyer first if you can, so the next attempt succeeds." : "The order is cancelled automatically when the parcel is back at the store.",
      confirmLabel: action === "re-attempt" ? "Deliver again" : "Return parcel",
      danger: action === "return",
    });
    if (ok) await run("ndr", async () => (await api.post(`/admin/shipments/${s.id}/ndr`, { action })).message);
  };

  const resolve = async (s: AdminShipment, cancelOrder: boolean) => {
    const ok = await confirm({
      title: cancelOrder ? `Cancel order #${order.invoiceId} and mark as handled?` : "Mark as handled?",
      message: cancelOrder ? "The items go back into stock. Refund the buyer separately if they paid online." : "The parcel leaves the problems list.",
      confirmLabel: cancelOrder ? "Cancel order" : "Mark handled",
      danger: cancelOrder,
    });
    if (ok) await run("resolve", async () => (await api.post(`/admin/shipments/${s.id}/resolve`, { cancelOrder })).message);
  };

  if (list.error) return <FormError message={list.message} />;
  if (list.loading && !list.data) return <p className="text-sm text-ink/55">Loading parcel…</p>;

  return (
    <div className="flex flex-col gap-4" aria-live="polite">
      <FormError message={error} />

      {active ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={shipmentTone(active.status)}>{active.statusLabel}</Badge>
            {active.problem && <Badge tone="danger">{PROBLEM_TEXT[active.problem].label}</Badge>}
            {active.providerStatus && active.providerStatus.toUpperCase() !== active.statusLabel.toUpperCase() && <span className="text-xs text-ink/55">Courier says: {active.providerStatus}</span>}
          </div>
          <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            <div>
              <dt className="inline text-ink/60">Courier: </dt>
              <dd className="inline">{active.courierName ?? "Not assigned yet"}</dd>
            </div>
            <div>
              <dt className="inline text-ink/60">AWB: </dt>
              <dd className="inline font-mono">{active.awb ?? "-"}</dd>
            </div>
            <div>
              <dt className="inline text-ink/60">Parcel: </dt>
              <dd className="inline">
                {active.weightGrams} g · {active.lengthCm}×{active.breadthCm}×{active.heightCm} cm
              </dd>
            </div>
            {active.shippingCharge !== null && (
              <div>
                <dt className="inline text-ink/60">Courier charge: </dt>
                <dd className="inline">{formatMoney(active.shippingCharge)}</dd>
              </div>
            )}
            {active.pickupScheduledAt && (
              <div>
                <dt className="inline text-ink/60">Pickup: </dt>
                <dd className="inline">{formatDateTime(active.pickupScheduledAt)}</dd>
              </div>
            )}
            {active.etd && !active.deliveredAt && (
              <div>
                <dt className="inline text-ink/60">Expected delivery: </dt>
                <dd className="inline">{formatDate(active.etd)}</dd>
              </div>
            )}
            {active.deliveredAt && (
              <div>
                <dt className="inline text-ink/60">Delivered: </dt>
                <dd className="inline">{formatDateTime(active.deliveredAt)}</dd>
              </div>
            )}
            {active.ndrAttempts > 0 && (
              <div className="sm:col-span-2">
                <dt className="inline text-ink/60">Failed attempts: </dt>
                <dd className="inline">
                  {active.ndrAttempts}
                  {active.ndrReason ? ` (${active.ndrReason})` : ""}
                  {active.ndrAction ? ` · last asked: ${active.ndrAction}` : ""}
                </dd>
              </div>
            )}
            {active.codRemittedAt && (
              <div className="sm:col-span-2">
                <dt className="inline text-ink/60">COD paid out by courier: </dt>
                <dd className="inline">
                  {formatDate(active.codRemittedAt)}
                  {active.codRemittedAmount !== null ? ` (${formatMoney(active.codRemittedAmount)})` : ""}
                </dd>
              </div>
            )}
          </dl>

          {active.lastError && (
            <p role="alert" className="rounded-md border border-gold/50 bg-parchment/60 px-3 py-2 text-sm text-ink">
              {active.lastError}
            </p>
          )}
          {active.problem && <p className="text-sm text-ink/70">{PROBLEM_TEXT[active.problem].help}</p>}

          <div className="flex flex-wrap gap-2">
            {active.labelUrl && (
              <a href={active.labelUrl} target="_blank" rel="noopener noreferrer" className={buttonClasses("outline", "sm")}>
                <FileText className="h-3.5 w-3.5" aria-hidden /> Courier label
              </a>
            )}
            {active.awb && (
              <Button size="sm" variant="outline" loading={busy === "manifest"} onClick={() => void manifest(active)}>
                Manifest
              </Button>
            )}
            {active.trackUrl && (
              <a href={active.trackUrl} target="_blank" rel="noopener noreferrer" className={buttonClasses("ghost", "sm")}>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden /> Track
              </a>
            )}
            {(active.lastError || active.status === "NEW" || (SHIPMENT_CANCELLABLE.includes(active.status) && (!active.labelUrl || !active.pickupScheduledAt))) && (
              <Button size="sm" loading={busy === "book"} onClick={() => void book(true)}>
                Try again
              </Button>
            )}
            {active.awb && (
              <Button size="sm" variant="ghost" icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden />} loading={busy === "sync"} onClick={() => void run("sync", async () => (await api.post(`/admin/shipments/${active.id}/sync`)).message)}>
                Sync tracking
              </Button>
            )}
            {active.status === "UNDELIVERED" && (
              <>
                <Button size="sm" loading={busy === "ndr"} onClick={() => void ndr(active, "re-attempt")}>
                  Deliver again
                </Button>
                <Button size="sm" variant="outline" disabled={busy === "ndr"} onClick={() => void ndr(active, "return")}>
                  Return to store
                </Button>
              </>
            )}
            {SHIPMENT_CANCELLABLE.includes(active.status) && (
              <Button size="sm" variant="danger" loading={busy === "cancel"} onClick={() => void cancelParcel(active)}>
                Cancel parcel
              </Button>
            )}
          </div>
        </div>
      ) : ready ? (
        <BookingForm
          couriers={couriers}
          courierId={courierId}
          setCourierId={setCourierId}
          size={size}
          setSize={setSize}
          busy={busy}
          onLoadCouriers={() => void loadCouriers()}
          onBook={() => void book()}
        />
      ) : order.orderStatus === "PENDING" ? (
        <p className="text-sm text-ink/70">Move the order to “Processed and ready to ship” to book the parcel with Shiprocket.</p>
      ) : (
        <p className="text-sm text-ink/70">No Shiprocket parcel for this order.</p>
      )}

      {/* Returned or lost parcels stay listed until the admin has dealt with them. */}
      {[active, ...past].filter((s): s is AdminShipment => !!s && (s.problem === "RETURNED" || s.problem === "LOST")).map((s) => (
        <div key={`resolve-${s.id}`} className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" loading={busy === "resolve"} onClick={() => void resolve(s, false)}>
            Mark as handled
          </Button>
          {order.orderStatus !== "CANCELED" && (
            <Button size="sm" variant="danger" disabled={busy === "resolve"} onClick={() => void resolve(s, true)}>
              Cancel order and mark handled
            </Button>
          )}
        </div>
      ))}

      {active?.events && active.events.length > 0 && (
        <details className="rounded-md border border-sand p-3" open={!SHIPMENT_CANCELLABLE.includes(active.status)}>
          <summary className="cursor-pointer text-sm font-semibold text-ink">Tracking history</summary>
          <ParcelTimeline className="mt-3" events={active.events} max={30} />
        </details>
      )}

      {past.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-ink/70">Earlier parcels ({past.length})</summary>
          <ul className="mt-2 space-y-1">
            {past.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2">
                <Badge tone={shipmentTone(s.status)}>{s.statusLabel}</Badge>
                <span className="text-ink/70">
                  {s.courierName ?? "No courier"} {s.awb ? `· AWB ${s.awb}` : ""} · booked {formatDate(s.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function BookingForm({
  couriers,
  courierId,
  setCourierId,
  size,
  setSize,
  busy,
  onLoadCouriers,
  onBook,
}: {
  couriers: CourierOption[] | null;
  courierId: number | "";
  setCourierId: (id: number | "") => void;
  size: { weightGrams: string; lengthCm: string; breadthCm: string; heightCm: string };
  setSize: (s: { weightGrams: string; lengthCm: string; breadthCm: string; heightCm: string }) => void;
  busy: Busy;
  onLoadCouriers: () => void;
  onBook: () => void;
}) {
  const field = (key: keyof typeof size, label: string) => (
    <Input label={label} type="number" min={0} step={key === "weightGrams" ? 1 : 0.1} placeholder="Auto" value={size[key]} onChange={(e) => setSize({ ...size, [key]: e.target.value })} />
  );
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink/70">Leave the size empty to use the product weights and your default box. Pick a courier, or book straight away with Shiprocket’s recommended one.</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {field("weightGrams", "Weight (g)")}
        {field("lengthCm", "Length (cm)")}
        {field("breadthCm", "Breadth (cm)")}
        {field("heightCm", "Height (cm)")}
      </div>

      {couriers && couriers.length > 0 && (
        <fieldset className="rounded-md border border-sand">
          <legend className="sr-only">Courier</legend>
          <ul className="divide-y divide-sand">
            {couriers.map((c) => (
              <li key={c.courierId}>
                <label className="flex cursor-pointer flex-wrap items-center gap-3 px-3 py-2 text-sm">
                  <input type="radio" name="courier" className="accent-gold" checked={courierId === c.courierId} onChange={() => setCourierId(c.courierId)} />
                  <span className="font-medium">{c.name}</span>
                  {c.recommended && <Badge tone="success">Recommended</Badge>}
                  <span className="ml-auto text-ink/70">
                    {formatMoney(c.rate)}
                    {c.estimatedDays ? ` · ${c.estimatedDays} days` : ""}
                    {c.rating ? ` · ★ ${c.rating}` : ""}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" loading={busy === "couriers"} onClick={onLoadCouriers}>
          {couriers ? "Refresh couriers" : "Compare couriers"}
        </Button>
        <Button size="sm" icon={<Truck className="h-3.5 w-3.5" aria-hidden />} loading={busy === "book"} disabled={busy === "couriers"} onClick={onBook}>
          {couriers && courierId ? "Book with this courier" : "Book with recommended courier"}
        </Button>
      </div>
    </div>
  );
}
