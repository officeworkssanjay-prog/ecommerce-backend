import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@ecommerce/database";
import { app } from "../app";
import { priceCart } from "../services/pricing.service";

const uniq = Date.now().toString(36);
const created: string[] = [];
let admin: ReturnType<typeof request.agent>;
let buyer: ReturnType<typeof request.agent>;
let categoryId: string;
let count = 0;

const URL = "/api/admin/products";
const photo = (n: number) => `/images/figma/bestseller-${n}.png`;
const value = (name: string, extra: Record<string, unknown> = {}) => ({ name, price: 0, isDefault: false, ...extra });

const add = async (extra: Record<string, unknown> = {}) => {
  const res = await admin.post(URL).send({ name: `Option Test ${uniq} ${++count}`, categoryId, thumbImage: photo(1), qty: 5, price: 1000, ...extra });
  if (res.status === 201) created.push(res.body.data.id);
  return res;
};
const addOk = async (extra?: Record<string, unknown>) => {
  const res = await add(extra);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data;
};
const put = (id: string, body: Record<string, unknown>) => admin.put(`${URL}/${id}`).send(body);
const row = async (id: string) => (await admin.get(URL)).body.data.find((p: { id: string }) => p.id === id);
const photos = (p: any): string[] => p.imageGallery.map((g: { image: string }) => g.image);
const names = (p: any) => p.variants.map((g: any) => [g.name, g.items.map((i: any) => i.name)]);
/** A saved group in the shape the form submits. */
const input = (g: any) => ({ id: g.id, name: g.name, items: g.items.map(({ id, name, price, isDefault }: any) => ({ id, name, price, isDefault })) });

beforeAll(async () => {
  admin = request.agent(app);
  buyer = request.agent(app);
  expect((await admin.post("/api/auth/login").send({ email: "admin@sawariyajewels.com", password: "admin123" })).status).toBe(200);
  expect((await buyer.post("/api/auth/login").send({ email: "collector@gmail.com", password: "user123" })).status).toBe(200);
  categoryId = (await prisma.category.findUniqueOrThrow({ where: { slug: "necklaces" } })).id;
});

afterAll(async () => {
  await prisma.product.deleteMany({ where: { id: { in: created } } });
  await prisma.$disconnect();
});

const size = { name: "Size", items: [value("2.8"), value("2.4", { price: 50.5, isDefault: true }), value("2.6")] };
const color = { name: "Color", items: [value("Rose"), value("Gold")] };

