import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@ecommerce/database";
import { app } from "../app";
import { editDistance } from "../services/search.service";

const uniq = `xtra${Date.now().toString(36)}`;
let admin: ReturnType<typeof request.agent>;
let buyer: ReturnType<typeof request.agent>;
let productId: string;
let otherId: string;
let saleId: string;
let saleItemId: string;
let blogCategoryId: string;
let blog: { id: string; slug: string };
const adKey = `test_${uniq}`;

const listed = async (query: Record<string, string | number | boolean>) => (await request(app).get("/api/storefront/products").query({ limit: 60, ...query })).body.data;
const idsOf = async (query: Record<string, string | number | boolean>) => (await listed(query)).products.map((p: { id: string }) => p.id);
const unitPrice = async () => (await request(app).post("/api/order/calculate-pricing").send({ items: [{ productId, qty: 2 }] })).body.data.items[0].unitPrice;

beforeAll(async () => {
  admin = request.agent(app);
  buyer = request.agent(app);
  expect((await admin.post("/api/auth/login").send({ email: "admin@sawariyajewels.com", password: "admin123" })).status).toBe(200);
  expect((await buyer.post("/api/auth/login").send({ email: "collector@gmail.com", password: "user123" })).status).toBe(200);
  const categoryId = (await prisma.category.findFirstOrThrow({ where: { status: true } })).id;
  const make = (name: string, extra = {}) =>
    prisma.product.create({ data: { name: `${uniq} ${name}`, slug: `${uniq}-${name.toLowerCase()}`, sku: `${uniq}-${name}`, price: 1000, qty: 5, thumbImage: "/x.png", categoryId, ...extra } });
  productId = (await make("Zumkari", { offerPrice: 900 })).id;
  otherId = (await make("Plain", { price: 500 })).id;
  saleId = (await prisma.flashSale.create({ data: { endDate: new Date(Date.now() + 3600_000) } })).id;
  blogCategoryId = (await prisma.blogCategory.create({ data: { name: uniq, slug: uniq } })).id;
  blog = await prisma.blog.create({ data: { title: uniq, slug: uniq, image: "/x.png", description: "text", categoryId: blogCategoryId, status: true } });
});

afterAll(async () => {
  await prisma.flashSale.deleteMany({ where: { id: saleId } });
  if (blog) {
    await prisma.blogComment.deleteMany({ where: { blogId: blog.id } });
    await prisma.blog.deleteMany({ where: { id: blog.id } });
  }
  await prisma.blogCategory.deleteMany({ where: { slug: uniq } });
  await prisma.advertisement.deleteMany({ where: { key: adKey } });
  await prisma.product.deleteMany({ where: { slug: { startsWith: `${uniq}-` } } });
  await prisma.$disconnect();
});

describe("flash sale price", () => {
  const save = (body: Record<string, unknown>) => admin.put(`/api/admin/flash-sale/products/${saleItemId}`).send(body);

  it("must be lower than the regular price", async () => {
    const bad = await admin.post("/api/admin/flash-sale/products").send({ flashSaleId: saleId, productId, salePrice: 1000 });
    expect(bad.status).toBe(400);
    expect(bad.body.errors.salePrice).toBeTruthy();
    const ok = await admin.post("/api/admin/flash-sale/products").send({ flashSaleId: saleId, productId, salePrice: 250 });
    expect(ok.status).toBe(201);
    saleItemId = ok.body.data.id;
    expect((await save({ salePrice: 0 })).status).toBe(400);
    expect((await buyer.put(`/api/admin/flash-sale/products/${saleItemId}`).send({ salePrice: 1 })).status).toBe(403);
  });

  it("is shown, charged, filtered and sorted by", async () => {
    expect(await unitPrice()).toBe(250);
    expect((await request(app).get(`/api/storefront/products/${uniq}-zumkari`)).body.data.offerPrice).toBe(250);
    expect(await idsOf({ search: uniq, sort: "price_low" })).toEqual([productId, otherId]);
    expect(await idsOf({ search: uniq, maxPrice: 300 })).toEqual([productId]);
    expect(await idsOf({ search: uniq, minPrice: 800 })).toEqual([]);
    expect(await idsOf({ search: uniq, sale: true })).toEqual([productId]);
  });

  it("never raises a price, and stops with the sale or when cleared", async () => {
    expect((await save({ salePrice: 950 })).status).toBe(200);
    expect(await unitPrice()).toBe(900); // the offer on the product itself is cheaper
    await save({ salePrice: 250 });
    await prisma.flashSale.update({ where: { id: saleId }, data: { endDate: new Date(Date.now() - 1000) } });
    expect(await unitPrice()).toBe(900);
    await prisma.flashSale.update({ where: { id: saleId }, data: { endDate: new Date(Date.now() + 3600_000) } });
    expect(await unitPrice()).toBe(250);
    expect((await save({ salePrice: "" })).status).toBe(200);
    expect(await unitPrice()).toBe(900);
  });
});

