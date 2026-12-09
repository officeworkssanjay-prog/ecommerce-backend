import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@ecommerce/database";
import { app } from "../app";

/**
 * The whole Shiprocket flow against a fake Shiprocket: every outgoing HTTP call is answered by `fake`
 * below, so nothing leaves the machine. Fixtures carry `uniq` and are deleted by id afterwards.
 */
const BASE = "https://shiprocket.unit.test/v1/external";
const WEBHOOK_TOKEN = "whk_unit_test_token_123";
const CRON = "cron_unit_test_secret_123";
const uniq = `${Date.now() % 1_000_000}${Math.floor(Math.random() * 1000)}`;

type Reply = { status?: number; json: unknown };
type Route = (body: any, url: URL) => Reply;

let admin: ReturnType<typeof request.agent>;
let buyer: ReturnType<typeof request.agent>;
let userId: string;
let productId: string;
let savedSettings: Awaited<ReturnType<typeof prisma.shippingSetting.findUnique>>;
let savedToken: Awaited<ReturnType<typeof prisma.integrationToken.findUnique>>;
const orderIds: string[] = [];

// ---------- fake Shiprocket ----------
let calls: { method: string; path: string; body: any; auth: string | null }[] = [];
let overrides: Record<string, Route> = {};
let seq = 0;
let tracking: Record<string, unknown> = {};

const defaults: Record<string, Route> = {
  "POST /auth/login": () => ({ json: { token: `tok-${++seq}` } }),
  "POST /orders/create/adhoc": () => {
    seq++;
    return { json: { order_id: 700000 + seq, shipment_id: 800000 + seq, status: "NEW", status_code: 1 } };
  },
  "GET /courier/serviceability/": (_b, url) => ({
    json: {
      status: 200,
      data: {
        recommended_courier_company_id: 22,
        available_courier_companies: [
          { courier_company_id: 10, courier_name: "Xpressbees Surface", rate: 61.5, cod_charges: 30, estimated_delivery_days: "5", etd: "Dec 15, 2026", rating: 3.9, cod: url.searchParams.get("cod") === "1" ? 1 : 0 },
          { courier_company_id: 22, courier_name: "Delhivery Surface", rate: "74.00", cod_charges: 35, estimated_delivery_days: "4", etd: "Dec 14, 2026", rating: 4.5, cod: 1 },
        ],
      },
    },
  }),
  "POST /courier/assign/awb": (b) => ({
    json: { awb_assign_status: 1, response: { data: { awb_code: `AWB${uniq}${b.shipment_id}`, courier_company_id: b.courier_id ?? 22, courier_name: b.courier_id === 10 ? "Xpressbees Surface" : "Delhivery Surface" } } },
  }),
  "POST /courier/generate/pickup": () => ({ json: { pickup_status: 1, response: { pickup_scheduled_date: "2026-12-10 11:00:00", pickup_token_number: "PT-1" } } }),
  "POST /courier/generate/label": () => ({ json: { label_created: 1, label_url: "https://shiprocket.unit.test/label.pdf" } }),
  "POST /manifests/generate": () => ({ json: { status: 1, manifest_url: "https://shiprocket.unit.test/manifest.pdf" } }),
  "POST /orders/cancel": () => ({ json: { status_code: 200, message: "Order cancelled" } }),
  "GET /courier/track/awb/": () => ({ json: tracking }),
  "POST /ndr/": () => ({ json: { status: true } }),
};

function routeKey(method: string, path: string) {
  if (path.startsWith("/courier/track/awb/")) return `${method} /courier/track/awb/`;
  if (path.startsWith("/ndr/")) return `${method} /ndr/`;
  if (path.startsWith("/courier/serviceability/")) return `${method} /courier/serviceability/`;
  return `${method} ${path}`;
}

const fakeFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input));
  if (!url.href.startsWith(BASE)) throw new Error(`Unexpected outgoing call to ${url.href}`);
  const method = (init?.method ?? "GET").toUpperCase();
  const path = url.pathname.replace(new URL(BASE).pathname, "");
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  const auth = (init?.headers as Record<string, string> | undefined)?.Authorization ?? null;
  calls.push({ method, path, body, auth });
  const key = routeKey(method, path);
  const route = overrides[key] ?? defaults[key];
  if (!route) return new Response(JSON.stringify({ message: `No fake for ${key}` }), { status: 404 });
  const r = route(body, url);
  return new Response(JSON.stringify(r.json), { status: r.status ?? 200 });
});

