import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@ecommerce/database";
import { app } from "../app";

const uniq = `stk${Date.now().toString(36)}`;
let admin: ReturnType<typeof request.agent>;
let buyer: ReturnType<typeof request.agent>;
let categoryId: string;
let addressId: string;
let savedContent: Awaited<ReturnType<typeof prisma.storeContent.findUnique>>;
const products: string[] = [];
const orders: string[] = [];

const value = (name: string, stock?: number | null | "") => ({ name, price: 0, isDefault: false, stock });
const create = (variants: unknown[], extra = {}) =>
  admin.post("/api/admin/products").send({ name: `${uniq} ${products.length}`, categoryId, thumbImage: "/images/x.png", qty: 50, price: 1000, variants, ...extra });
async function product(variants: unknown[]) {
  const res = await create(variants);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  products.push(res.body.data.id);
  return res.body.data;
}
const load = (id: string) => prisma.product.findUniqueOrThrow({ where: { id }, include: { variants: { include: { items: { orderBy: { createdAt: "asc" } } } } } });
const stocks = async (id: string) => (await load(id)).variants.flatMap((v) => v.items.map((i) => i.stock));
const buy = async (productId: string, optionId: string, qty: number) => {
  const res = await buyer.post("/api/order/checkout").send({ items: [{ productId, qty, variants: { Size: optionId } }], addressId, paymentMethod: "COD" });
  if (res.status === 201) orders.push(res.body.data.orderId);
  return res;
};

beforeAll(async () => {
  admin = request.agent(app);
  buyer = request.agent(app);
  expect((await admin.post("/api/auth/login").send({ email: "admin@sawariyajewels.com", password: "admin123" })).status).toBe(200);
  expect((await buyer.post("/api/auth/login").send({ email: "collector@gmail.com", password: "user123" })).status).toBe(200);
  categoryId = (await prisma.category.findFirstOrThrow({ where: { status: true } })).id;
  addressId = (await prisma.userAddress.findFirstOrThrow({ where: { user: { email: "collector@gmail.com" } } })).id;
  savedContent = await prisma.storeContent.findUnique({ where: { id: "main" } });
});

afterAll(async () => {
  await prisma.order.deleteMany({ where: { id: { in: orders } } });
  await prisma.product.deleteMany({ where: { id: { in: products } } });
  if (savedContent) await prisma.storeContent.update({ where: { id: "main" }, data: { data: savedContent.data as object } });
  else await prisma.storeContent.deleteMany({});
  await prisma.$disconnect();
});

