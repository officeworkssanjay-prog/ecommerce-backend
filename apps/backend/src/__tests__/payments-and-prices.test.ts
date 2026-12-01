import crypto from "crypto";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma, CodSetting, RazorpaySetting } from "@ecommerce/database";

// The real Razorpay HTTP call is replaced; signature verification stays real.
vi.mock("../services/razorpay.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/razorpay.service")>();
  return { ...actual, createGatewayOrder: vi.fn(async () => ({ id: "order_unit_test_1", keyId: "rzp_test_unit_key" })) };
});

import { app } from "../app";
import { env } from "../config/env";
import { createGatewayOrder } from "../services/razorpay.service";

const token = `ppt${Date.now().toString(36)}`;
const START_QTY = 20;
const DAY = 24 * 60 * 60 * 1000;

let buyer: ReturnType<typeof request.agent>;
let admin: ReturnType<typeof request.agent>;
let addressId: string;
let categoryId: string;
let productId: string;
let storeCurrency: string;
let codRows: CodSetting[];
let razorpayRows: RazorpaySetting[];

/** undefined = no row, as on a fresh install. */
async function setSwitches({ cod, razorpay }: { cod?: boolean; razorpay?: boolean }) {
  await prisma.codSetting.deleteMany({});
  await prisma.razorpaySetting.deleteMany({});
  if (cod !== undefined) await prisma.codSetting.create({ data: { status: cod } });
  if (razorpay !== undefined) {
    // Same currency as the store, so no conversion is needed.
    await prisma.razorpaySetting.create({ data: { status: razorpay, currencyName: storeCurrency, currencyRate: 1, razorpayKey: "unused", razorpaySecretKey: "unused" } });
  }
}

async function restoreSwitches() {
  await prisma.codSetting.deleteMany({});
  await prisma.razorpaySetting.deleteMany({});
  await prisma.codSetting.createMany({ data: codRows });
  await prisma.razorpaySetting.createMany({ data: razorpayRows });
}

const product = (name: string, extra: Record<string, unknown>) =>
  prisma.product.create({
    data: { name: `${token} ${name}`, slug: `${token}-${name}`, sku: `${token}-${name}`, price: 1000, qty: START_QTY, thumbImage: "/x.png", categoryId, status: true, ...extra },
  });
const stock = async () => (await prisma.product.findUniqueOrThrow({ where: { id: productId } })).qty;
const getOrder = (id: string) => prisma.order.findUniqueOrThrow({ where: { id } });
const ownOrders = () => prisma.order.findMany({ where: { orderProducts: { some: { productId } } }, select: { id: true } });
const place = (paymentMethod: "COD" | "RAZORPAY") => buyer.post("/api/order/checkout").send({ items: [{ productId, qty: 1 }], addressId, paymentMethod });
const pricing = async (extra: Record<string, unknown> = {}) =>
  (await request(app).post("/api/order/calculate-pricing").send({ items: [{ productId, qty: 1 }], ...extra })).body.data;
const setStatus = (id: string, body: object) => admin.put(`/api/admin/orders/${id}/status`).send(body);
const verify = (orderId: string, razorpayPaymentId: string) =>
  buyer.post("/api/order/payment/verify").send({
    orderId,
    razorpayOrderId: "order_unit_test_1",
    razorpayPaymentId,
    razorpaySignature: crypto.createHmac("sha256", "rzp_test_unit_secret_value").update(`order_unit_test_1|${razorpayPaymentId}`).digest("hex"),
  });

async function placeOnline() {
  await setSwitches({ razorpay: true });
  const res = await place("RAZORPAY");
  expect(res.status).toBe(201);
  return res.body.data.orderId as string;
}

