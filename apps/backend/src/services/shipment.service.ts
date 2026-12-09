import crypto from "crypto";
import { prisma, Prisma, type Shipment, type ShipmentStatus, type ShippingSetting } from "@ecommerce/database";
import {
  SHIPMENT_CANCELLABLE,
  SHIPMENT_STATUS_LABELS,
  type BulkShipResult,
  type CodRemittanceResult,
  type CourierOption,
  type CreateShipmentInput,
  type NdrActionInput,
  type ShipmentEventRow,
  type ShipmentProblem,
  type UpdateShippingSettingInput,
} from "@ecommerce/shared-types";
import { env } from "../config/env";
import { parseCsv } from "../utils/csv";
import { AppError } from "../utils/errors";
import { audit, diffFields, type AuditActor, type AuditEntry } from "./audit.service";
import { storeTimeZone } from "./dashboard.service";
import { applyOrderStatus, orderStatusAuditEntry } from "./order-status";
import * as sr from "./shiprocket.client";
import { canMoveShipment, mapProviderStatus, orderStepsFor, TERMINAL } from "./shipping-status";

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
const SETTINGS_ID = "main";
const DEFAULT_SETTINGS: Omit<ShippingSetting, "updatedAt"> = {
  id: SETTINGS_ID,
  provider: "MANUAL",
  pickupLocation: null,
  pickupPincode: null,
  defaultWeightGrams: 250,
  packagingWeightGrams: 100,
  defaultLengthCm: new Prisma.Decimal(15),
  defaultBreadthCm: new Prisma.Decimal(12),
  defaultHeightCm: new Prisma.Decimal(6),
  autoShipOnReady: false,
  checkServiceability: false,
};

export async function getShippingSettings(): Promise<Omit<ShippingSetting, "updatedAt"> & { updatedAt?: Date }> {
  return (await prisma.shippingSetting.findUnique({ where: { id: SETTINGS_ID } })) ?? DEFAULT_SETTINGS;
}

/** Shiprocket is used only when chosen in the settings and its API user is in the environment. */
export const shiprocketActive = (s: { provider: string }) => s.provider === "SHIPROCKET" && env.shiprocketConfigured;

export async function shippingSettingsView() {
  const s = await getShippingSettings();
  return {
    ...s,
    shiprocketConfigured: env.shiprocketConfigured,
    webhookConfigured: Boolean(env.SHIPROCKET_WEBHOOK_TOKEN),
    cronConfigured: Boolean(env.CRON_SECRET),
  };
}

export async function updateShippingSettings(actor: AuditActor, input: UpdateShippingSettingInput) {
  if (input.provider === "SHIPROCKET" && !env.shiprocketConfigured) {
    throw AppError.badRequest("Shiprocket is not set up on the server yet: add SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD to the environment and restart.", {
      provider: ["Add the Shiprocket API user to the server environment first"],
    });
  }
  const existing = await prisma.shippingSetting.findUnique({ where: { id: SETTINGS_ID } });
  const saved = await prisma.shippingSetting.upsert({ where: { id: SETTINGS_ID }, create: { id: SETTINGS_ID, ...input }, update: input });
  const changes = diffFields(existing ?? DEFAULT_SETTINGS, input);
  if (changes) await audit(actor, { action: "settings.shipping", entityType: "settings", entityId: "shipping", summary: "Shipping settings updated", changes });
  return saved;
}

// ---------------------------------------------------------------------------
// Orders as Shiprocket needs them
// ---------------------------------------------------------------------------
const orderForShipping = {
  orderProducts: { include: { product: { select: { sku: true, weightGrams: true, lengthCm: true, breadthCm: true, heightCm: true } } } },
  shipments: { orderBy: { createdAt: "asc" } },
} satisfies Prisma.OrderInclude;
type OrderForShipping = Prisma.OrderGetPayload<{ include: typeof orderForShipping }>;

interface Address {
  name?: string;
  email?: string;
  phone?: string;
  country?: string;
  state?: string;
  city?: string;
  zipCode?: string;
  address?: string;
}

const dec = (v: Prisma.Decimal | number | null | undefined) => (v === null || v === undefined ? null : Number(v));

interface Parcel {
  weightGrams: number;
  lengthCm: number;
  breadthCm: number;
  heightCm: number;
}

/** Weight of all pieces plus the box; one piece with its own size ships in that size, otherwise the default box. */
export function parcelFor(order: Pick<OrderForShipping, "orderProducts">, s: Pick<ShippingSetting, "defaultWeightGrams" | "packagingWeightGrams" | "defaultLengthCm" | "defaultBreadthCm" | "defaultHeightCm">, override: Partial<Parcel> = {}): Parcel {
  const pieces = order.orderProducts.reduce((g, l) => g + l.qty * (l.product.weightGrams ?? s.defaultWeightGrams), 0);
  const only = order.orderProducts.length === 1 && order.orderProducts[0].qty === 1 ? order.orderProducts[0].product : null;
  const own = only && only.lengthCm && only.breadthCm && only.heightCm ? only : null;
  return {
    weightGrams: override.weightGrams ?? pieces + s.packagingWeightGrams,
    lengthCm: override.lengthCm ?? dec(own?.lengthCm) ?? Number(s.defaultLengthCm),
    breadthCm: override.breadthCm ?? dec(own?.breadthCm) ?? Number(s.defaultBreadthCm),
    heightCm: override.heightCm ?? dec(own?.heightCm) ?? Number(s.defaultHeightCm),
  };
}

const IST_MS = 330 * 60 * 1000;
const istText = (d: Date) => new Date(d.getTime() + IST_MS).toISOString().slice(0, 16).replace("T", " ");
const phone10 = (p?: string) => (p ?? "").replace(/\D/g, "").slice(-10);
const money2 = (n: number) => Math.round(n * 100) / 100;