describe("search", () => {
  it("looks in SKU and needs every word", async () => {
    expect(await idsOf({ search: `${uniq}-plain` })).toEqual([otherId]);
    expect(await idsOf({ search: `plain ${uniq}` })).toEqual([otherId]);
  });

  it("corrects spelling only when nothing matches", async () => {
    const fixed = await listed({ search: "zumkrai" });
    expect(fixed.correctedSearch).toBe("zumkari");
    expect(fixed.products.map((p: { id: string }) => p.id)).toEqual([productId]);
    expect((await listed({ search: "zumkari" })).correctedSearch).toBeNull();
    expect(await listed({ search: "qqqqwwwwzzzz" })).toMatchObject({ products: [], correctedSearch: null });
  });

  it("measures typing mistakes", () => {
    expect(editDistance("bangel", "bangle")).toBe(1);
    expect(editDistance("ring", "ring")).toBe(0);
    expect(editDistance("", "abc")).toBe(3);
  });
});

describe("blog comments", () => {
  it("appear only after approval", async () => {
    const res = await buyer.post(`/api/storefront/blogs/${blog.id}/comments`).send({ comment: "Lovely article" });
    expect(res.status).toBe(201);
    const shown = async () => (await request(app).get(`/api/storefront/blogs/${uniq}`)).body.data.comments.length;
    expect(await shown()).toBe(0);
    await admin.put(`/api/admin/blog-comments/${res.body.data.id}/status`).send({ status: true });
    expect(await shown()).toBe(1);
  });
});

describe("banners", () => {
  it("are public only while they have an image and are switched on", async () => {
    const put = (value: Record<string, unknown>) => admin.put("/api/admin/advertisements").send({ key: adKey, value });
    const seen = async () => (await request(app).get("/api/storefront/advertisements")).body.data.some((a: { key: string }) => a.key === adKey);
    await put({ banner: "/uploads/x.png", url: "/products", status: true });
    expect(await seen()).toBe(true);
    await put({ banner: "/uploads/x.png", status: false });
    expect(await seen()).toBe(false);
    await put({ banner: null, status: true });
    expect(await seen()).toBe(false);
  });
});

describe("admin lists", () => {
  it("search and page, and stay unpaged without a page", async () => {
    const paged = (await admin.get("/api/admin/products").query({ q: uniq, page: 1 })).body;
    expect(paged.data).toHaveLength(2);
    expect(paged.pagination).toMatchObject({ page: 1, total: 2, totalPages: 1 });
    expect((await admin.get("/api/admin/products").query({ q: uniq, page: 9 })).body.pagination.page).toBe(1);
    expect((await admin.get("/api/admin/products")).body.pagination).toBeUndefined();
    expect((await admin.get("/api/admin/users").query({ q: "COLLECTOR@", page: 1 })).body.data[0].email).toBe("collector@gmail.com");
    for (const q of ["#123456", "999999999999", "Priya", "+91 98", "%"]) expect((await admin.get("/api/admin/orders").query({ q, page: 1 })).status).toBe(200);
    expect((await admin.get("/api/admin/orders").query({ page: 0 })).status).toBe(400);
  });
});