const called = (key: string) => calls.filter((c) => routeKey(c.method, c.path) === key);

// ---------- helpers ----------
const SETTINGS = {
  provider: "SHIPROCKET",
  pickupLocation: "Primary",
  pickupPincode: "302017",
  defaultWeightGrams: 200,
  packagingWeightGrams: 100,
  defaultLengthCm: 15,
  defaultBreadthCm: 12,
  defaultHeightCm: 6,
  autoShipOnReady: false,
  checkServiceability: false,
};
const saveSettings = (extra: Record<string, unknown> = {}) => admin.put("/api/admin/shipping/settings").send({ ...SETTINGS, ...extra });

async function makeOrder(opts: { status?: "PENDING" | "PROCESSED_AND_READY_TO_SHIP"; method?: "COD" | "RAZORPAY"; paid?: boolean; qty?: number } = {}) {
  const qty = opts.qty ?? 1;
  const order = await prisma.order.create({
    data: {
      invoiceId: Math.floor(100000000 + Math.random() * 899999999),
      userId,
      subTotal: 1000 * qty,
      amount: 1000 * qty + 50,
      codFee: 50,
      productQty: qty,
      paymentMethod: opts.method ?? "COD",
      paymentStatus: opts.paid ? "PAID" : "UNPAID",
      orderStatus: opts.status ?? "PROCESSED_AND_READY_TO_SHIP",
      orderAddress: { name: "Ship Test Buyer", email: "collector@gmail.com", phone: "+91 98765 43210", country: "India", state: "Rajasthan", city: "Jaipur", zipCode: "302001", address: "12 Test Street" },
      shippingMethod: { name: "Standard", cost: 0 },
      orderProducts: { create: { productId, productName: `Ship test item ${uniq}`, unitPrice: 1000, qty } },
    },
  });
  orderIds.push(order.id);
  return order;
}

const book = (orderId: string, body: Record<string, unknown> = {}) => admin.post(`/api/admin/orders/${orderId}/shipments`).send(body);
const shipmentOf = (orderId: string) => prisma.shipment.findFirstOrThrow({ where: { orderId }, orderBy: { createdAt: "desc" } });
const webhook = (body: Record<string, unknown>, token = WEBHOOK_TOKEN) => request(app).post("/api/shipping/webhook").set("x-api-key", token).send(body);
const qtyNow = async () => (await prisma.product.findUniqueOrThrow({ where: { id: productId } })).qty;

beforeAll(async () => {
  admin = request.agent(app);
  buyer = request.agent(app);
  expect((await admin.post("/api/auth/login").send({ email: "admin@sawariyajewels.com", password: "admin123" })).status).toBe(200);
  expect((await buyer.post("/api/auth/login").send({ email: "collector@gmail.com", password: "user123" })).status).toBe(200);
  userId = (await prisma.user.findUniqueOrThrow({ where: { email: "collector@gmail.com" } })).id;
  const category = await prisma.category.findFirstOrThrow();
  productId = (
    await prisma.product.create({
      data: { categoryId: category.id, name: `Ship test ${uniq}`, slug: `ship-test-${uniq}`, thumbImage: "/x.jpg", price: 1000, qty: 50, sku: `SHIP-${uniq}`, weightGrams: 40 },
    })
  ).id;
  savedSettings = await prisma.shippingSetting.findUnique({ where: { id: "main" } });
  savedToken = await prisma.integrationToken.findUnique({ where: { id: "shiprocket" } });
  await prisma.integrationToken.deleteMany({ where: { id: "shiprocket" } });
});

beforeEach(() => {
  calls = [];
  overrides = {};
  tracking = {};
  fakeFetch.mockClear();
  vi.stubGlobal("fetch", fakeFetch);
});
afterEach(() => vi.unstubAllGlobals());

afterAll(async () => {
  await prisma.shipment.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  await prisma.product.delete({ where: { id: productId } });
  await prisma.integrationToken.deleteMany({ where: { id: "shiprocket" } });
  if (savedToken) await prisma.integrationToken.create({ data: { id: savedToken.id, token: savedToken.token, expiresAt: savedToken.expiresAt } });
  if (savedSettings) {
    const { updatedAt: _u, ...data } = savedSettings;
    await prisma.shippingSetting.upsert({ where: { id: "main" }, create: data, update: data });
  } else {
    await prisma.shippingSetting.deleteMany({ where: { id: "main" } });
  }
  await prisma.$disconnect();
});