/** Our order -> Shiprocket's "adhoc" order. Money adds up to exactly what the buyer pays (COD collects this). */
export function shiprocketOrder(order: OrderForShipping, shipment: Pick<Shipment, "attempt" | "weightGrams" | "lengthCm" | "breadthCm" | "heightCm">, pickupLocation: string, hsn: string | null): sr.SrCreateOrder {
  const a = order.orderAddress as Address;
  const [first, ...rest] = (a.name ?? "Customer").trim().split(/\s+/);
  const skus = new Map<string, number>();
  const items = order.orderProducts.map((l) => {
    let sku = (l.product.sku ?? `P-${l.productId.slice(0, 8)}`).slice(0, 40);
    const seen = skus.get(sku) ?? 0;
    skus.set(sku, seen + 1);
    if (seen) sku = `${sku}-${seen + 1}`; // the same product in two options
    const variants = l.variants && typeof l.variants === "object" ? Object.values(l.variants as Record<string, { name?: string } | string>) : [];
    const options = variants.map((v) => (typeof v === "string" ? v : v?.name)).filter(Boolean).join(", ");
    return {
      name: (options ? `${l.productName} (${options})` : l.productName).slice(0, 200),
      sku,
      units: l.qty,
      selling_price: money2(Number(l.unitPrice) + Number(l.variantTotal)),
      ...(hsn ? { hsn } : {}),
    };
  });
  const coupon = order.coupon as { calculatedDiscount?: number } | null;
  return {
    order_id: shipment.attempt > 1 ? `${order.invoiceId}-${shipment.attempt}` : String(order.invoiceId),
    order_date: istText(order.createdAt),
    pickup_location: pickupLocation,
    billing_customer_name: first || "Customer",
    billing_last_name: rest.join(" "),
    billing_address: (a.address ?? "").slice(0, 190),
    billing_city: a.city ?? "",
    billing_pincode: (a.zipCode ?? "").trim(),
    billing_state: a.state ?? "",
    billing_country: a.country || "India",
    billing_email: a.email ?? "",
    billing_phone: phone10(a.phone),
    shipping_is_billing: true,
    order_items: items,
    payment_method: order.paymentMethod === "COD" ? "COD" : "Prepaid",
    sub_total: money2(Number(order.subTotal)),
    shipping_charges: money2(Number((order.shippingMethod as { cost?: number } | null)?.cost ?? 0)),
    giftwrap_charges: money2(Number(order.giftWrapFee)),
    transaction_charges: money2(Number(order.codFee)),
    total_discount: money2(Number(coupon?.calculatedDiscount ?? 0) + Number(order.prepaidDiscount)),
    length: Number(shipment.lengthCm),
    breadth: Number(shipment.breadthCm),
    height: Number(shipment.heightCm),
    weight: Math.max(0.01, shipment.weightGrams / 1000),
  };
}

// ---------------------------------------------------------------------------
// Booking
// ---------------------------------------------------------------------------
async function requireShiprocket() {
  const s = await getShippingSettings();
  if (s.provider !== "SHIPROCKET") throw AppError.conflict("Shiprocket is switched off in the shipping settings");
  if (!env.shiprocketConfigured) throw new AppError(503, "Shiprocket is not set up on the server (SHIPROCKET_EMAIL / SHIPROCKET_PASSWORD are missing)");
  if (!s.pickupLocation || !s.pickupPincode) throw AppError.conflict("Add the pickup location and its pincode in the shipping settings first");
  return s as typeof s & { pickupLocation: string; pickupPincode: string };
}

/** Shiprocket's message, kept on the shipment for the admin, as a 502 the admin can read. */
function courierFailure(err: unknown, step: string): AppError {
  if (err instanceof AppError) return err;
  const msg = err instanceof sr.ShiprocketError ? err.message : "Unexpected error";
  if (!(err instanceof sr.ShiprocketError)) console.error(`Shiprocket ${step} failed`, err);
  return new AppError(err instanceof sr.ShiprocketError && err.status === 503 ? 503 : 502, `Shiprocket could not ${step}: ${msg}`);
}

const dedupe = (...parts: (string | number | null | undefined)[]) => crypto.createHash("sha1").update(parts.map((p) => p ?? "").join("|")).digest("hex");

async function stepEvent(shipmentId: string, status: ShipmentStatus, label: string, activity?: string) {
  await prisma.shipmentEvent.createMany({
    data: [{ shipmentId, status, providerStatus: label, activity: activity ?? null, occurredAt: new Date(), source: "admin", dedupeKey: dedupe(shipmentId, "step", status) }],
    skipDuplicates: true,
  });
}

function assertShippable(order: OrderForShipping) {
  if (order.orderStatus !== "PROCESSED_AND_READY_TO_SHIP") {
    throw AppError.conflict(`Order #${order.invoiceId} must be "Processed and ready to ship" before the parcel is booked`);
  }
  if (order.paymentMethod !== "COD" && order.paymentStatus !== "PAID") throw AppError.conflict(`The online payment for order #${order.invoiceId} has not been received`);
  const zip = String((order.orderAddress as Address).zipCode ?? "").trim();
  if (!/^[1-9][0-9]{5}$/.test(zip)) throw AppError.conflict(`Order #${order.invoiceId} has no valid 6-digit delivery pincode`);
  if (phone10((order.orderAddress as Address).phone).length !== 10) throw AppError.conflict(`Order #${order.invoiceId} has no valid 10-digit phone number`);
}

async function loadOrder(orderId: string) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: orderForShipping });
  if (!order) throw AppError.notFound("Order not found");
  return order;
}

/** Couriers for this order's route, recommended first, then cheapest. */
export async function listCouriers(orderId: string, weightGrams?: number): Promise<CourierOption[]> {
  const s = await requireShiprocket();
  const order = await loadOrder(orderId);
  const parcel = parcelFor(order, s, weightGrams ? { weightGrams } : {});
  const active = order.shipments.find((x) => x.active);
  // Same rule as booking: only orders that can still be shipped.
  if (!active) assertShippable(order);
  try {
    const { couriers, recommendedId } = await sr.serviceability({
      pickupPincode: s.pickupPincode,
      deliveryPincode: String((order.orderAddress as Address).zipCode ?? "").trim(),
      weightKg: (active?.weightGrams ?? parcel.weightGrams) / 1000,
      cod: order.paymentMethod === "COD",
      declaredValue: Number(order.amount),
    });
    return couriers
      .map((c) => ({ ...c, recommended: c.courierId === recommendedId }))
      .sort((a, b) => Number(b.recommended) - Number(a.recommended) || a.rate - b.rate);
  } catch (err) {
    throw courierFailure(err, "list couriers");
  }
}