describe("stock per option value", () => {
  it("makes the product stock the total of its values", async () => {
    const p = await product([{ name: "Size", items: [value("2.4", 2), value("2.6", 3)] }]);
    expect((await load(p.id)).qty).toBe(5);
    await admin.put(`/api/admin/products/${p.id}`).send({ qty: 99 });
    expect((await load(p.id)).qty).toBe(5);
  });

  it("is optional, all or nothing, and for one option only", async () => {
    const plain = await product([{ name: "Size", items: [value("2.4"), value("2.6", "")] }]);
    expect((await load(plain.id)).qty).toBe(50);
    expect(await stocks(plain.id)).toEqual([null, null]);
    const partial = await create([{ name: "Size", items: [value("2.4", 1), value("2.6", null)] }]);
    expect(partial.status).toBe(400);
    expect(partial.body.errors["variants.0.items.1.stock"]).toBeTruthy();
    expect((await create([{ name: "Size", items: [value("2.4", 1)] }, { name: "Colour", items: [value("Gold", 1)] }])).status).toBe(400);
    expect((await create([{ name: "Size", items: [value("2.4", -1)] }])).status).toBe(400);
  });

  it("is reserved by orders, refused when short and returned on cancel", async () => {
    const p = await product([{ name: "Size", items: [value("2.4", 2), value("2.6", 3)] }]);
    const [small, big] = p.variants[0].items;
    expect((await buy(p.id, small.id, 3)).status).toBe(409);
    const ok = await buy(p.id, small.id, 2);
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    expect(await stocks(p.id)).toEqual([0, 3]);
    expect((await load(p.id)).qty).toBe(3);
    const none = await buy(p.id, small.id, 1);
    expect(none.status).toBe(409);
    expect(none.body.message).toMatch(/2\.4.*out of stock/);
    expect((await buy(p.id, big.id, 1)).status).toBe(201);
    expect((await buyer.post(`/api/order/${ok.body.data.orderId}/cancel`)).status).toBe(200);
    expect(await stocks(p.id)).toEqual([2, 2]);
    expect((await load(p.id)).qty).toBe(4);
  });

  it("is never oversold by simultaneous orders", async () => {
    const p = await product([{ name: "Size", items: [value("2.4", 1), value("2.6", 9)] }]);
    const id = p.variants[0].items[0].id;
    const results = await Promise.all([1, 2, 3].map(() => buy(p.id, id, 1)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await stocks(p.id)).toEqual([0, 9]);
    expect((await load(p.id)).qty).toBe(9);
  });

  it("is kept when the form leaves it out, and hides sold-out sizes from the size filter", async () => {
    const p = await product([{ name: "Size", items: [value(`${uniq}S`, 0), value(`${uniq}L`, 4)] }]);
    const [a, b] = p.variants[0].items;
    const res = await admin.put(`/api/admin/products/${p.id}`).send({
      variants: [{ id: p.variants[0].id, name: "Size", items: [a, b].map(({ id, name }: { id: string; name: string }) => ({ id, name, price: 25, isDefault: false })) }],
    });
    expect(res.status).toBe(200);
    expect(await stocks(p.id)).toEqual([0, 4]);
    const total = async (size: string) => (await request(app).get("/api/storefront/products").query({ size })).body.data.pagination.total;
    expect(await total(`${uniq}S`)).toBe(0);
    expect(await total(`${uniq}L`)).toBe(1);
  });
});

describe("store content", () => {
  const save = (body: Record<string, unknown>) => admin.put("/api/admin/content").send(body);
  const shown = async () => (await request(app).get("/api/storefront/content")).body.data;

  it("is edited by admins only", async () => {
    expect((await request(app).put("/api/admin/content").send({ announcement: { text: "x" } })).status).toBe(401);
    expect((await buyer.put("/api/admin/content").send({ announcement: { text: "x" } })).status).toBe(403);
  });

  it("saves one section without touching the others", async () => {
    const before = (await shown()).content;
    const [one, two] = await Promise.all([save({ announcement: { text: `Hello ${uniq}` } }), save({ contact: { address: "Somewhere", hours: "9 to 5" } })]);
    expect([one.status, two.status]).toEqual([200, 200]);
    const after = (await shown()).content;
    expect(after.announcement.text).toBe(`Hello ${uniq}`);
    expect(after.contact).toEqual({ address: "Somewhere", hours: "9 to 5" });
    expect(after.faqs).toEqual(before.faqs);
  });

  it("validates sections and rejects unknown ones", async () => {
    expect((await save({})).status).toBe(400);
    expect((await save({ nope: {} })).status).toBe(400);
    expect((await save({ testimonials: { items: [{ name: "", quote: "x" }] } })).status).toBe(400);
    expect((await save({ instagram: { items: [{ image: "javascript:alert(1)" }] } })).status).toBe(400);
  });

  it("falls back to defaults for a damaged section and shares only public details", async () => {
    await prisma.storeContent.upsert({ where: { id: "main" }, create: { data: { faqs: 5 } }, update: { data: { faqs: 5 } } });
    const data = await shown();
    expect(data.content.faqs.items.length).toBeGreaterThan(0);
    expect(Object.keys(data.contact).sort()).toEqual(["email", "instagramUrl", "mapUrl", "phone"]);
  });
});