// ---------------------------------------------------------------------------
describe("shipping settings", () => {
  it("are for admins only", async () => {
    expect((await request(app).get("/api/admin/shipping/settings")).status).toBe(401);
    expect((await buyer.get("/api/admin/shipping/settings")).status).toBe(403);
    expect((await buyer.post(`/api/admin/shipments/bulk`).send({ ids: [] })).status).toBe(403);
  });

  it("need the pickup address before Shiprocket can be switched on", async () => {
    const res = await saveSettings({ pickupLocation: "", pickupPincode: "12" });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.errors)).toEqual(expect.arrayContaining(["pickupLocation", "pickupPincode"]));
  });

  it("save, say what the server has set up, and land in the activity log", async () => {
    const res = await saveSettings();
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ provider: "SHIPROCKET", pickupLocation: "Primary", shiprocketConfigured: true, webhookConfigured: true, cronConfigured: true });
    const log = await prisma.auditLog.findFirst({ where: { action: "settings.shipping" }, orderBy: { createdAt: "desc" } });
    expect(log?.summary).toBe("Shipping settings updated");
  });

  it("book nothing while the store ships by hand", async () => {
    await saveSettings({ provider: "MANUAL" });
    const order = await makeOrder();
    const res = await book(order.id);
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/switched off/i);
    expect(fakeFetch).not.toHaveBeenCalled();
    await saveSettings();
  });
});