describe("create", () => {
  it("stores photos and options in the submitted order", async () => {
    const gallery = [photo(3), photo(1), photo(2)];
    const p = await addOk({ gallery, variants: [size, color] });
    for (const product of [p, await row(p.id)]) {
      expect(photos(product)).toEqual(gallery);
      expect(names(product)).toEqual([
        ["Size", ["2.8", "2.4", "2.6"]],
        ["Color", ["Rose", "Gold"]],
      ]);
      expect(product.variants[0].items[1]).toMatchObject({ price: 50.5, isDefault: true, status: true });
    }
    const shop = (await request(app).get(`/api/storefront/products/${p.slug}`)).body.data;
    expect(photos(shop)).toEqual(gallery);
    expect(shop.variants).toHaveLength(2);
  });

  it("makes the first value the default, so the product can be priced without a choice", async () => {
    const p = await addOk({ variants: [color] });
    expect(p.variants[0].items.map((i: any) => i.isDefault)).toEqual([true, false]);
    const [line] = await priceCart(prisma, [{ productId: p.id, qty: 1 }]);
    expect(line.variants.Color.name).toBe("Rose");
  });

  it("works without photos and options, and only for admins", async () => {
    const p = await addOk();
    expect(p).toMatchObject({ imageGallery: [], variants: [] });
    expect((await request(app).put(`${URL}/${p.id}`).send({ gallery: [] })).status).toBe(401);
    expect((await buyer.put(`${URL}/${p.id}`).send({ gallery: [] })).status).toBe(403);
  });

  it("rejects invalid input with nested field errors", async () => {
    const bad = async (extra: Record<string, unknown>, field: string) => {
      const res = await add(extra);
      expect(res.status).toBe(400);
      expect(Object.keys(res.body.errors)).toContain(field);
    };
    await bad({ variants: [{ name: "Size", items: [] }] }, "variants.0.items");
    await bad({ variants: [{ name: "Size", items: [value("")] }] }, "variants.0.items.0.name");
    await bad({ variants: [{ name: "Size", items: [value("a"), value("A")] }] }, "variants.0.items");
    await bad({ variants: [{ name: "Size", items: [value("a", { isDefault: true }), value("b", { isDefault: true })] }] }, "variants.0.items");
    await bad({ variants: [color, { ...color, name: "COLOR" }] }, "variants");
    await bad({ gallery: Array(9).fill(photo(1)) }, "gallery");
    await bad({ gallery: ["javascript:alert(1)"] }, "gallery.0");
  });

  it("keeps the offer check and leaves nothing behind when options cannot be saved", async () => {
    expect((await add({ offerPrice: 2000, variants: [color] })).body.errors).toHaveProperty("offerPrice");
    const other = await addOk({ variants: [color] });
    const name = `Never Saved ${uniq}`;
    const res = await add({ name, gallery: [photo(1)], variants: [input(other.variants[0])] });
    expect(res.status).toBe(400);
    expect(await prisma.product.count({ where: { name } })).toBe(0);
  });
});