export interface BookingResult {
  shipment: Shipment;
  /** Steps after the AWB that failed (pickup, label); the parcel is booked and the step can be retried. */
  warnings: string[];
}

/**
 * Books the parcel: Shiprocket order -> AWB (courier) -> pickup -> label. Each step is saved as soon as
 * it succeeds, so calling this again resumes where it stopped instead of booking twice.
 */
export async function createShipment(orderId: string, input: CreateShipmentInput, actor: AuditActor): Promise<BookingResult> {
  const s = await requireShiprocket();
  const order = await loadOrder(orderId);
  let shipment = order.shipments.find((x) => x.active) ?? null;

  if (!shipment) {
    assertShippable(order);
    const parcel = parcelFor(order, s, input);
    try {
      shipment = await prisma.shipment.create({
        data: { orderId, attempt: order.shipments.length + 1, ...parcel },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw AppError.conflict("This order is already being shipped. Reload the page.");
      throw err;
    }
  } else if (shipment.status !== "NEW" && shipment.status !== "AWB_ASSIGNED" && shipment.status !== "PICKUP_SCHEDULED") {
    throw AppError.conflict(`The parcel of order #${order.invoiceId} is already ${SHIPMENT_STATUS_LABELS[shipment.status].toLowerCase()}`);
  } else if (!shipment.awb && (input.weightGrams || input.lengthCm || input.breadthCm || input.heightCm)) {
    // Not booked with a courier yet: the size can still change.
    shipment = await prisma.shipment.update({ where: { id: shipment.id }, data: parcelFor(order, s, { ...shipmentParcel(shipment), ...stripUndefined(input) }) });
  }

  const fail = async (err: unknown, step: string) => {
    const e = courierFailure(err, step);
    await prisma.shipment.update({ where: { id: shipment!.id }, data: { lastError: e.message } });
    return e;
  };
  const entries: AuditEntry[] = [];
  const warnings: string[] = [];
  const hsn = (await prisma.generalSetting.findFirst({ select: { hsnCode: true } }))?.hsnCode ?? null;

  // 1. Order at Shiprocket
  if (!shipment.providerOrderId) {
    try {
      const created = await sr.createOrder(shiprocketOrder(order, shipment, s.pickupLocation, hsn));
      shipment = await prisma.shipment.update({
        where: { id: shipment.id },
        data: {
          providerOrderId: created.orderId,
          providerShipmentId: created.shipmentId,
          lastError: null,
          ...(created.awb ? { awb: created.awb, courierId: created.courierId, courierName: created.courierName, status: "AWB_ASSIGNED" as const } : {}),
        },
      });
      await stepEvent(shipment.id, "NEW", "Order created at Shiprocket");
    } catch (err) {
      throw await fail(err, "create the order");
    }
  }

  // 2. Courier and AWB
  if (!shipment.awb) {
    try {
      const awb = await sr.assignAwb(shipment.providerShipmentId!, input.courierId ?? null);
      shipment = await prisma.shipment.update({
        where: { id: shipment.id },
        data: { awb: awb.awb, courierId: awb.courierId, courierName: awb.courierName, status: "AWB_ASSIGNED", lastError: null },
      });
    } catch (err) {
      throw await fail(err, "assign a courier");
    }
  }
  if (order.trackingNumber !== shipment.awb || order.courierName !== shipment.courierName) {
    await prisma.order.update({ where: { id: orderId }, data: { trackingNumber: shipment.awb, courierName: shipment.courierName } });
    await stepEvent(shipment.id, "AWB_ASSIGNED", "Courier assigned", `${shipment.courierName ?? "Courier"}, AWB ${shipment.awb}`);
    entries.push({
      action: "order.shipment",
      entityType: "order",
      entityId: orderId,
      summary: `Order #${order.invoiceId}: booked with ${shipment.courierName ?? "courier"} via Shiprocket (AWB ${shipment.awb})`,
      changes: { courierName: { from: order.courierName, to: shipment.courierName }, trackingNumber: { from: order.trackingNumber, to: shipment.awb } },
    });
    if (shipment.shippingCharge === null) shipment = await recordCharge(shipment, s.pickupPincode, order);
  }

  // 3. Pickup and 4. label: failures leave the parcel booked; the admin retries.
  const problems: string[] = [];
  if (!shipment.pickupScheduledAt && shipment.status === "AWB_ASSIGNED") {
    try {
      const pickup = await sr.generatePickup(shipment.providerShipmentId!);
      shipment = await prisma.shipment.update({
        where: { id: shipment.id },
        data: { status: "PICKUP_SCHEDULED", pickupScheduledAt: pickup.scheduledAt ?? new Date(), pickupToken: pickup.token },
      });
      await stepEvent(shipment.id, "PICKUP_SCHEDULED", "Pickup scheduled");
    } catch (err) {
      const e = courierFailure(err, "schedule the pickup");
      problems.push(e.message);
    }
  }
  if (!shipment.labelUrl) {
    try {
      shipment = await prisma.shipment.update({ where: { id: shipment.id }, data: { labelUrl: await sr.generateLabel(shipment.providerShipmentId!) } });
    } catch (err) {
      problems.push(courierFailure(err, "make the label").message);
    }
  }
  shipment = await prisma.shipment.update({ where: { id: shipment.id }, data: { lastError: problems.length ? problems.join(" ") : null } });
  warnings.push(...problems);
  await audit(actor, entries);
  return { shipment, warnings };
}

const shipmentParcel = (x: Shipment): Parcel => ({ weightGrams: x.weightGrams, lengthCm: Number(x.lengthCm), breadthCm: Number(x.breadthCm), heightCm: Number(x.heightCm) });
const stripUndefined = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null)) as Partial<T>;