describe("booking a parcel", () => {
  it("lists couriers for the route, recommended first", async () => {
    const order = await makeOrder();
    const res = await admin.get(`/api/admin/orders/${order.id}/couriers`);
    expect(res.status).toBe(200);
    expect(res.body.data.map((c: { courierId: number }) => c.courierId)).toEqual([22, 10]);
    expect(res.body.data[0]).toMatchObject({ name: "Delhivery Surface", rate: 74, recommended: true, cod: true, estimatedDays: 4 });
    const sent = called("GET /courier/serviceability/")[0];
    expect(sent.auth).toMatch(/^Bearer tok-/);
  });

  it("does not list couriers for an order that cannot be shipped", async () => {
    const pending = await makeOrder({ status: "PENDING" });
    expect((await admin.get(`/api/admin/orders/${pending.id}/couriers`)).status).toBe(409);
  });

  it("creates the order, assigns the courier, schedules the pickup and makes the label", async () => {
    const order = await makeOrder({ qty: 2 });
    const res = await book(order.id, { courierId: 10 });
    expect(res.status).toBe(201);
    expect(res.body.warnings).toEqual([]);
    const s = res.body.data;
    expect(s).toMatchObject({ status: "PICKUP_SCHEDULED", courierName: "Xpressbees Surface", courierId: 10, labelUrl: "https://shiprocket.unit.test/label.pdf", weightGrams: 2 * 40 + 100 });
    expect(s.awb).toMatch(new RegExp(`^AWB${uniq}`));
    expect(s.shippingCharge).toBe(61.5);

    const created = called("POST /orders/create/adhoc")[0].body;
    expect(created).toMatchObject({ order_id: String(order.invoiceId), pickup_location: "Primary", payment_method: "COD", billing_phone: "9876543210", billing_pincode: "302001", weight: 0.18 });
    expect(created.sub_total + created.shipping_charges + created.giftwrap_charges + created.transaction_charges - created.total_discount).toBe(2050);
    expect(created.order_items[0]).toMatchObject({ sku: `SHIP-${uniq}`, units: 2, selling_price: 1000 });
    expect(called("POST /courier/assign/awb")[0].body).toEqual({ shipment_id: expect.any(String), courier_id: 10 });

    const saved = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(saved).toMatchObject({ courierName: "Xpressbees Surface", trackingNumber: s.awb, orderStatus: "PROCESSED_AND_READY_TO_SHIP" });
    const events = await prisma.shipmentEvent.findMany({ where: { shipmentId: s.id } });
    expect(events.map((e) => e.status).sort()).toEqual(["AWB_ASSIGNED", "NEW", "PICKUP_SCHEDULED"]);
    const log = await prisma.auditLog.findFirst({ where: { action: "order.shipment", entityId: order.id } });
    expect(log?.summary).toContain(`AWB ${s.awb}`);
  });

  it("logs in once and reuses the saved token", async () => {
    const order = await makeOrder();
    expect((await book(order.id)).status).toBe(201);
    expect(called("POST /auth/login")).toHaveLength(0);
    expect(await prisma.integrationToken.findUnique({ where: { id: "shiprocket" } })).toBeTruthy();
  });

  it("logs in again when Shiprocket refuses the token", async () => {
    let refused = false;
    overrides["POST /orders/create/adhoc"] = (b) => {
      if (!refused) {
        refused = true;
        return { status: 401, json: { message: "Token has expired" } };
      }
      return defaults["POST /orders/create/adhoc"](b, new URL(BASE));
    };
    const order = await makeOrder();
    expect((await book(order.id)).status).toBe(201);
    expect(called("POST /auth/login")).toHaveLength(1);
    expect(called("POST /orders/create/adhoc")).toHaveLength(2);
  });

  it("refuses orders that are not ready or not paid", async () => {
    const pending = await makeOrder({ status: "PENDING" });
    expect((await book(pending.id)).body.message).toMatch(/ready to ship/i);
    const unpaid = await makeOrder({ method: "RAZORPAY" });
    const res = await book(unpaid.id);
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/payment/i);
    expect(called("POST /orders/create/adhoc")).toHaveLength(0);
  });

  it("stops at a failed step, shows why, and resumes without booking twice", async () => {
    overrides["POST /courier/assign/awb"] = () => ({ status: 400, json: { message: "Courier not serviceable for this pincode" } });
    const order = await makeOrder();
    const res = await book(order.id);
    expect(res.status).toBe(502);
    expect(res.body.message).toBe("Shiprocket could not assign a courier: Courier not serviceable for this pincode");
    expect((await shipmentOf(order.id)).lastError).toMatch(/not serviceable/);

    delete overrides["POST /courier/assign/awb"];
    calls = [];
    const again = await book(order.id);
    expect(again.status).toBe(201);
    expect(called("POST /orders/create/adhoc")).toHaveLength(0);
    expect(called("POST /courier/assign/awb")).toHaveLength(1);
    expect(again.body.data.lastError).toBeNull();
  });

  it("keeps the parcel booked when the pickup fails, and lists it as a problem", async () => {
    overrides["POST /courier/generate/pickup"] = () => ({ status: 400, json: { message: "Pickup location is not verified" } });
    const order = await makeOrder();
    const res = await book(order.id);
    expect(res.status).toBe(201);
    expect(res.body.warnings[0]).toMatch(/schedule the pickup: Pickup location is not verified/);
    expect(res.body.data.status).toBe("AWB_ASSIGNED");

    const problems = await admin.get("/api/admin/shipments?view=problems");
    const row = problems.body.data.find((r: { orderId: string }) => r.orderId === order.id);
    expect(row.problem).toBe("BOOKING_FAILED");

    delete overrides["POST /courier/generate/pickup"];
    const retry = await book(order.id);
    expect(retry.body.data).toMatchObject({ status: "PICKUP_SCHEDULED", lastError: null });
  });

  it("blocks a second booking and hand-typed courier details once booked", async () => {
    const order = await makeOrder();
    await book(order.id);
    const manual = await admin.put(`/api/admin/orders/${order.id}/shipment`).send({ courierName: "Other", trackingNumber: "ABC12345" });
    expect(manual.status).toBe(409);
    expect(manual.body.message).toMatch(/Shiprocket/);
    expect((await book(order.id)).body.data.status).toBe("PICKUP_SCHEDULED");
    expect(await prisma.shipment.count({ where: { orderId: order.id } })).toBe(1);
  });

  it("makes the manifest once", async () => {
    const order = await makeOrder();
    const { id } = (await book(order.id)).body.data;
    expect((await admin.post(`/api/admin/shipments/${id}/manifest`)).body.data.manifestUrl).toBe("https://shiprocket.unit.test/manifest.pdf");
    await admin.post(`/api/admin/shipments/${id}/manifest`);
    expect(called("POST /manifests/generate")).toHaveLength(1);
  });

  it("ships several orders and lists the ones that could not go", async () => {
    const a = await makeOrder();
    const b = await makeOrder({ status: "PENDING" });
    const res = await admin.post("/api/admin/shipments/bulk").send({ ids: [a.id, b.id] });
    expect(res.status).toBe(200);
    expect(res.body.data.shipped).toBe(1);
    expect(res.body.data.failed).toEqual([{ id: b.id, invoiceId: b.invoiceId, reason: expect.stringMatching(/ready to ship/) }]);
  });

  it("does not book an order twice when it is selected again", async () => {
    const a = await makeOrder();
    expect((await admin.post("/api/admin/shipments/bulk").send({ ids: [a.id] })).body.data.shipped).toBe(1);
    const before = called("POST /orders/create/adhoc").length;
    const again = await admin.post("/api/admin/shipments/bulk").send({ ids: [a.id] });
    expect(again.body.data).toMatchObject({ shipped: 0, failed: [{ id: a.id, reason: expect.stringMatching(/Already booked \(AWB /) }] });
    expect(called("POST /orders/create/adhoc")).toHaveLength(before);
  });

  it("books on 'ready to ship' when the store asks for it", async () => {
    await saveSettings({ autoShipOnReady: true });
    const order = await makeOrder({ status: "PENDING" });
    const res = await admin.put(`/api/admin/orders/${order.id}/status`).send({ orderStatus: "PROCESSED_AND_READY_TO_SHIP" });
    expect(res.status).toBe(200);
    expect(res.body.shipping).toMatch(/Parcel booked with Delhivery Surface/);
    expect((await shipmentOf(order.id)).status).toBe("PICKUP_SCHEDULED");
    await saveSettings();
  });

  it("keeps the status change when the automatic booking fails", async () => {
    await saveSettings({ autoShipOnReady: true });
    overrides["POST /orders/create/adhoc"] = () => ({ status: 422, json: { errors: { billing_phone: ["Invalid phone"] } } });
    const order = await makeOrder({ status: "PENDING" });
    const res = await admin.put(`/api/admin/orders/${order.id}/status`).send({ orderStatus: "PROCESSED_AND_READY_TO_SHIP" });
    expect(res.status).toBe(200);
    expect(res.body.data.orderStatus).toBe("PROCESSED_AND_READY_TO_SHIP");
    expect(res.body.shipping).toMatch(/could not be booked automatically: Shiprocket could not create the order: Invalid phone/);
    await saveSettings();
  });
});

