import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@ecommerce/database";
import { app } from "../app";

const uniq = Date.now().toString(36);
const created: string[] = [];
let admin: ReturnType<typeof request.agent>;
let buyer: ReturnType<typeof request.agent>;
let originalFooter: Awaited<ReturnType<typeof prisma.footerSetting.findUnique>>;

const URL = "/api/admin/menu-items";
const nav = async () => (await request(app).get("/api/storefront/navigation")).body.data;
const add = async (body: Record<string, unknown>) => {
  const res = await admin.post(URL).send(body);
  if (res.status === 201) created.push(res.body.data.id);
  return res;
};

beforeAll(async () => {
  admin = request.agent(app);
  buyer = request.agent(app);
  expect((await admin.post("/api/auth/login").send({ email: "admin@sawariyajewels.com", password: "admin123" })).status).toBe(200);
  expect((await buyer.post("/api/auth/login").send({ email: "collector@gmail.com", password: "user123" })).status).toBe(200);
  originalFooter = await prisma.footerSetting.findUnique({ where: { id: "main" } });
});

afterAll(async () => {
  await prisma.menuItem.deleteMany({ where: { parentId: { in: created } } });
  await prisma.menuItem.deleteMany({ where: { id: { in: created } } });
  if (originalFooter) await prisma.footerSetting.update({ where: { id: "main" }, data: originalFooter });
  else await prisma.footerSetting.deleteMany({ where: { id: "main" } });
  await prisma.$disconnect();
});

describe("access", () => {
  it("only lets admins edit menus and the footer", async () => {
    for (const [method, url] of [
      ["post", URL],
      ["put", "/api/admin/footer"],
    ] as const) {
      expect((await request(app)[method](url).send({})).status).toBe(401);
      expect((await buyer[method](url).send({})).status).toBe(403);
    }
  });
});

describe("menu items", () => {
  it("adds, renames, orders, disables and deletes a header link", async () => {
    const label = `First ${uniq}`;
    const res = await add({ location: "HEADER", label, url: "/products?category=rings", serial: 0 });
    expect(res.status).toBe(201);
    const id = res.body.data.id;
    expect((await nav()).header[0]).toMatchObject({ id, label, url: "/products?category=rings" });

    expect((await admin.put(`${URL}/${id}`).send({ label: `Renamed ${uniq}`, serial: 999 })).status).toBe(200);
    expect((await nav()).header.at(-1)).toMatchObject({ id, label: `Renamed ${uniq}` });

    await admin.put(`${URL}/${id}`).send({ status: false });
    expect((await nav()).header.some((i: { id: string }) => i.id === id)).toBe(false);

    expect((await admin.delete(`${URL}/${id}`)).status).toBe(200);
  });

  it("rejects missing, unsafe and protocol-relative links", async () => {
    for (const url of [undefined, "", "javascript:alert(1)", "//evil.example", "products"]) {
      expect((await add({ location: "HEADER", label: "Bad", url })).status).toBe(400);
    }
    expect((await add({ location: "HEADER", label: "", url: "/" })).status).toBe(400);
  });

  it("keeps menus two levels deep, inside one location, and never under themselves", async () => {
    const top = (await add({ location: "HEADER", label: `Top ${uniq}`, url: "/products" })).body.data;
    const child = (await add({ location: "HEADER", label: "Child", url: "/about", parentId: top.id })).body.data;
    const other = (await add({ location: "HEADER", label: "Other", url: "/faqs" })).body.data;

    expect((await add({ location: "HEADER", label: "Deep", url: "/a", parentId: child.id })).status).toBe(400);
    expect((await add({ location: "FOOTER", label: "Wrong menu", url: "/a", parentId: top.id })).status).toBe(400);
    expect((await admin.put(`${URL}/${top.id}`).send({ parentId: top.id })).status).toBe(400);
    expect((await admin.put(`${URL}/${top.id}`).send({ parentId: other.id })).status).toBe(400); // has links under it
    expect((await nav()).header.find((i: { id: string }) => i.id === top.id).children).toHaveLength(1);

    expect((await admin.delete(`${URL}/${top.id}`)).status).toBe(409);
    expect((await admin.delete(`${URL}/${child.id}`)).status).toBe(200);
    expect((await admin.delete(`${URL}/${top.id}`)).status).toBe(200);
  });

  it("treats top-level footer items as column headings", async () => {
    const col = await add({ location: "FOOTER", label: `Column ${uniq}`, url: "/ignored" });
    expect(col.status).toBe(201);
    expect(col.body.data.url).toBeNull();
    expect((await add({ location: "FOOTER", label: "No link", parentId: col.body.data.id })).status).toBe(400);
    expect((await add({ location: "FOOTER", label: "Link", url: "https://example.com", parentId: col.body.data.id })).status).toBe(201);
    const found = (await nav()).footer.columns.find((c: { id: string }) => c.id === col.body.data.id);
    expect(found.children).toMatchObject([{ label: "Link", url: "https://example.com" }]);
  });
});

describe("footer content", () => {
  it("saves texts, hides blank socials and splits payment methods", async () => {
    const res = await admin.put("/api/admin/footer").send({ brandName: `Brand ${uniq}`, tagline: "Hi", instagramUrl: "", paymentMethods: "UPI,  VISA, ," });
    expect(res.status).toBe(200);
    expect((await nav()).footer.settings).toMatchObject({ brandName: `Brand ${uniq}`, tagline: "Hi", instagramUrl: null, paymentMethods: ["UPI", "VISA"] });
  });

  it("rejects unsafe social links", async () => {
    expect((await admin.put("/api/admin/footer").send({ brandName: "Brand", paymentMethods: [], facebookUrl: "javascript:alert(1)" })).status).toBe(400);
  });
});