/** Best effort: the courier's rate for this parcel, for the shipping cost report. */
async function recordCharge(shipment: Shipment, pickupPincode: string, order: OrderForShipping): Promise<Shipment> {
  if (!shipment.courierId) return shipment;
  try {
    const { couriers } = await sr.serviceability({
      pickupPincode,
      deliveryPincode: String((order.orderAddress as Address).zipCode ?? "").trim(),
      weightKg: shipment.weightGrams / 1000,
      cod: order.paymentMethod === "COD",
      declaredValue: Number(order.amount),
    });
    const c = couriers.find((x) => x.courierId === shipment.courierId);
    if (!c) return shipment;
    return prisma.shipment.update({ where: { id: shipment.id }, data: { shippingCharge: money2(c.rate) } });
  } catch {
    return shipment;
  }
}

/** Ships several orders with the recommended courier, one after another. */
export async function bulkCreateShipments(ids: string[], actor: AuditActor): Promise<BulkShipResult> {
  await requireShiprocket();
  const known = await prisma.order.findMany({ where: { id: { in: ids } }, select: { id: true, invoiceId: true } });
  const invoiceOf = new Map(known.map((o) => [o.id, o.invoiceId]));
  // Parcels already fully booked are reported, not counted as booked again.
  const done = await prisma.shipment.findMany({
    where: { orderId: { in: ids }, active: true, awb: { not: null }, labelUrl: { not: null }, pickupScheduledAt: { not: null }, lastError: null },
    select: { orderId: true, awb: true },
  });
  const bookedAwb = new Map(done.map((s) => [s.orderId, s.awb]));
  const result: BulkShipResult = { shipped: 0, warnings: [], failed: [] };
  for (const id of ids) {
    if (bookedAwb.has(id)) {
      result.failed.push({ id, invoiceId: invoiceOf.get(id) ?? null, reason: `Already booked (AWB ${bookedAwb.get(id)})` });
      continue;
    }
    try {
      const r = await createShipment(id, {}, actor);
      result.shipped++;
      for (const message of r.warnings) result.warnings.push({ id, invoiceId: invoiceOf.get(id) ?? null, message });
    } catch (err) {
      const reason = err instanceof AppError ? err.message : "Could not ship this order. Try again.";
      if (!(err instanceof AppError)) console.error("Bulk shipment failed", id, err);
      result.failed.push({ id, invoiceId: invoiceOf.get(id) ?? null, reason });
    }
  }
  return result;
}

/** After an admin marks an order ready to ship: book it if the store asked for that. Never throws. */
export async function autoShipIfEnabled(orderId: string, actor: AuditActor): Promise<string | null> {
  const s = await getShippingSettings();
  if (!shiprocketActive(s) || !s.autoShipOnReady) return null;
  try {
    const r = await createShipment(orderId, {}, actor);
    return r.warnings.length ? `Parcel booked, but: ${r.warnings.join(" ")}` : `Parcel booked with ${r.shipment.courierName ?? "the courier"} (AWB ${r.shipment.awb})`;
  } catch (err) {
    return `The parcel could not be booked automatically: ${err instanceof AppError ? err.message : "unexpected error"}`;
  }
}

export async function shipmentManifest(shipmentId: string) {
  const shipment = await prisma.shipment.findUnique({ where: { id: shipmentId } });
  if (!shipment) throw AppError.notFound("Shipment not found");
  if (shipment.manifestUrl) return shipment;
  if (!shipment.providerShipmentId || !shipment.awb) throw AppError.conflict("The parcel has no courier yet");
  await requireShiprocket();
  try {
    return await prisma.shipment.update({ where: { id: shipmentId }, data: { manifestUrl: await sr.generateManifest(shipment.providerShipmentId) } });
  } catch (err) {
    throw courierFailure(err, "make the manifest");
  }
}

// ---------------------------------------------------------------------------
// Cancelling
// ---------------------------------------------------------------------------
async function cancelAtCourier(shipment: Shipment) {
  if (shipment.providerOrderId) {
    try {
      await sr.cancelOrders([shipment.providerOrderId]);
    } catch (err) {
      throw courierFailure(err, "cancel the parcel");
    }
  }
  await prisma.$transaction(async (tx) => {
    await tx.shipment.update({ where: { id: shipment.id }, data: { status: "CANCELED", active: false, lastError: null } });
    // The order no longer has a courier: clear what the label would print.
    if (shipment.awb) await tx.order.updateMany({ where: { id: shipment.orderId, trackingNumber: shipment.awb }, data: { trackingNumber: null, courierName: null } });
  });
  await stepEvent(shipment.id, "CANCELED", "Cancelled");
}

/** Admin cancels only the parcel (e.g. wrong size); the order stays ready to ship and can be booked again. */
export async function cancelShipment(shipmentId: string, actor: AuditActor) {
  const shipment = await prisma.shipment.findUnique({ where: { id: shipmentId }, include: { order: { select: { invoiceId: true } } } });
  if (!shipment || !shipment.active) throw AppError.notFound("No active parcel found");
  if (!SHIPMENT_CANCELLABLE.includes(shipment.status)) {
    throw AppError.conflict("The parcel is already with the courier and cannot be cancelled. Ask for a return (RTO) instead.");
  }
  await cancelAtCourier(shipment);
  await audit(actor, { action: "order.shipment_cancel", entityType: "order", entityId: shipment.orderId, summary: `Order #${shipment.order.invoiceId}: parcel cancelled at Shiprocket` });
}

/**
 * Called before an order is cancelled. A parcel not picked up yet is cancelled at the courier;
 * a parcel already with the courier blocks the cancel.
 */