describe("cancelling", () => {
  it("cancels the parcel at Shiprocket when the order is cancelled before pickup, and restocks", async () => {
    const order = await makeOrder();
    await book(order.id);
    const before = await qtyNow();
    const res = await admin.put(`/api/admin/orders/${order.id}/status`).send({ orderStatus: "CANCELED" });
    expect(res.status).toBe(200);
    expect(called("POST /orders/cancel")[0].body).toEqual({ ids: [expect.any(Number)] });
    const s = await shipmentOf(order.id);
    expect(s).toMatchObject({ status: "CANCELED", active: false });
    expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ orderStatus: "CANCELED", trackingNumber: null, courierName: null });
    expect(await qtyNow()).toBe(before + 1);
  });

  it("does not cancel the order when Shiprocket cannot cancel the parcel", async () => {
    overrides["POST /orders/cancel"] = () => ({ status: 400, json: { message: "Order already picked up" } });
    const order = await makeOrder();
    await book(order.id);
    const res = await admin.put(`/api/admin/orders/${order.id}/status`).send({ orderStatus: "CANCELED" });
    expect(res.status).toBe(502);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).orderStatus).toBe("PROCESSED_AND_READY_TO_SHIP");
  });

  it("cancels only the parcel, then books a second one with a new Shiprocket order id", async () => {
    const order = await makeOrder();
    const first = (await book(order.id)).body.data;
    expect((await admin.post(`/api/admin/shipments/${first.id}/cancel`)).status).toBe(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).orderStatus).toBe("PROCESSED_AND_READY_TO_SHIP");
    calls = [];
    const second = (await book(order.id)).body.data;
    expect(second.attempt).toBe(2);
    expect(called("POST /orders/create/adhoc")[0].body.order_id).toBe(`${order.invoiceId}-2`);
    const list = await admin.get(`/api/admin/orders/${order.id}/shipments`);
    expect(list.body.data.map((s: { status: string }) => s.status)).toEqual(["PICKUP_SCHEDULED", "CANCELED"]);
  });
});