/** Starts `send` while `change` is written but not committed, so the request acts on the outdated row. */
async function duringUncommitted(orderId: string, change: { paymentStatus?: "PAID"; orderStatus?: "CANCELED" }, send: () => request.Test) {
  let pending!: Promise<request.Response>;
  await prisma.$transaction(async (tx) => {
    await tx.order.update({ where: { id: orderId }, data: change });
    pending = send().then((r) => r);
    await new Promise((r) => setTimeout(r, 800));
  });
  return pending;
}

beforeAll(async () => {
  codRows = await prisma.codSetting.findMany();
  razorpayRows = await prisma.razorpaySetting.findMany();
  storeCurrency = (await prisma.generalSetting.findFirst())?.currencyName || "USD";

  buyer = request.agent(app);
  admin = request.agent(app);
  expect((await buyer.post("/api/auth/login").send({ email: "collector@gmail.com", password: "user123" })).status).toBe(200);
  expect((await admin.post("/api/auth/login").send({ email: "admin@sawariyajewels.com", password: "admin123" })).status).toBe(200);
  addressId = (await prisma.userAddress.findFirstOrThrow({ where: { user: { email: "collector@gmail.com" } } })).id;
  categoryId = (await prisma.category.findFirstOrThrow()).id;
  productId = (await product("buyable", { name: `Buyable ${token.slice(3)}`, sku: `buyable-${token.slice(3)}` })).id;
});

afterEach(async () => {
  (env as { razorpayEnabled: boolean }).razorpayEnabled = true;
  if (codRows) await restoreSwitches();
});

afterAll(async () => {
  if (productId) await prisma.order.deleteMany({ where: { id: { in: (await ownOrders()).map((o) => o.id) } } });
  await prisma.product.deleteMany({ where: { slug: { startsWith: `${token}-` } } });
  expect(await prisma.codSetting.findMany()).toEqual(codRows);
  expect(await prisma.razorpaySetting.findMany()).toEqual(razorpayRows);
  await prisma.$disconnect();
});

describe("payment switches", () => {
  it("reports the available methods with the pricing; a missing row means on", async () => {
    const report = async () => {
      const p = await pricing();
      return [p.codAvailable, p.onlinePaymentAvailable];
    };
    await setSwitches({});
    expect(await report()).toEqual([true, true]);
    await setSwitches({ cod: true, razorpay: true });
    expect(await report()).toEqual([true, true]);
    await setSwitches({ cod: false, razorpay: true });
    expect(await report()).toEqual([false, true]);
    await setSwitches({ cod: true, razorpay: false });
    expect(await report()).toEqual([true, false]);
    (env as { razorpayEnabled: boolean }).razorpayEnabled = false; // no keys on the server
    await setSwitches({ razorpay: true });
    expect(await report()).toEqual([true, false]);
  });

  it("follows the switches saved in the admin panel", async () => {
    await setSwitches({});
    expect((await admin.put("/api/admin/settings/payment-gateways").send({ gateway: "COD", settings: { status: false } })).status).toBe(200);
    expect((await pricing()).codAvailable).toBe(false);
    expect((await admin.put("/api/admin/settings/payment-gateways").send({ gateway: "RAZORPAY", settings: { status: false } })).status).toBe(200);
    expect((await pricing()).onlinePaymentAvailable).toBe(false);
  });

  it("refuses a method that is switched off and reserves nothing", async () => {
    const before = await stock();
    const orders = (await ownOrders()).length;

    await setSwitches({ cod: false, razorpay: true });
    const cod = await place("COD");
    expect(cod.status).toBe(400);
    expect(cod.body.message).toMatch(/cash on delivery is not available.*pay online/i);

    await setSwitches({ cod: true, razorpay: false });
    const online = await place("RAZORPAY");
    expect(online.status).toBe(503);
    expect(online.body.message).toMatch(/online payment is not available.*cash on delivery/i);

    await setSwitches({ cod: false, razorpay: false });
    for (const m of ["COD", "RAZORPAY"] as const) {
      const res = await place(m);
      expect(res.status).toBe(503);
      expect(res.body.message).toMatch(/no payment method is available/i);
    }
    expect(await stock()).toBe(before);
    expect((await ownOrders()).length).toBe(orders);
  });

  it("accepts the methods that are on", async () => {
    await setSwitches({ razorpay: false }); // no COD row
    expect((await place("COD")).status).toBe(201);
    await setSwitches({ cod: false, razorpay: true });
    expect((await place("RAZORPAY")).status).toBe(201);
  });

  it("still lets an order be paid after online payment is switched off", async () => {
    const id = await placeOnline();
    await setSwitches({ razorpay: false });
    const res = await verify(id, `pay_${token}_off`);
    expect(res.status).toBe(200);
    expect(res.body.data.paymentStatus).toBe("PAID");
  });
});

