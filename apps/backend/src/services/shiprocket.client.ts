import { prisma } from "@ecommerce/database";
import { env } from "../config/env";

/**
 * Thin client for the Shiprocket REST API (https://apiv2.shiprocket.in/v1/external).
 * Only what the store uses: login, order create, couriers, AWB, pickup, label, manifest, cancel, tracking, NDR.
 * Answers are read defensively: Shiprocket adds and renames fields, so only the few we need are picked out.
 */

const TIMEOUT_MS = 15_000;
const TOKEN_ID = "shiprocket";
// Shiprocket tokens last 10 days; renew a day early.
const TOKEN_LIFETIME_MS = 9 * 24 * 60 * 60 * 1000;
const TOKEN_RENEW_BEFORE_MS = 60 * 60 * 1000;

export class ShiprocketError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = "ShiprocketError";
  }
}

type Json = Record<string, any>;

/** The first readable message in a Shiprocket error answer. */
function messageOf(body: unknown, status: number): string {
  const b = body as Json | null;
  if (b && typeof b === "object") {
    if (typeof b.message === "string" && b.message.trim()) return b.message.trim();
    if (b.errors && typeof b.errors === "object") {
      const first = Object.values(b.errors as Record<string, unknown>).flat()[0];
      if (typeof first === "string") return first;
    }
    const nested = b.response?.data?.awb_assign_error ?? b.response?.data;
    if (typeof nested === "string" && nested.trim()) return nested.trim();
  }
  if (status === 401 || status === 403) return "Shiprocket rejected the API login. Check SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD.";
  if (status === 0) return "Shiprocket could not be reached. Please try again.";
  return `Shiprocket answered with HTTP ${status}`;
}