describe("tracking updates", () => {
  it("checks the webhook token", async () => {
    expect((await webhook({ awb: "X" }, "wrong")).status).toBe(401);
    expect((await request(app).post("/api/shipping/webhook").send({ awb: "X" })).status).toBe(401);
    const unknown = await webhook({ awb: `NOPE${uniq}`, current_status: "DELIVERED" });
    expect(unknown.status).toBe(200);
    expect(unknown.body.handled).toBe(false);
  });

  it("moves parcel and order forward, ignores repeats and late updates, and shows the buyer a timeline", async () => {
    const order = await makeOrder();
    const { awb, id } = (await book(order.id)).body.data;

    const pickedUp = { awb, current_status: "PICKED UP", current_status_id: 42, current_timestamp: "10 12 2026 12:00:00", scans: [{ date: "2026-12-10 12:00:00", activity: "Shipment picked up", location: "Jaipur_Hub", "sr-status-label": "PICKED UP" }] };
    expect((await webhook(pickedUp)).body.handled).toBe(true);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).orderStatus).toBe("SHIPPED");
    const eventsAfterFirst = await prisma.shipmentEvent.count({ where: { shipmentId: id } });
    await webhook(pickedUp);
    expect(await prisma.shipmentEvent.count({ where: { shipmentId: id } })).toBe(eventsAfterFirst);
    // The same status again without its scan is not a new step either.
    await webhook({ awb, current_status: "PICKED UP", current_timestamp: "10 12 2026 12:00:00" });
    expect(await prisma.shipmentEvent.count({ where: { shipmentId: id } })).toBe(eventsAfterFirst);

    await webhook({ awb, current_status: "OUT FOR DELIVERY", current_timestamp: "11 12 2026 09:00:00", etd: "2026-12-11 18:00:00" });
    await webhook({ awb, current_status: "IN TRANSIT", current_timestamp: "10 12 2026 20:00:00" }); // arrives late
    let s = await prisma.shipment.findUniqueOrThrow({ where: { id } });
    expect(s.status).toBe("OUT_FOR_DELIVERY");
    expect(s.etd?.toISOString()).toBe("2026-12-11T12:30:00.000Z");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).orderStatus).toBe("OUT_FOR_DELIVERY");

    await webhook({ awb, current_status: "DELIVERED", current_timestamp: "11 12 2026 14:30:00" });
    s = await prisma.shipment.findUniqueOrThrow({ where: { id } });
    expect(s.status).toBe("DELIVERED");
    expect(s.deliveredAt?.toISOString()).toBe("2026-12-11T09:00:00.000Z");
    expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ orderStatus: "DELIVERED", paymentStatus: "PAID" });

    const log = await prisma.auditLog.findFirst({ where: { entityId: order.id, action: "order.status", summary: { contains: "courier update" } } });
    expect(log?.actorName).toBe("System");

    const track = await request(app).get(`/api/order/track/${order.invoiceId}?email=collector@gmail.com`);
    expect(track.status).toBe(200);
    expect(track.body.data.shipment).toMatchObject({ status: "DELIVERED", statusLabel: "Delivered", awb, courierName: "Delhivery Surface" });
    expect(track.body.data.shipment.events[0].label).toBe("Delivered");
    expect(track.body.data.shipment.events.some((e: { location: string | null }) => e.location === "Jaipur_Hub")).toBe(true);
    expect(track.body.data.shipment).not.toHaveProperty("shippingCharge");
    expect(track.body.data.shipment).not.toHaveProperty("lastError");

    const mine = await buyer.get("/api/order/user/orders");
    expect(mine.body.data.find((o: { id: string }) => o.id === order.id).shipment.status).toBe("DELIVERED");
  });

  it("does not let an order with a parcel on the way be cancelled", async () => {
    const order = await makeOrder();
    const { awb } = (await book(order.id)).body.data;
    await webhook({ awb, current_status: "IN TRANSIT" });
    const res = await admin.put(`/api/admin/orders/${order.id}/status`).send({ orderStatus: "CANCELED" });
    expect(res.status).toBe(409);
    expect(called("POST /orders/cancel")).toHaveLength(0);
  });

  it("asks Shiprocket on the schedule, and only with the right secret", async () => {
    const order = await makeOrder();
    const { awb, id } = (await book(order.id)).body.data;
    await prisma.shipment.update({ where: { id }, data: { lastSyncedAt: new Date(Date.now() - 3 * 3600_000) } });
    tracking = {
      tracking_data: {
        track_status: 1,
        shipment_status: 18,
        shipment_track: [{ awb_code: awb, current_status: "IN TRANSIT" }],
        shipment_track_activities: [{ date: "2026-12-10 15:00:00", status: "In Transit", activity: "Reached Jaipur hub", location: "Jaipur", "sr-status-label": "IN TRANSIT" }],
        track_url: `https://shiprocket.co/tracking/${awb}`,
      },
    };
    expect((await request(app).get("/api/shipping/cron/sync")).status).toBe(401);
    expect((await request(app).get("/api/shipping/cron/sync").set("Authorization", "Bearer nope")).status).toBe(401);
    const res = await request(app).get("/api/shipping/cron/sync").set("Authorization", `Bearer ${CRON}`);
    expect(res.status).toBe(200);
    expect(res.body.data.checked).toBeGreaterThanOrEqual(1);
    const s = await prisma.shipment.findUniqueOrThrow({ where: { id } });
    expect(s.status).toBe("IN_TRANSIT");
    expect(s.lastSyncedAt!.getTime()).toBeGreaterThan(Date.now() - 60_000);
    expect(s.trackUrl).toBe(`https://shiprocket.co/tracking/${awb}`);
  });

  it("syncs one parcel when the admin asks", async () => {
    const order = await makeOrder();
    const { awb, id } = (await book(order.id)).body.data;
    tracking = { tracking_data: { shipment_track: [{ awb_code: awb, current_status: "OUT FOR DELIVERY" }], shipment_track_activities: [] } };
    const res = await admin.post(`/api/admin/shipments/${id}/sync`);
    expect(res.body.message).toMatch(/has moved/);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).orderStatus).toBe("OUT_FOR_DELIVERY");
  });
});