describe("update", () => {
  it("leaves photos and options alone when they are not sent", async () => {
    const p = await addOk({ gallery: [photo(2), photo(1)], variants: [size], qty: 7, productType: "NEW_ARRIVAL" });
    expect((await put(p.id, { status: false })).status).toBe(200);
    const after = await row(p.id);
    expect(after).toMatchObject({ status: false, qty: 7, slug: p.slug, productType: "NEW_ARRIVAL", imageGallery: p.imageGallery, variants: p.variants });

    const renamed = await put(p.id, { name: `Renamed ${uniq}` });
    expect(renamed.body.data).toMatchObject({ slug: p.slug, status: false, imageGallery: p.imageGallery, variants: p.variants });
  });

  it("keeps ids of retained rows, adds new ones and deletes the rest", async () => {
    const p = await addOk({ variants: [size, color] });
    const [sizes] = p.variants.map(input);
    const res = await put(p.id, {
      variants: [
        { ...sizes, name: "Bangle size", items: [{ ...sizes.items[0], price: 99, isDefault: true }, { ...sizes.items[2], name: "2.10" }, value("2.12")] },
        { name: "Finish", items: [value("Matte", { isDefault: true })] },
      ],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const after = await row(p.id);
    expect(names(after)).toEqual([
      ["Bangle size", ["2.8", "2.10", "2.12"]],
      ["Finish", ["Matte"]],
    ]);
    expect(after.variants[0].id).toBe(sizes.id);
    expect(after.variants[0].items[0]).toMatchObject({ id: sizes.items[0].id, price: 99, isDefault: true });
    expect(after.variants[0].items[1]).toMatchObject({ id: sizes.items[2].id, isDefault: false });
    expect(await prisma.productVariantItem.count({ where: { id: sizes.items[1].id } })).toBe(0);
    expect(await prisma.productVariantItem.count({ where: { productVariantId: p.variants[1].id } })).toBe(0);

    // A cart that already holds a retained value still prices.
    const [line] = await priceCart(prisma, [{ productId: p.id, qty: 1, variants: { Size: sizes.items[2].id } as any }]);
    expect(line.variants["Bangle size"].name).toBe("2.10");
  });

  it("moves the default when the default value is removed", async () => {
    const p = await addOk({ variants: [size] });
    const group = input(p.variants[0]);
    expect((await put(p.id, { variants: [{ ...group, items: [group.items[0], group.items[2]] }] })).status).toBe(200);
    const items = (await row(p.id)).variants[0].items;
    expect(items.map((i: any) => [i.name, i.isDefault])).toEqual([
      ["2.8", true],
      ["2.6", false],
    ]);
  });

  it("keeps hidden rows hidden and never makes them the default", async () => {
    const p = await addOk({ variants: [size, color] });
    const [sizes, colors] = p.variants.map(input);
    await prisma.productVariantItem.update({ where: { id: sizes.items[0].id }, data: { status: false } });
    await prisma.productVariant.update({ where: { id: colors.id }, data: { status: false } });

    const items = sizes.items.map((i: any, n: number) => ({ ...i, isDefault: n === 0 }));
    expect((await put(p.id, { variants: [{ ...sizes, items }, colors] })).status).toBe(200);
    const after = await row(p.id);
    expect(after.variants.map((g: any) => g.status)).toEqual([true, false]);
    expect(after.variants[0].items.map((i: any) => [i.name, i.status, i.isDefault])).toEqual([
      ["2.8", false, false],
      ["2.4", true, true],
      ["2.6", true, false],
    ]);
  });

  it("rejects ids of other products, other groups and repeated ids, changing nothing", async () => {
    const p = await addOk({ gallery: [photo(1)], variants: [size, color] });
    const other = await addOk({ variants: [color] });
    const [sizes, colors] = p.variants.map(input);
    const foreign = input(other.variants[0]);

    for (const [variants, field] of [
      [[foreign], "variants.0.id"],
      [[{ ...sizes, items: [foreign.items[0]] }], "variants.0.items.0.id"],
      [[sizes, { ...colors, items: [colors.items[0], { ...sizes.items[0], name: "x" }] }], "variants.1.items.1.id"],
      [[{ name: "New", items: [colors.items[0]] }], "variants.0.items.0.id"],
      [[sizes, { ...sizes, name: "Again" }], "variants.1.id"],
      [[{ ...sizes, items: [sizes.items[0], { ...sizes.items[0], name: "again" }] }], "variants.0.items.1.id"],
    ] as const) {
      const res = await put(p.id, { qty: 99, gallery: [], variants });
      expect(res.status).toBe(400);
      expect(res.body.errors).toHaveProperty([field]);
    }
    const after = await row(p.id);
    expect(after).toMatchObject({ qty: 5, imageGallery: p.imageGallery, variants: p.variants });
    expect((await row(other.id)).variants).toEqual(other.variants);
  });

  it("reorders and clears photos, drops repeats, and clears options", async () => {
    const p = await addOk({ gallery: [photo(1), photo(2), photo(3)], variants: [size] });
    await put(p.id, { gallery: [photo(3), photo(1), photo(3), photo(2)] });
    expect(photos(await row(p.id))).toEqual([photo(3), photo(1), photo(2)]);
    const times = await prisma.productImageGallery.findMany({ where: { productId: p.id } });
    expect(new Set(times.map((t) => t.createdAt.getTime())).size).toBe(3);

    const same = await row(p.id);
    await put(p.id, { gallery: photos(same) });
    expect((await row(p.id)).imageGallery).toEqual(same.imageGallery); // rows untouched

    expect((await put(p.id, { gallery: [], variants: [] })).status).toBe(200);
    expect(await row(p.id)).toMatchObject({ imageGallery: [], variants: [] });
  });

  it("returns 404 for a missing product and still deletes products that have options", async () => {
    expect((await put("00000000-0000-4000-8000-000000000000", { variants: [] })).status).toBe(404);
    const p = await addOk({ gallery: [photo(1)], variants: [size] });
    expect((await admin.delete(`${URL}/${p.id}`)).status).toBe(200);
    expect(await prisma.productVariant.count({ where: { productId: p.id } })).toBe(0);
    expect(await prisma.productImageGallery.count({ where: { productId: p.id } })).toBe(0);
  });
});