async function send(method: "GET" | "POST", path: string, body: unknown, token: string | null): Promise<{ status: number; json: unknown }> {
  let res: Response;
  try {
    res = await fetch(`${env.SHIPROCKET_API_BASE}${path}`, {
      method,
      headers: { "Content-Type": "application/json", Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    console.warn("Shiprocket request failed:", path, (err as Error).message);
    throw new ShiprocketError(messageOf(null, 0), 0);
  }
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { message: text.slice(0, 200) };
  }
  return { status: res.status, json };
}

async function login(): Promise<string> {
  if (!env.shiprocketConfigured) throw new ShiprocketError("Shiprocket is not set up: add SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD to the server environment.", 503);
  const { status, json } = await send("POST", "/auth/login", { email: env.SHIPROCKET_EMAIL, password: env.SHIPROCKET_PASSWORD }, null);
  const token = (json as Json | null)?.token;
  if (status >= 400 || typeof token !== "string" || !token) {
    throw new ShiprocketError(status === 400 || status === 401 || status === 403 ? messageOf(null, 401) : messageOf(json, status), status || 502);
  }
  // Saved in the database: on serverless hosting each request may run in a fresh process.
  const expiresAt = new Date(Date.now() + TOKEN_LIFETIME_MS);
  await prisma.integrationToken.upsert({ where: { id: TOKEN_ID }, create: { id: TOKEN_ID, token, expiresAt }, update: { token, expiresAt } });
  return token;
}

async function token(forceNew: boolean): Promise<string> {
  if (!forceNew) {
    const saved = await prisma.integrationToken.findUnique({ where: { id: TOKEN_ID } });
    if (saved && saved.expiresAt.getTime() - TOKEN_RENEW_BEFORE_MS > Date.now()) return saved.token;
  }
  return login();
}

/** Calls the API with the saved token; logs in again once if the token was refused. */
async function call<T = Json>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  let res = await send(method, path, body, await token(false));
  if (res.status === 401) res = await send(method, path, body, await token(true));
  if (res.status >= 400) throw new ShiprocketError(messageOf(res.json, res.status), res.status);
  return (res.json ?? {}) as T;
}

// ---------------------------------------------------------------------------
// Typed operations
// ---------------------------------------------------------------------------
export interface SrOrderItem {
  name: string;
  sku: string;
  units: number;
  selling_price: number;
  discount?: number;
  tax?: number;
  hsn?: string;
}

export interface SrCreateOrder {
  order_id: string;
  order_date: string; // "YYYY-MM-DD HH:mm"
  pickup_location: string;
  billing_customer_name: string;
  billing_last_name: string;
  billing_address: string;
  billing_city: string;
  billing_pincode: string;
  billing_state: string;
  billing_country: string;
  billing_email: string;
  billing_phone: string;
  shipping_is_billing: true;
  order_items: SrOrderItem[];
  payment_method: "COD" | "Prepaid";
  sub_total: number;
  shipping_charges: number;
  giftwrap_charges: number;
  transaction_charges: number;
  total_discount: number;
  length: number;
  breadth: number;
  height: number;
  weight: number; // kg
}

export async function createOrder(input: SrCreateOrder) {
  const r = await call("POST", "/orders/create/adhoc", input);
  const orderId = r.order_id ?? r.data?.order_id;
  const shipmentId = r.shipment_id ?? r.data?.shipment_id;
  if (!orderId || !shipmentId) throw new ShiprocketError(messageOf(r, 422) || "Shiprocket did not create the order", 422);
  return {
    orderId: String(orderId),
    shipmentId: String(shipmentId),
    awb: typeof r.awb_code === "string" && r.awb_code ? r.awb_code : null,
    courierId: r.courier_company_id ? Number(r.courier_company_id) : null,
    courierName: typeof r.courier_name === "string" && r.courier_name ? r.courier_name : null,
  };
}

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number.parseFloat(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
};

export interface SrCourier {
  courierId: number;
  name: string;
  rate: number;
  codCharge: number | null;
  estimatedDays: number | null;
  etd: string | null;
  rating: number | null;
  cod: boolean;
}

/** Couriers that serve this route, with Shiprocket's recommended one. */
export async function serviceability(q: { pickupPincode: string; deliveryPincode: string; weightKg: number; cod: boolean; declaredValue?: number }) {
  const params = new URLSearchParams({
    pickup_postcode: q.pickupPincode,
    delivery_postcode: q.deliveryPincode,
    weight: String(q.weightKg),
    cod: q.cod ? "1" : "0",
    ...(q.declaredValue !== undefined ? { declared_value: String(Math.round(q.declaredValue)) } : {}),
  });
  let r: Json;
  try {
    r = await call("GET", `/courier/serviceability/?${params}`);
  } catch (err) {
    // "No courier serviceable" comes back as 404 / 422 with a message: that is an answer, not a failure.
    if (err instanceof ShiprocketError && (err.status === 404 || err.status === 422)) return { couriers: [] as SrCourier[], recommendedId: null };
    throw err;
  }
  const list: Json[] = Array.isArray(r.data?.available_courier_companies) ? r.data.available_courier_companies : [];
  const couriers: SrCourier[] = list
    .map((c) => ({
      courierId: Number(c.courier_company_id),
      name: String(c.courier_name ?? "Courier"),
      rate: num(c.rate) ?? num(c.freight_charge) ?? 0,
      codCharge: num(c.cod_charges),
      estimatedDays: num(c.estimated_delivery_days),
      etd: typeof c.etd === "string" && c.etd ? c.etd : null,
      rating: num(c.rating),
      cod: Number(c.cod) === 1 || c.cod === true,
    }))
    .filter((c) => Number.isInteger(c.courierId) && c.courierId > 0);
  const recommended = num(r.data?.recommended_courier_company_id) ?? num(r.data?.shiprocket_recommended_courier_id);
  return { couriers, recommendedId: recommended && couriers.some((c) => c.courierId === recommended) ? recommended : null };
}

export async function assignAwb(shipmentId: string, courierId?: number | null) {
  const r = await call("POST", "/courier/assign/awb", { shipment_id: shipmentId, ...(courierId ? { courier_id: courierId } : {}) });
  const data = r.response?.data ?? {};
  const awb = data.awb_code;
  if (Number(r.awb_assign_status) !== 1 || typeof awb !== "string" || !awb) {
    throw new ShiprocketError(data.awb_assign_error || messageOf(r, 422) || "No AWB was assigned", 422);
  }
  return {
    awb,
    courierId: data.courier_company_id ? Number(data.courier_company_id) : (courierId ?? null),
    courierName: typeof data.courier_name === "string" && data.courier_name ? data.courier_name : null,
  };
}

export async function generatePickup(shipmentId: string) {
  const r = await call("POST", "/courier/generate/pickup", { shipment_id: [shipmentId] });
  const resp = r.response ?? {};
  if (Number(r.pickup_status) !== 1) throw new ShiprocketError(messageOf(resp.data ? { message: resp.data } : r, 422), 422);
  return { scheduledAt: parseShiprocketTime(resp.pickup_scheduled_date) ?? null, token: resp.pickup_token_number ? String(resp.pickup_token_number) : null };
}

export async function generateLabel(shipmentId: string) {
  const r = await call("POST", "/courier/generate/label", { shipment_id: [shipmentId] });
  if (Number(r.label_created) !== 1 || typeof r.label_url !== "string") throw new ShiprocketError(messageOf(r, 422) || "The label could not be made", 422);
  return r.label_url as string;
}

export async function generateManifest(shipmentId: string) {
  const r = await call("POST", "/manifests/generate", { shipment_id: [shipmentId] });
  if (typeof r.manifest_url !== "string") throw new ShiprocketError(messageOf(r, 422) || "The manifest could not be made", 422);
  return r.manifest_url as string;
}

export async function cancelOrders(providerOrderIds: string[]) {
  await call("POST", "/orders/cancel", { ids: providerOrderIds.map(Number) });
}

export interface SrScan {
  occurredAt: Date;
  label: string;
  statusId: number | null;
  activity: string | null;
  location: string | null;
}

export interface SrTracking {
  currentLabel: string | null;
  currentStatusId: number | null;
  etd: Date | null;
  trackUrl: string | null;
  scans: SrScan[];
}

export async function trackAwb(awb: string): Promise<SrTracking> {
  const r = await call("GET", `/courier/track/awb/${encodeURIComponent(awb)}`);
  const t = r.tracking_data ?? {};
  const current = Array.isArray(t.shipment_track) ? t.shipment_track[0] : null;
  const scans: SrScan[] = (Array.isArray(t.shipment_track_activities) ? t.shipment_track_activities : [])
    .map((a: Json) => scanFrom(a))
    .filter((s: SrScan | null): s is SrScan => s !== null);
  return {
    currentLabel: typeof current?.current_status === "string" ? current.current_status : null,
    currentStatusId: num(t.shipment_status),
    etd: parseShiprocketTime(t.etd ?? current?.edd),
    trackUrl: typeof t.track_url === "string" && t.track_url ? t.track_url : null,
    scans,
  };
}

/** One scan from tracking or a webhook. Prefers Shiprocket's own label over the courier's wording. */
export function scanFrom(a: Json): SrScan | null {
  const srLabel = typeof a["sr-status-label"] === "string" && a["sr-status-label"] !== "NA" ? a["sr-status-label"] : null;
  const label = srLabel ?? (typeof a.status === "string" ? a.status : null) ?? (typeof a.activity === "string" ? a.activity : null);
  const occurredAt = parseShiprocketTime(a.date);
  if (!label || !occurredAt) return null;
  return {
    occurredAt,
    label: label.trim().slice(0, 120),
    statusId: num(a["sr-status"]),
    activity: typeof a.activity === "string" ? a.activity.trim().slice(0, 300) : null,
    location: typeof a.location === "string" && a.location.trim() ? a.location.trim().slice(0, 120) : null,
  };
}

export async function ndrAction(awb: string, action: "re-attempt" | "return", comments: string) {
  await call("POST", `/ndr/${encodeURIComponent(awb)}/action`, { action, comments });
}

/**
 * Shiprocket writes times in Indian time without a zone, as "2026-12-10 14:05:00", "10 12 2026 14:05:00"
 * or "Dec 10, 2026". Returns null for anything else.
 */
export function parseShiprocketTime(v: unknown): Date | null {
  if (typeof v !== "string" || !v.trim()) return null;
  const s = v.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
  if (m) return ist(+m[1], +m[2], +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  m = /^(\d{2})[ -/](\d{2})[ -/](\d{4})(?: (\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (m) return ist(+m[3], +m[2], +m[1], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  const parsed = Date.parse(`${s} 00:00 GMT+0530`);
  return Number.isNaN(parsed) ? null : new Date(parsed);
}

function ist(y: number, mo: number, d: number, h: number, mi: number, se: number): Date | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || se > 59) return null;
  return new Date(Date.UTC(y, mo - 1, d, h, mi, se) - 330 * 60 * 1000);
}