describe("delivery problems", () => {
  it("records a failed attempt and asks the courier to deliver again", async () => {
    const order = await makeOrder();
    const { awb, id } = (await book(order.id)).body.data;
    await webhook({ awb, current_status: "OUT FOR DELIVERY" });
    await webhook({ awb, current_status: "UNDELIVERED", scans: [{ date: "2026-12-11 16:00:00", activity: "Customer not available", location: "Jaipur", "sr-status-label": "UNDELIVERED" }] });
    let s = await prisma.shipment.findUniqueOrThrow({ where: { id } });
    expect(s).toMatchObject({ status: "UNDELIVERED", ndrAttempts: 1, ndrReason: "Customer not available" });

    const problems = await admin.get(`/api/admin/shipments?view=problems&q=${awb}`);
    expect(problems.body.data).toHaveLength(1);
    expect(problems.body.data[0]).toMatchObject({ problem: "UNDELIVERED", order: { invoiceId: order.invoiceId, customer: "Ship Test Buyer" } });

    const ndr = await admin.post(`/api/admin/shipments/${id}/ndr`).send({ action: "re-attempt", comment: "Call before coming" });
    expect(ndr.status).toBe(200);
    expect(called("POST /ndr/")[0]).toMatchObject({ path: `/ndr/${awb}/action`, body: { action: "re-attempt", comments: "Call before coming" } });

    await webhook({ awb, current_status: "OUT FOR DELIVERY", current_timestamp: "12 12 2026 10:00:00" });
    s = await prisma.shipment.findUniqueOrThrow({ where: { id } });
    expect(s.status).toBe("OUT_FOR_DELIVERY");
    expect(s.ndrAction).toBe("re-attempt");
  });

  it("refuses NDR actions for a parcel that did not fail", async () => {
    const order = await makeOrder();
    const { id } = (await book(order.id)).body.data;
    expect((await admin.post(`/api/admin/shipments/${id}/ndr`).send({ action: "return" })).status).toBe(409);
    expect((await admin.post(`/api/admin/shipments/${id}/ndr`).send({ action: "burn" })).status).toBe(400);
  });

  it("cancels the order and restocks when the parcel comes back", async () => {
    const order = await makeOrder();
    const { awb, id } = (await book(order.id)).body.data;
    await webhook({ awb, current_status: "IN TRANSIT" });
    await webhook({ awb, current_status: "RTO INITIATED" });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).orderStatus).toBe("SHIPPED");
    const before = await qtyNow();
    await webhook({ awb, current_status: "RTO DELIVERED" });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).orderStatus).toBe("CANCELED");
    expect(await qtyNow()).toBe(before + 1);
    await webhook({ awb, current_status: "DELIVERED" }); // nonsense after the return: ignored
    expect((await prisma.shipment.findUniqueOrThrow({ where: { id } })).status).toBe("RTO_DELIVERED");

    const problems = await admin.get(`/api/admin/shipments?view=problems&q=${awb}`);
    expect(problems.body.data[0].problem).toBe("RETURNED");
    const resolved = await admin.post(`/api/admin/shipments/${id}/resolve`).send({});
    expect(resolved.status).toBe(200);
    expect((await admin.get(`/api/admin/shipments?view=problems&q=${awb}`)).body.data).toHaveLength(0);
    expect((await admin.post(`/api/admin/shipments/${id}/resolve`).send({})).status).toBe(409);
  });

  it("lets the admin cancel the order of a lost parcel", async () => {
    const order = await makeOrder();
    const { awb, id } = (await book(order.id)).body.data;
    await webhook({ awb, current_status: "IN TRANSIT" });
    await webhook({ awb, current_status: "LOST" });
    const res = await admin.post(`/api/admin/shipments/${id}/resolve`).send({ cancelOrder: true });
    expect(res.status).toBe(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).orderStatus).toBe("CANCELED");
  });

  it("counts open problems on the dashboard", async () => {
    const res = await admin.get("/api/admin/dashboard");
    expect(res.body.data.attention.shippingProblems).toBeGreaterThanOrEqual(1);
  });
});