export async function releaseShipmentForCancel(orderId: string) {
  const shipment = await prisma.shipment.findFirst({ where: { orderId, active: true } });
  if (!shipment || TERMINAL.includes(shipment.status)) return;
  if (!SHIPMENT_CANCELLABLE.includes(shipment.status)) {
    throw AppError.conflict("The parcel is already with the courier, so the order cannot be cancelled now. It will be cancelled automatically when the parcel comes back.");
  }
  await cancelAtCourier(shipment);
}

// ---------------------------------------------------------------------------
// Tracking updates (webhook and scheduled sync)
// ---------------------------------------------------------------------------
export interface TrackingUpdate {
  currentLabel: string | null;
  currentStatusId: number | null;
  currentAt?: Date | null;
  etd?: Date | null;
  trackUrl?: string | null;
  scans: sr.SrScan[];
}

/** Records the scans and moves the parcel (and the order) forward. Returns whether the status changed. */
export async function applyTracking(shipmentId: string, t: TrackingUpdate, source: "webhook" | "sync"): Promise<boolean> {
  const shipment = await prisma.shipment.findUnique({ where: { id: shipmentId }, include: { order: { select: { invoiceId: true } } } });
  if (!shipment) return false;

  const latestScan = [...t.scans].sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())[0];
  const events = [...t.scans];
  // The current status gets its own row only when no scan already says it (else the timeline shows it twice).
  const label = t.currentLabel?.trim().toUpperCase();
  if (t.currentLabel && !t.scans.some((s) => s.label.trim().toUpperCase() === label)) {
    const occurredAt = t.currentAt ?? latestScan?.occurredAt ?? new Date();
    // A status-only update repeating a scan already saved for that moment adds nothing.
    const known = await prisma.shipmentEvent.findFirst({
      where: { shipmentId, occurredAt, providerStatus: { equals: t.currentLabel.trim(), mode: "insensitive" } },
      select: { id: true },
    });
    if (!known) events.push({ occurredAt, label: t.currentLabel, statusId: t.currentStatusId, activity: null, location: null });
  }
  if (events.length) {
    await prisma.shipmentEvent.createMany({
      data: events.map((e) => ({
        shipmentId,
        status: mapProviderStatus(e.label, e.statusId),
        providerStatus: e.label,
        activity: e.activity,
        location: e.location,
        occurredAt: e.occurredAt,
        source,
        dedupeKey: dedupe(shipmentId, e.occurredAt.toISOString(), e.label.toUpperCase(), e.activity),
      })),
      skipDuplicates: true,
    });
  }

  const target = mapProviderStatus(t.currentLabel, t.currentStatusId) ?? (latestScan ? mapProviderStatus(latestScan.label, latestScan.statusId) : null);
  const lastEventAt = events.reduce<Date | null>((m, e) => (!m || e.occurredAt > m ? e.occurredAt : m), shipment.lastEventAt);
  const base: Prisma.ShipmentUpdateManyMutationInput = {
    ...(source === "sync" && { lastSyncedAt: new Date() }),
    ...(lastEventAt && { lastEventAt }),
    ...(t.etd && { etd: t.etd }),
    ...(t.trackUrl && { trackUrl: t.trackUrl }),
    ...(t.currentLabel && { providerStatus: t.currentLabel }),
  };

  let moved = false;
  if (target && canMoveShipment(shipment.status, target)) {
    const data: Prisma.ShipmentUpdateManyMutationInput = { ...base, status: target };
    if (target === "DELIVERED") data.deliveredAt = t.currentAt ?? latestScan?.occurredAt ?? new Date();
    if (target === "RTO_DELIVERED") data.returnedAt = t.currentAt ?? latestScan?.occurredAt ?? new Date();
    if (target === "UNDELIVERED") {
      data.ndrAttempts = { increment: 1 };
      data.ndrReason = (latestScan?.activity ?? t.currentLabel ?? "").slice(0, 200) || null;
    }
    if (target === "CANCELED") data.active = false;
    // Guarded: two updates arriving together cannot both move the parcel.
    moved = (await prisma.shipment.updateMany({ where: { id: shipmentId, status: shipment.status }, data })).count === 1;
  }
  if (!moved && Object.keys(base).length) await prisma.shipment.update({ where: { id: shipmentId }, data: base });

  if (moved && target === "CANCELED" && shipment.awb) {
    await prisma.order.updateMany({ where: { id: shipment.orderId, trackingNumber: shipment.awb }, data: { trackingNumber: null, courierName: null } });
  }
  if (moved) await followOrder(shipment.orderId, target!, shipment.order.invoiceId);
  return moved;
}

/** Moves the order along with its parcel; problems are logged, never thrown at the courier. */
async function followOrder(orderId: string, parcel: ShipmentStatus, invoiceId: number) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { orderStatus: true } });
  if (!order) return;
  const entries: AuditEntry[] = [];
  for (const step of orderStepsFor(order.orderStatus, parcel)) {
    try {
      const r = await applyOrderStatus(orderId, { orderStatus: step }, { returnedToSeller: step === "CANCELED" });
      if (r.changed) entries.push(orderStatusAuditEntry(r, parcel === "RTO_DELIVERED" ? " (parcel returned to the store)" : " (courier update)"));
    } catch (err) {
      console.warn(`Order #${invoiceId} could not follow its parcel (${parcel} -> ${step}):`, (err as Error).message);
      break;
    }
  }
  await audit(null, entries);
}

/** Shiprocket's webhook body -> tracking update. Unknown AWBs are ignored. */
export async function handleWebhook(body: Record<string, any>): Promise<{ handled: boolean }> {
  const awb = typeof body?.awb === "string" || typeof body?.awb === "number" ? String(body.awb).trim() : "";
  if (!awb) return { handled: false };
  const shipment = await prisma.shipment.findUnique({ where: { awb }, select: { id: true } });
  if (!shipment) return { handled: false };
  const scans = (Array.isArray(body.scans) ? body.scans : []).map((x: Record<string, any>) => sr.scanFrom(x)).filter((x: sr.SrScan | null): x is sr.SrScan => x !== null);
  const label = typeof body.current_status === "string" && body.current_status.trim() ? body.current_status : typeof body.shipment_status === "string" ? body.shipment_status : null;
  const id = Number(body.current_status_id ?? body.shipment_status_id);
  await applyTracking(
    shipment.id,
    {
      currentLabel: label,
      currentStatusId: Number.isFinite(id) ? id : null,
      currentAt: sr.parseShiprocketTime(body.current_timestamp),
      etd: sr.parseShiprocketTime(body.etd),
      scans,
    },
    "webhook"
  );
  return { handled: true };
}

