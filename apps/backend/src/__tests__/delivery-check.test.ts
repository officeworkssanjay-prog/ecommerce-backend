import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@ecommerce/database";
import { app } from "../app";
import { checkPincode } from "../services/pincode.service";

/** Pincode checks with Shiprocket (fake), the store's own list as override, and the fallback when Shiprocket is down. */
const BASE = "https://shiprocket.unit.test/v1/external";
// Pincodes in the 99xxxx range are not used by India Post, so they are never on the store's own list.
let next = 990000 + (Date.now() % 9000);
const used: string[] = [];
const pin = () => {
  const p = String(next++);
  used.push(p);
  return p;
};

let admin: ReturnType<typeof request.agent>;
let savedSettings: Awaited<ReturnType<typeof prisma.shippingSetting.findUnique>>;
let answer: (cod: boolean, pincode: string) => { status: number; json: unknown };
let serviceabilityCalls = 0;

const couriers = (list: { id: number; days: string }[]) => ({ status: 200, json: { data: { available_courier_companies: list.map((c) => ({ courier_company_id: c.id, courier_name: `C${c.id}`, rate: 50, estimated_delivery_days: c.days, cod: 1 })) } } });

const fakeFetch = vi.fn(async (input: string | URL | Request) => {
  const url = new URL(String(input));
  if (!url.href.startsWith(BASE)) throw new Error(`Unexpected outgoing call to ${url.href}`);
  if (url.pathname.endsWith("/auth/login")) return new Response(JSON.stringify({ token: "tok-pin" }), { status: 200 });
  serviceabilityCalls++;
  const r = answer(url.searchParams.get("cod") === "1", url.searchParams.get("delivery_postcode")!);
  return new Response(JSON.stringify(r.json), { status: r.status });
});

const check = async (p: string) => (await request(app).get(`/api/storefront/pincode/${p}`)).body.data;
const settings = (extra: Record<string, unknown>) =>
  admin.put("/api/admin/shipping/settings").send({
    provider: "SHIPROCKET",
    pickupLocation: "Primary",
    pickupPincode: "302017",
    defaultWeightGrams: 200,
    packagingWeightGrams: 100,
    defaultLengthCm: 15,
    defaultBreadthCm: 12,
    defaultHeightCm: 6,
    autoShipOnReady: false,
    checkServiceability: true,
    ...extra,
  });

beforeAll(async () => {
  admin = request.agent(app);
  expect((await admin.post("/api/auth/login").send({ email: "admin@sawariyajewels.com", password: "admin123" })).status).toBe(200);
  savedSettings = await prisma.shippingSetting.findUnique({ where: { id: "main" } });
  vi.stubGlobal("fetch", fakeFetch);
  expect((await settings({})).status).toBe(200);
});

beforeEach(() => {
  serviceabilityCalls = 0;
  vi.stubGlobal("fetch", fakeFetch);
  answer = (cod) => (cod ? couriers([{ id: 1, days: "4" }]) : couriers([{ id: 1, days: "4" }, { id: 2, days: "2.5" }]));
});
afterEach(() => vi.unstubAllGlobals());

afterAll(async () => {
  await prisma.pincodeServiceability.deleteMany({ where: { pincode: { in: used } } });
  await prisma.serviceablePincode.deleteMany({ where: { pincode: { in: used } } });
  if (savedSettings) {
    const { updatedAt: _u, ...data } = savedSettings;
    await prisma.shippingSetting.upsert({ where: { id: "main" }, create: data, update: data });
  } else {
    await prisma.shippingSetting.deleteMany({ where: { id: "main" } });
  }
  await prisma.$disconnect();
});

describe("pincode check with Shiprocket", () => {
  it("asks Shiprocket for prepaid and COD, takes the fastest delivery, and remembers the answer", async () => {
    const p = pin();
    const first = await check(p);
    expect(first).toEqual({ configured: true, serviceable: true, codAvailable: true, deliveryDays: 3, city: null, state: null, source: "courier" });
    expect(serviceabilityCalls).toBe(2);
    expect(await check(p)).toEqual(first);
    expect(serviceabilityCalls).toBe(2);
    expect(await prisma.pincodeServiceability.findUnique({ where: { pincode: p } })).toMatchObject({ prepaid: true, cod: true, deliveryDays: 3 });
  });

  it("says when cash on delivery is not offered, or nobody delivers", async () => {
    answer = (cod) => (cod ? { status: 404, json: { message: "No courier serviceable" } } : couriers([{ id: 1, days: "6" }]));
    const p = pin();
    expect(await check(p)).toMatchObject({ serviceable: true, codAvailable: false, deliveryDays: 6, source: "courier" });
    answer = () => ({ status: 200, json: { data: { available_courier_companies: [] } } });
    expect(await check(pin())).toMatchObject({ serviceable: false, codAvailable: false, deliveryDays: null });
  });

  it("falls back to the store's own rules when Shiprocket cannot be asked", async () => {
    answer = () => ({ status: 500, json: { message: "Internal error" } });
    const p = pin();
    const own = await checkPincode(prisma, p);
    expect(await check(p)).toEqual({ ...own, source: own.configured ? "store" : "none" });
    expect(await prisma.pincodeServiceability.findUnique({ where: { pincode: p } })).toBeNull();
  });

  it("lets the store's list override Shiprocket: listed pincodes use the list, switched-off ones are blocked", async () => {
    const listed = pin();
    await prisma.serviceablePincode.create({ data: { pincode: listed, deliveryDays: 9, codAvailable: false, status: true } });
    expect(await check(listed)).toMatchObject({ serviceable: true, codAvailable: false, deliveryDays: 9, source: "store" });
    const blocked = pin();
    await prisma.serviceablePincode.create({ data: { pincode: blocked, status: false } });
    expect(await check(blocked)).toMatchObject({ serviceable: false, source: "store" });
    expect(serviceabilityCalls).toBe(0);
  });

  it("is not used while switched off", async () => {
    expect((await settings({ checkServiceability: false })).status).toBe(200);
    const p = pin();
    expect((await check(p)).source).not.toBe("courier");
    expect(serviceabilityCalls).toBe(0);
    expect((await settings({})).status).toBe(200);
  });
});

describe("checkout uses the courier's answer", () => {
  it("refuses cash on delivery where the courier cannot collect it", async () => {
    answer = (cod) => (cod ? { status: 200, json: { data: { available_courier_companies: [] } } } : couriers([{ id: 1, days: "5" }]));
    const buyer = request.agent(app);
    expect((await buyer.post("/api/auth/login").send({ email: "collector@gmail.com", password: "user123" })).status).toBe(200);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "collector@gmail.com" } });
    const p = pin();
    const address = await prisma.userAddress.create({
      data: { userId: user.id, name: "Pin Test", email: user.email, phone: "+91 90000 00000", country: "India", state: "RJ", city: "Jaipur", zipCode: p, address: "1 Pin Street" },
    });
    try {
      const product = await prisma.product.findFirstOrThrow({ where: { status: true, qty: { gt: 5 }, variants: { none: {} } } });
      const res = await buyer.post("/api/order/checkout").send({ items: [{ productId: product.id, qty: 1 }], addressId: address.id, paymentMethod: "COD" });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/Cash on delivery is not available/);
    } finally {
      await prisma.userAddress.delete({ where: { id: address.id } });
    }
  });
});