describe("money", () => {
  it("imports the COD remittance report and lists what is still unpaid", async () => {
    const delivered = await makeOrder();
    const { awb } = (await book(delivered.id)).body.data;
    await webhook({ awb, current_status: "DELIVERED" });
    const prepaid = await makeOrder({ method: "RAZORPAY", paid: true });
    const prepaidAwb = (await book(prepaid.id)).body.data.awb;

    const pending = await admin.get("/api/admin/shipments/cod-pending");
    expect(pending.body.data.rows.some((r: { awb: string }) => r.awb === awb)).toBe(true);

    const csv = `AWB No,COD Amount,UTR No\n${awb},1050,UTR${uniq}\n${prepaidAwb},10,X\nNOPE${uniq},5,Y\n`;
    const res = await admin.post("/api/admin/shipments/cod-remittance").send({ csv });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ rows: 3, matched: 1, notCod: [prepaidAwb], notFound: [`NOPE${uniq}`] });
    const s = await prisma.shipment.findUniqueOrThrow({ where: { awb } });
    expect(Number(s.codRemittedAmount)).toBe(1050);
    expect(s.codRemittanceRef).toBe(`UTR${uniq}`);
    expect((await admin.post("/api/admin/shipments/cod-remittance").send({ csv })).body.data.alreadyRemitted).toBe(1);
    expect((await admin.post("/api/admin/shipments/cod-remittance").send({ csv: "Order,Amount\n1,2\n" })).status).toBe(400);
  });

  it("reports shipping cost against what buyers paid", async () => {
    const day = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    const res = await admin.get(`/api/admin/reports/shipping-cost?from=${day}&to=${day}`);
    expect(res.status).toBe(200);
    expect(res.body.data.shipments).toBeGreaterThanOrEqual(1);
    expect(res.body.data.byCourier.find((c: { courier: string }) => c.courier === "Delhivery Surface").cost).toBeGreaterThan(0);
    expect((await admin.get(`/api/admin/reports/shipping-cost?from=${day}&to=2000-01-01`)).status).toBe(400);
  });
});

describe("product parcel size", () => {
  it("is saved from the product form and validated", async () => {
    const ok = await admin.put(`/api/admin/products/${productId}`).send({ weightGrams: 35, lengthCm: 8.25, breadthCm: "", heightCm: 4 });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ weightGrams: 35, breadthCm: null });
    expect(Number(ok.body.data.lengthCm)).toBe(8.3);
    const bad = await admin.put(`/api/admin/products/${productId}`).send({ weightGrams: 0 });
    expect(bad.status).toBe(400);
  });
});