export async function syncShipment(shipmentId: string): Promise<boolean> {
  const shipment = await prisma.shipment.findUnique({ where: { id: shipmentId } });
  if (!shipment) throw AppError.notFound("Shipment not found");
  if (!shipment.awb) throw AppError.conflict("The parcel has no AWB yet");
  if (!env.shiprocketConfigured) throw new AppError(503, "Shiprocket is not set up on the server");
  let t: sr.SrTracking;
  try {
    t = await sr.trackAwb(shipment.awb);
  } catch (err) {
    await prisma.shipment.update({ where: { id: shipmentId }, data: { lastSyncedAt: new Date() } });
    throw courierFailure(err, "send tracking");
  }
  return applyTracking(shipmentId, t, "sync");
}

const SYNC_EVERY_MS = 2 * 60 * 60 * 1000;
/** Backup for missed webhooks: asks Shiprocket about parcels on the way that were not checked lately. */
export async function syncDueShipments(limit = 40) {
  const due = await prisma.shipment.findMany({
    where: {
      active: true,
      awb: { not: null },
      status: { notIn: [...TERMINAL] },
      OR: [{ lastSyncedAt: null }, { lastSyncedAt: { lt: new Date(Date.now() - SYNC_EVERY_MS) } }],
    },
    orderBy: [{ lastSyncedAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }],
    take: limit,
    select: { id: true },
  });
  const out = { checked: 0, moved: 0, failed: 0 };
  for (const { id } of due) {
    out.checked++;
    try {
      if (await syncShipment(id)) out.moved++;
    } catch (err) {
      out.failed++;
      console.warn("Shipment sync failed", id, (err as Error).message);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Problems: failed deliveries, returns, losses
// ---------------------------------------------------------------------------
export async function requestNdrAction(shipmentId: string, input: NdrActionInput, actor: AuditActor) {
  const shipment = await prisma.shipment.findUnique({ where: { id: shipmentId }, include: { order: { select: { invoiceId: true } } } });
  if (!shipment) throw AppError.notFound("Shipment not found");
  if (shipment.status !== "UNDELIVERED" || !shipment.awb) throw AppError.conflict("Only a parcel whose delivery attempt failed can be re-attempted or returned");
  await requireShiprocket();
  const comment = input.comment ?? (input.action === "re-attempt" ? "Please deliver again" : "Please return to the store");
  try {
    await sr.ndrAction(shipment.awb, input.action, comment);
  } catch (err) {
    throw courierFailure(err, input.action === "re-attempt" ? "ask for another delivery attempt" : "ask for the return");
  }
  const updated = await prisma.shipment.update({ where: { id: shipmentId }, data: { ndrAction: input.action, ndrActionAt: new Date() } });
  await audit(actor, {
    action: "order.shipment_ndr",
    entityType: "order",
    entityId: shipment.orderId,
    summary: `Order #${shipment.order.invoiceId}: ${input.action === "re-attempt" ? "asked the courier to deliver again" : "asked the courier to return the parcel"}`,
  });
  return updated;
}

/** Admin has dealt with a returned or lost parcel; optionally the order is cancelled (stock goes back). */
export async function resolveShipment(shipmentId: string, cancelOrder: boolean, actor: AuditActor) {
  const shipment = await prisma.shipment.findUnique({ where: { id: shipmentId }, include: { order: { select: { invoiceId: true, orderStatus: true } } } });
  if (!shipment) throw AppError.notFound("Shipment not found");
  if (shipment.status !== "RTO_DELIVERED" && shipment.status !== "LOST") throw AppError.conflict("Only parcels that came back or were lost can be marked as handled");
  if (shipment.resolvedAt) throw AppError.conflict("This parcel was already marked as handled");
  const entries: AuditEntry[] = [];
  if (cancelOrder && shipment.order.orderStatus !== "CANCELED") {
    const r = await applyOrderStatus(shipment.orderId, { orderStatus: "CANCELED" }, { returnedToSeller: true });
    if (r.changed) entries.push(orderStatusAuditEntry(r, shipment.status === "LOST" ? " (parcel lost)" : " (parcel returned)"));
  }
  const updated = await prisma.shipment.update({ where: { id: shipmentId }, data: { resolvedAt: new Date(), active: false } });
  entries.push({ action: "order.shipment_resolve", entityType: "order", entityId: shipment.orderId, summary: `Order #${shipment.order.invoiceId}: parcel problem marked as handled` });
  await audit(actor, entries);
  return updated;
}

const STALL_MS = 7 * 24 * 60 * 60 * 1000;
const PICKUP_LATE_MS = 3 * 24 * 60 * 60 * 1000;

function problemWhere(now = Date.now()): Prisma.ShipmentWhereInput {
  const stalledBefore = new Date(now - STALL_MS);
  return {
    OR: [
      { active: true, status: "UNDELIVERED" },
      { active: true, status: "RTO_INITIATED" },
      { status: { in: ["RTO_DELIVERED", "LOST"] }, resolvedAt: null },
      { active: true, status: { in: ["NEW", "AWB_ASSIGNED", "PICKUP_SCHEDULED"] }, lastError: { not: null } },
      { active: true, status: { in: ["AWB_ASSIGNED", "PICKUP_SCHEDULED"] }, createdAt: { lt: new Date(now - PICKUP_LATE_MS) } },
      {
        active: true,
        status: { in: ["IN_TRANSIT", "OUT_FOR_DELIVERY"] },
        OR: [{ lastEventAt: { lt: stalledBefore } }, { lastEventAt: null, updatedAt: { lt: stalledBefore } }],
      },
    ],
  };
}

export function problemOf(x: Pick<Shipment, "status" | "lastError" | "resolvedAt" | "createdAt" | "lastEventAt" | "updatedAt" | "active">, now = Date.now()): ShipmentProblem | null {
  if (x.status === "UNDELIVERED" && x.active) return "UNDELIVERED";
  if (x.status === "RTO_INITIATED" && x.active) return "RETURNING";
  if (x.status === "RTO_DELIVERED" && !x.resolvedAt) return "RETURNED";
  if (x.status === "LOST" && !x.resolvedAt) return "LOST";
  if (!x.active) return null;
  if (SHIPMENT_CANCELLABLE.includes(x.status) && x.lastError) return "BOOKING_FAILED";
  if ((x.status === "AWB_ASSIGNED" || x.status === "PICKUP_SCHEDULED") && x.createdAt.getTime() < now - PICKUP_LATE_MS) return "PICKUP_DELAYED";
  if ((x.status === "IN_TRANSIT" || x.status === "OUT_FOR_DELIVERY") && (x.lastEventAt ?? x.updatedAt).getTime() < now - STALL_MS) return "STALLED";
  return null;
}

export async function shippingProblemCount() {
  return prisma.shipment.count({ where: problemWhere() });
}

export const SHIPMENTS_PAGE_SIZE = 25;
export async function listShipments(view: "problems" | "active" | "all", q: string | undefined, page: number) {
  const invoiceId = /^#?\d{1,9}$/.test(q ?? "") ? Number(q!.replace("#", "")) : undefined;
  const where: Prisma.ShipmentWhereInput = {
    AND: [
      view === "problems" ? problemWhere() : view === "active" ? { active: true, status: { notIn: [...TERMINAL] } } : {},
      q ? { OR: [{ awb: { contains: q, mode: "insensitive" } }, ...(invoiceId !== undefined ? [{ order: { invoiceId } }] : [])] } : {},
    ],
  };
  const total = await prisma.shipment.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / SHIPMENTS_PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const rows = await prisma.shipment.findMany({
    where,
    include: { order: { select: { id: true, invoiceId: true, paymentMethod: true, paymentStatus: true, orderStatus: true, amount: true, orderAddress: true } } },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    skip: (current - 1) * SHIPMENTS_PAGE_SIZE,
    take: SHIPMENTS_PAGE_SIZE,
  });
  const now = Date.now();
  const data = rows.map(({ order, ...x }) => ({
    ...adminShipment(x),
    problem: problemOf(x, now),
    order: {
      id: order.id,
      invoiceId: order.invoiceId,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      orderStatus: order.orderStatus,
      amount: Number(order.amount),
      customer: (order.orderAddress as Address).name ?? "",
      phone: (order.orderAddress as Address).phone ?? "",
      pincode: (order.orderAddress as Address).zipCode ?? "",
    },
  }));
  return { data, pagination: { page: current, limit: SHIPMENTS_PAGE_SIZE, total, totalPages } };
}

// ---------------------------------------------------------------------------
// COD remittance and shipping cost
// ---------------------------------------------------------------------------
const header = (cells: string[], names: RegExp) => cells.findIndex((c) => names.test(c.trim().toLowerCase()));

/** Marks COD parcels as paid out by the courier, from Shiprocket's remittance report (CSV). */
export async function importCodRemittance(csv: string, actor: AuditActor): Promise<CodRemittanceResult> {
  if (Buffer.byteLength(csv, "utf8") > 2 * 1024 * 1024) throw AppError.badRequest("The file must be 2 MB or smaller");
  const rows = parseCsv(csv);
  if (rows.length < 2) throw AppError.badRequest("The file has no rows below the header");
  const [head, ...body] = rows;
  const col = {
    awb: header(head, /^(awb|awb\s*(no\.?|number|code)|tracking\s*(no\.?|number))$/),
    amount: header(head, /^(cod\s*amount|amount|remitted\s*amount|cod\s*value|remittance\s*amount)$/),
    ref: header(head, /^(utr|utr\s*(no\.?|number)|crf\s*id|remittance\s*id|reference|ref(\.|erence)?\s*no\.?)$/),
  };
  if (col.awb < 0) throw AppError.badRequest('The file needs an "AWB" column');
  if (body.length > 5000) throw AppError.badRequest("At most 5000 rows at a time");

  const result: CodRemittanceResult = { rows: body.length, matched: 0, alreadyRemitted: 0, notFound: [], notCod: [], notDelivered: [] };
  const awbs = [...new Set(body.map((r) => (r[col.awb] ?? "").trim()).filter(Boolean))];
  const shipments = await prisma.shipment.findMany({ where: { awb: { in: awbs } }, include: { order: { select: { paymentMethod: true } } } });
  const byAwb = new Map(shipments.map((x) => [x.awb!, x]));
  const now = new Date();
  for (const r of body) {
    const awb = (r[col.awb] ?? "").trim();
    if (!awb) continue;
    const x = byAwb.get(awb);
    if (!x) {
      result.notFound.push(awb);
      continue;
    }
    if (x.order.paymentMethod !== "COD") {
      result.notCod.push(awb);
      continue;
    }
    if (x.status !== "DELIVERED") {
      result.notDelivered.push(awb);
      continue;
    }
    if (x.codRemittedAt) {
      result.alreadyRemitted++;
      continue;
    }
    const amount = col.amount >= 0 ? Number.parseFloat((r[col.amount] ?? "").replace(/[^0-9.]/g, "")) : NaN;
    const ref = col.ref >= 0 ? (r[col.ref] ?? "").trim().slice(0, 60) : "";
    await prisma.shipment.update({
      where: { id: x.id },
      data: { codRemittedAt: now, codRemittedAmount: Number.isFinite(amount) ? amount : null, codRemittanceRef: ref || null },
    });
    x.codRemittedAt = now;
    result.matched++;
  }
  if (result.matched) {
    await audit(actor, { action: "settings.cod_remittance", entityType: "settings", entityId: "shipping", summary: `COD remittance imported: ${result.matched} parcel(s) marked as paid out` });
  }
  return result;
}

/** Delivered COD parcels whose cash the courier has not paid out yet. */
export async function codPendingRemittance() {
  const where: Prisma.ShipmentWhereInput = { status: "DELIVERED", codRemittedAt: null, order: { paymentMethod: "COD" } };
  const [count, rows] = await Promise.all([
    prisma.shipment.count({ where }),
    prisma.shipment.findMany({
      where,
      include: { order: { select: { id: true, invoiceId: true, amount: true } } },
      orderBy: { deliveredAt: "asc" },
      take: 100,
    }),
  ]);
  return {
    count,
    amount: rows.reduce((s, r) => s + Number(r.order.amount), 0),
    rows: rows.map((r) => ({ id: r.id, awb: r.awb, courierName: r.courierName, deliveredAt: r.deliveredAt, order: { id: r.order.id, invoiceId: r.order.invoiceId, amount: Number(r.order.amount) } })),
  };
}

interface CostRow {
  courier: string | null;
  shipments: bigint;
  cost: Prisma.Decimal | null;
  priced: bigint;
  charged: Prisma.Decimal | null;
  returned: bigint;
}

/** What parcels cost the store against what buyers paid for shipping, per courier (booking date, shop time). */
export async function shippingCostReport(from: string, to: string) {
  const tz = await storeTimeZone();
  const rows = await prisma.$queryRaw<CostRow[]>`
    SELECT s."courierName" AS courier,
           COUNT(*) AS shipments,
           SUM(s."shippingCharge") AS cost,
           COUNT(s."shippingCharge") AS priced,
           SUM(COALESCE((o."shippingMethod"->>'cost')::numeric, 0)) AS charged,
           COUNT(*) FILTER (WHERE s.status IN ('RTO_INITIATED', 'RTO_DELIVERED')) AS returned
    FROM "Shipment" s JOIN "Order" o ON o.id = s."orderId"
    WHERE s.awb IS NOT NULL
      AND ((s."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz})::date BETWEEN ${from}::date AND ${to}::date
    GROUP BY s."courierName"
    ORDER BY COUNT(*) DESC`;
  const byCourier = rows.map((r) => ({
    courier: r.courier ?? "Unknown",
    shipments: Number(r.shipments),
    cost: Number(r.cost ?? 0),
    priced: Number(r.priced),
    charged: Number(r.charged ?? 0),
    returned: Number(r.returned),
  }));
  const sum = (k: "shipments" | "cost" | "priced" | "charged" | "returned") => byCourier.reduce((s, r) => s + r[k], 0);
  return { from, to, shipments: sum("shipments"), cost: money2(sum("cost")), priced: sum("priced"), charged: money2(sum("charged")), returned: sum("returned"), byCourier };
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------
export function adminShipment(x: Shipment) {
  return {
    id: x.id,
    orderId: x.orderId,
    active: x.active,
    attempt: x.attempt,
    awb: x.awb,
    courierId: x.courierId,
    courierName: x.courierName,
    status: x.status,
    statusLabel: SHIPMENT_STATUS_LABELS[x.status],
    providerStatus: x.providerStatus,
    weightGrams: x.weightGrams,
    lengthCm: Number(x.lengthCm),
    breadthCm: Number(x.breadthCm),
    heightCm: Number(x.heightCm),
    shippingCharge: dec(x.shippingCharge),
    labelUrl: x.labelUrl,
    manifestUrl: x.manifestUrl,
    trackUrl: trackUrlOf(x),
    pickupScheduledAt: x.pickupScheduledAt,
    etd: x.etd,
    deliveredAt: x.deliveredAt,
    returnedAt: x.returnedAt,
    ndrReason: x.ndrReason,
    ndrAttempts: x.ndrAttempts,
    ndrAction: x.ndrAction,
    ndrActionAt: x.ndrActionAt,
    codRemittedAt: x.codRemittedAt,
    codRemittedAmount: dec(x.codRemittedAmount),
    resolvedAt: x.resolvedAt,
    lastError: x.lastError,
    lastEventAt: x.lastEventAt,
    lastSyncedAt: x.lastSyncedAt,
    createdAt: x.createdAt,
  };
}

const trackUrlOf = (x: Pick<Shipment, "trackUrl" | "awb">) => x.trackUrl ?? (x.awb ? `https://shiprocket.co/tracking/${encodeURIComponent(x.awb)}` : null);

const eventRow = (e: { id: string; status: ShipmentStatus | null; providerStatus: string; activity: string | null; location: string | null; occurredAt: Date }): ShipmentEventRow => ({
  id: e.id,
  status: e.status,
  label: e.status ? SHIPMENT_STATUS_LABELS[e.status] : e.providerStatus,
  activity: e.activity,
  location: e.location,
  occurredAt: e.occurredAt.toISOString(),
});

/** The order's shipments for the admin, newest first, with the timeline of the current one. */
export async function shipmentsForOrder(orderId: string) {
  const rows = await prisma.shipment.findMany({
    where: { orderId },
    orderBy: { createdAt: "desc" },
    include: { events: { orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }], take: 100 } },
  });
  const now = Date.now();
  return rows.map(({ events, ...x }) => ({ ...adminShipment(x), problem: problemOf(x, now), events: events.map(eventRow) }));
}

/** What the buyer may see about the parcel: no costs, errors or internal ids. */
export async function publicShipment(orderId: string) {
  const x = await prisma.shipment.findFirst({
    where: { orderId, status: { not: "CANCELED" } },
    orderBy: { createdAt: "desc" },
    include: { events: { orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }], take: 50 } },
  });
  if (!x || !x.awb) return null;
  return {
    status: x.status,
    statusLabel: SHIPMENT_STATUS_LABELS[x.status],
    courierName: x.courierName,
    awb: x.awb,
    trackUrl: trackUrlOf(x),
    etd: x.etd,
    deliveredAt: x.deliveredAt,
    events: x.events.map(eventRow),
  };
}