describe("unpaid online orders", () => {
  it("can only be cancelled by the admin until they are paid", async () => {
    const id = await placeOnline();
    const before = await stock();
    for (const s of ["PROCESSED_AND_READY_TO_SHIP", "DROPPED_OFF", "SHIPPED", "DELIVERED"]) {
      expect((await setStatus(id, { orderStatus: s })).status).toBe(409);
    }
    expect((await setStatus(id, { orderStatus: "PROCESSED_AND_READY_TO_SHIP" })).body.message).toMatch(/has not been received.*only be cancelled/i);

    // Further along the flow (an older order): still blocked
    await prisma.order.update({ where: { id }, data: { orderStatus: "PROCESSED_AND_READY_TO_SHIP" } });
    expect((await setStatus(id, { orderStatus: "SHIPPED" })).status).toBe(409);
    await prisma.order.update({ where: { id }, data: { orderStatus: "PENDING" } });

    expect((await setStatus(id, { orderStatus: "CANCELED" })).status).toBe(200);
    expect(await stock()).toBe(before + 1);
  });

  it("move normally once paid, and COD orders are not affected", async () => {
    const id = await placeOnline();
    expect((await verify(id, `pay_${token}_paid`)).status).toBe(200);
    expect((await setStatus(id, { orderStatus: "PROCESSED_AND_READY_TO_SHIP" })).status).toBe(200);
    expect((await setStatus(id, { orderStatus: "SHIPPED" })).status).toBe(200);

    await setSwitches({});
    const cod = (await place("COD")).body.data.orderId;
    expect((await setStatus(cod, { orderStatus: "PROCESSED_AND_READY_TO_SHIP" })).status).toBe(200);
  });

  it("does not cancel an order whose payment arrives at the same moment", async () => {
    const id = await placeOnline();
    const before = await stock();
    const res = await duringUncommitted(id, { paymentStatus: "PAID" }, () => setStatus(id, { orderStatus: "CANCELED" }));
    expect(res.status).toBe(409);
    expect(await getOrder(id)).toMatchObject({ orderStatus: "PENDING", paymentStatus: "PAID" });
    expect(await stock()).toBe(before);
  });

  it("does not report a payment as confirmed when the order is cancelled at the same moment", async () => {
    const id = await placeOnline();
    const res = await duringUncommitted(id, { orderStatus: "CANCELED" }, () => verify(id, `pay_${token}_late`));
    expect(res.status).toBe(409);
    expect((await getOrder(id)).paymentStatus).toBe("UNPAID");
    expect(await prisma.transaction.count({ where: { orderId: id } })).toBe(0);
  });

  it("puts stock back once when the gateway fails after the admin already cancelled", async () => {
    const before = await stock();
    await setSwitches({ razorpay: true });
    vi.mocked(createGatewayOrder).mockImplementationOnce(async ({ receipt }) => {
      const order = await prisma.order.findUniqueOrThrow({ where: { invoiceId: Number(receipt.replace("inv_", "")) } });
      expect((await setStatus(order.id, { orderStatus: "CANCELED" })).status).toBe(200);
      throw new Error("gateway down");
    });
    expect((await place("RAZORPAY")).status).toBe(500);
    expect(await stock()).toBe(before);
  });
});

