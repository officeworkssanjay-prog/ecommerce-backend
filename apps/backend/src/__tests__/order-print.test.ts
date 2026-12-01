import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@ecommerce/database";
import { app } from "../app";

let admin: ReturnType<typeof request.agent>;
let buyer: ReturnType<typeof request.agent>;
let productId: string;
let settings: Awaited<ReturnType<typeof prisma.generalSetting.findFirstOrThrow>>;
const orders: string[] = [];

const PRINT = "/api/admin/orders/print";
const ship = (id: string, body: Record<string, unknown>) => admin.put(`/api/admin/orders/${id}/shipment`).send(body);
const MISSING = "00000000-0000-4000-8000-000000000000";

async function makeOrder(userId: string, orderStatus: "PENDING" | "CANCELED") {
  const order = await prisma.order.create({
    data: {
      invoiceId: Math.floor(100000000 + Math.random() * 900000000),
      userId,
      subTotal: 100,
      amount: 100,
      productQty: 1,
      paymentMethod: "COD",
      orderStatus,
      orderAddress: { name: "Print Test", state: "Rajasthan" },
      shippingMethod: { name: "Standard", cost: 0 },
      orderProducts: { create: { productId, productName: "Print test item", unitPrice: 100, qty: 1 } },
    },
  });
  orders.push(order.id);
  return order.id;
}

beforeAll(async () => {
  admin = request.agent(app);
  buyer = request.agent(app);
  expect((await admin.post("/api/auth/login").send({ email: "admin@sawariyajewels.com", password: "admin123" })).status).toBe(200);
  expect((await buyer.post("/api/auth/login").send({ email: "collector@gmail.com", password: "user123" })).status).toBe(200);
  productId = (await prisma.product.findFirstOrThrow({ where: { sku: { not: null } } })).id;
  settings = await prisma.generalSetting.findFirstOrThrow();
  const user = await prisma.user.findUniqueOrThrow({ where: { email: "collector@gmail.com" } });
  await makeOrder(user.id, "PENDING");
  await makeOrder(user.id, "CANCELED");
});

afterAll(async () => {
  await prisma.order.deleteMany({ where: { id: { in: orders } } });
  const { id, createdAt: _c, updatedAt: _u, ...data } = settings;
  await prisma.generalSetting.update({ where: { id }, data });
  await prisma.$disconnect();
});

describe("printing orders", () => {
  it("is for admins only", async () => {
    const url = `${PRINT}?ids=${orders[0]}`;
    expect((await request(app).get(url)).status).toBe(401);
    expect((await buyer.get(url)).status).toBe(403);
    expect((await buyer.put(`/api/admin/orders/${orders[0]}/shipment`).send({})).status).toBe(403);
  });

  it("returns the orders in the requested order with the seller", async () => {
    const res = await admin.get(`${PRINT}?ids=${orders[1]},${orders[0]},${orders[1]},${MISSING}`);
    expect(res.status).toBe(200);
    expect(res.body.data.orders.map((o: { id: string }) => o.id)).toEqual([orders[1], orders[0]]);
    expect(res.body.data.orders[0].orderProducts[0].product.sku).toBeTruthy();
    expect(res.body.data.seller.siteName).toBe(settings.siteName);
  });

  it("rejects missing, malformed and too many ids", async () => {
    expect((await admin.get(PRINT)).status).toBe(400);
    expect((await admin.get(`${PRINT}?ids=abc`)).status).toBe(400);
    const many = Array.from({ length: 51 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    expect((await admin.get(`${PRINT}?ids=${many.join(",")}`)).status).toBe(400);
  });
});

describe("courier details", () => {
  it("saves, normalises and clears them", async () => {
    const res = await ship(orders[0], { courierName: " Delhivery ", trackingNumber: "awb-12345" });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ courierName: "Delhivery", trackingNumber: "AWB-12345" });
    expect((await ship(orders[0], { courierName: "", trackingNumber: "" })).body.data).toMatchObject({ courierName: null, trackingNumber: null });
  });

  it("rejects bad input, unknown and cancelled orders", async () => {
    expect((await ship(orders[0], { courierName: "X", trackingNumber: "नंबर" })).status).toBe(400);
    expect((await ship(MISSING, { courierName: null, trackingNumber: null })).status).toBe(404);
    expect((await ship(orders[1], { courierName: "X", trackingNumber: "AB1234" })).status).toBe(409);
  });
});

describe("GST settings", () => {
  const save = (extra: Record<string, unknown>) =>
    admin.put("/api/admin/settings/general").send({
      siteName: settings.siteName,
      currencyName: settings.currencyName,
      currencyIcon: settings.currencyIcon,
      timeZone: settings.timeZone,
      prepaidDiscountPercent: Number(settings.prepaidDiscountPercent),
      codFee: Number(settings.codFee),
      giftWrapFee: Number(settings.giftWrapFee),
      ...extra,
    });

  it("saves valid details, keeps them when omitted and rejects a bad GSTIN", async () => {
    expect((await save({ gstin: "08abcde1234f1z5", gstPercent: 3, hsnCode: "7117", legalName: "Test Co" })).status).toBe(200);
    expect((await save({})).status).toBe(200);
    expect((await prisma.generalSetting.findFirstOrThrow())).toMatchObject({ gstin: "08ABCDE1234F1Z5", hsnCode: "7117", legalName: "Test Co" });
    expect((await save({ gstin: "123" })).status).toBe(400);
  });
});