describe("storefront prices", () => {
  const list = async (query: Record<string, string | number | boolean>) => {
    const res = await request(app).get("/api/storefront/products").query({ search: token, limit: 60, ...query });
    expect(res.status).toBe(200);
    return res.body.data as { products: { name: string }[]; pagination: { total: number; totalPages: number } };
  };
  const names = async (query: Record<string, string | number | boolean>) => (await list(query)).products.map((p) => p.name.replace(`${token} `, ""));

  beforeAll(async () => {
    const at = (days: number) => new Date(Date.now() + days * DAY);
    const created = (n: number) => new Date(Date.UTC(2026, 0, n));
    await product("plain300", { price: 300, createdAt: created(1) });
    await product("plain500", { price: 500, createdAt: created(2) });
    await product("offer200", { price: 900, offerPrice: 200, createdAt: created(3) }); // no dates = always on
    await product("offer400", { price: 1000, offerPrice: 400, offerStartDate: at(-1), offerEndDate: at(1), createdAt: created(4) });
    await product("expired800", { price: 800, offerPrice: 100, offerEndDate: at(-1), createdAt: created(5) });
    await product("future700", { price: 700, offerPrice: 100, offerStartDate: at(1), createdAt: created(6) });
    await product("tie500new", { price: 999, offerPrice: 500, createdAt: created(7) });
    // Same second for all three: only the id can decide
    for (const n of [1, 2, 3]) await product(`same600-${n}`, { price: 600, createdAt: created(8) });
    // Matches the search by description only
    await product("described", { name: "Other name", shortDescription: `has ${token} inside`, price: 350, createdAt: created(9) });
  });

  it("sorts by the price charged now, newest first on ties", async () => {
    const low = await names({ sort: "price_low" });
    expect(low.filter((n) => !n.startsWith("same"))).toEqual(["offer200", "plain300", "Other name", "offer400", "tie500new", "plain500", "future700", "expired800"]);
    const high = await names({ sort: "price_high" });
    expect(high.filter((n) => !n.startsWith("same"))).toEqual(["expired800", "future700", "tie500new", "plain500", "offer400", "Other name", "plain300", "offer200"]);
  });

  it("pages through every product exactly once and keeps the response shape", async () => {
    const all = await names({ sort: "price_low" });
    expect(all).toHaveLength(11);
    const paged: string[] = [];
    for (let page = 1; page <= 4; page++) {
      const { products, pagination } = await list({ sort: "price_low", limit: 3, page });
      expect(pagination).toEqual({ page, limit: 3, total: 11, totalPages: 4 });
      expect(products[0]).toHaveProperty("category.slug");
      expect(products[0]).toHaveProperty("variants");
      paged.push(...products.map((p) => p.name.replace(`${token} `, "")));
    }
    expect(paged).toEqual(all);
    expect((await list({ sort: "price_low", limit: 3, page: 5 })).products).toEqual([]);
  });

  it("filters by the price charged now, together with the search", async () => {
    expect((await names({ minPrice: 200, maxPrice: 400 })).sort()).toEqual(["Other name", "offer200", "offer400", "plain300"]);
    expect((await names({ maxPrice: 250 })).sort()).toEqual(["offer200"]); // not the expired / future offers at 100
    expect((await names({ minPrice: 700 })).sort()).toEqual(["expired800", "future700"]); // not list prices under offer
    expect((await list({ minPrice: 200, maxPrice: 400, limit: 2, sort: "price_high" })).pagination).toMatchObject({ total: 4, totalPages: 2 });
  });

  it("combines the price filter with sale", async () => {
    expect((await names({ sale: true })).sort()).toEqual(["offer200", "offer400", "tie500new"]);
    expect(await names({ sale: true, minPrice: 300, sort: "price_low" })).toEqual(["offer400", "tie500new"]);
    expect(await names({ sale: true, maxPrice: 150 })).toEqual([]);
  });
});
