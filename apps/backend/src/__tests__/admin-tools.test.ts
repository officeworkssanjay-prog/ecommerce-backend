import type { Server } from "http";
import type { AddressInfo } from "net";
import { randomUUID } from "crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma, Prisma } from "@ecommerce/database";
import { app } from "../app";
import { parseCsv } from "../utils/csv";

/**
 * Admin tools: bulk order status, bulk product CSV, new-order polling and the activity log.
 * All fixtures carry `uniq`, counts are taken on those fixtures only, and cleanup deletes by id.
 */
const uniq = Date.now().toString(36);
const BOM = String.fromCharCode(0xfeff);
const REPLACEMENT = String.fromCharCode(0xfffd);
let admin: ReturnType<typeof request.agent>;
let buyer: ReturnType<typeof request.agent>;
let adminUser: { id: string; name: string };
let server: Server;
let baseUrl = "";
let adminToken = "";
let tz = "Asia/Kolkata";

const orderIds: string[] = [];
const productIds: string[] = [];
const brandIds: string[] = [];
const userIds: string[] = [];
const auditIds: string[] = [];
let categoryId = "";
let customerId = "";

type P = { id: string; sku: string; name: string };
const products: Record<string, P> = {};

let invoice = 1_700_000_000 + (Date.now() % 50_000_000);

async function addProduct(key: string, data: { price: number; offerPrice?: number | null; qty: number; status?: boolean }) {
  const sku = `AT-${uniq}-${key}`;
  const p = await prisma.product.create({
    data: {
      categoryId,
      name: `AT ${key} ${uniq}`,
      slug: `at-${uniq}-${key}`.toLowerCase(),
      thumbImage: "/images/figma/bestseller-1.png",
      sku,
      price: new Prisma.Decimal(data.price),
      offerPrice: data.offerPrice == null ? null : new Prisma.Decimal(data.offerPrice),
      qty: data.qty,
      status: data.status ?? true,
    },
  });
  productIds.push(p.id);
  products[key] = { id: p.id, sku, name: p.name };
  return p;
}

type OrderSpec = { status?: string; method?: "COD" | "RAZORPAY"; paid?: boolean; lines?: { productId: string; qty: number }[]; createdAt?: Date; amount?: number; name?: string };
async function addOrder(s: OrderSpec = {}) {
  const amount = s.amount ?? 1299;
  const order = await prisma.order.create({
    data: {
      invoiceId: invoice++,
      userId: customerId,
      subTotal: new Prisma.Decimal(amount),
      amount: new Prisma.Decimal(amount),
      productQty: s.lines?.reduce((n, l) => n + l.qty, 0) ?? 1,
      paymentMethod: s.method ?? "COD",
      paymentStatus: s.paid ? "PAID" : "UNPAID",
      orderStatus: (s.status ?? "PENDING") as never,
      orderAddress: { name: s.name ?? `Asha ${uniq}`, state: "Rajasthan", city: "Jaipur", zipCode: "302001" },
      shippingMethod: { name: "Standard delivery", type: "flat_cost", cost: 0 },
      ...(s.createdAt && { createdAt: s.createdAt }),
      ...(s.lines && {
        orderProducts: { create: s.lines.map((l) => ({ productId: l.productId, productName: "AT line", unitPrice: new Prisma.Decimal(100), qty: l.qty })) },
      }),
    },
  });
  orderIds.push(order.id);
  return order;
}

const csvText = (rows: (string | number)[][], eol = "\r\n") => rows.map((r) => r.join(",")).join(eol) + eol;
const HEADER = ["SKU", "Name", "Price", "Offer price", "Stock", "Status", "Note"];
/** Bulk summary rows have no entity id; collect the ones this test wrote so cleanup can delete them by id. */
async function trackBulkSummaries(since: Date) {
  const rows = await prisma.auditLog.findMany({ where: { action: "product.bulk_update", actorId: adminUser.id, createdAt: { gte: since } }, select: { id: true } });
  auditIds.push(...rows.map((r) => r.id));
}
const preview = (csv: string) => admin.post("/api/admin/products/bulk/preview").send({ csv });
const apply = (csv: string, token: string) => admin.post("/api/admin/products/bulk/apply").send({ csv, token });
const storeDay = (offsetDays = 0) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + offsetDays * 86_400_000));

beforeAll(async () => {
  admin = request.agent(app);
  buyer = request.agent(app);
  const login = await admin.post("/api/auth/login").send({ email: "admin@sawariyajewels.com", password: "admin123" });
  expect(login.status).toBe(200);
  adminToken = login.body.token;
  adminUser = { id: login.body.user.id, name: login.body.user.name };
  expect((await buyer.post("/api/auth/login").send({ email: "collector@gmail.com", password: "user123" })).status).toBe(200);
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  tz = (await prisma.generalSetting.findFirst({ select: { timeZone: true } }))?.timeZone || "Asia/Kolkata";

  categoryId = (await prisma.category.create({ data: { name: `AT Cat ${uniq}`, slug: `at-cat-${uniq}` } })).id;
  const customer = await prisma.user.create({ data: { name: `AT Buyer ${uniq}`, email: `admin-tools+${uniq}@example.test` } });
  customerId = customer.id;
  userIds.push(customer.id);

  await addProduct("1", { price: 1000, offerPrice: 900, qty: 10 });
  await addProduct("2", { price: 500, qty: 5 });
  // Stock follows the Size option: 3 + 4
  const p3 = await addProduct("3", { price: 2000, qty: 7 });
  await prisma.productVariant.create({
    data: { productId: p3.id, name: "Size", items: { create: [{ name: "2.4", stock: 3, isDefault: true }, { name: "2.6", stock: 4 }] } },
  });
  await addProduct("4", { price: 300, qty: 2 });
  await addProduct("5", { price: 800, qty: 1 });
  await addProduct("6", { price: 100, qty: 50 }); // order lines
});

afterAll(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  const entityIds = [...orderIds, ...productIds, ...brandIds, ...userIds];
  if (entityIds.length) await prisma.auditLog.deleteMany({ where: { entityId: { in: entityIds } } });
  if (auditIds.length) await prisma.auditLog.deleteMany({ where: { id: { in: auditIds } } });
  await prisma.auditLog.deleteMany({ where: { summary: { contains: uniq } } });
  if (orderIds.length) await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  if (productIds.length) await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  if (brandIds.length) await prisma.brand.deleteMany({ where: { id: { in: brandIds } } });
  if (categoryId) await prisma.category.deleteMany({ where: { id: categoryId } });
  if (userIds.length) await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

// ---------------------------------------------------------------------------
describe("bulk order status", () => {
  const bulk = (body: unknown) => admin.post("/api/admin/orders/bulk-status").send(body as object);

  it("is for admins only", async () => {
    const o = await addOrder();
    expect((await request(app).post("/api/admin/orders/bulk-status").send({ ids: [o.id], orderStatus: "CANCELED" })).status).toBe(401);
    expect((await buyer.post("/api/admin/orders/bulk-status").send({ ids: [o.id], orderStatus: "CANCELED" })).status).toBe(403);
    expect((await prisma.order.findUnique({ where: { id: o.id } }))!.orderStatus).toBe("PENDING");
  });

  it("moves the orders that may move and lists the rest, with one audit row per updated order", async () => {
    const pending = [await addOrder(), await addOrder(), await addOrder()];
    const delivered = await addOrder({ status: "DELIVERED", paid: true });
    const res = await bulk({ ids: [...pending.map((o) => o.id), delivered.id], orderStatus: "PROCESSED_AND_READY_TO_SHIP" });
    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Updated 3 of 4 orders");
    expect(res.body.data.updated).toBe(3);
    expect(res.body.data.unchanged).toBe(0);
    expect(res.body.data.failed).toHaveLength(1);
    expect(res.body.data.failed[0]).toMatchObject({ id: delivered.id, invoiceId: delivered.invoiceId });
    expect(res.body.data.failed[0].reason).toContain("cannot be moved");
    for (const o of pending) expect((await prisma.order.findUnique({ where: { id: o.id } }))!.orderStatus).toBe("PROCESSED_AND_READY_TO_SHIP");
    expect((await prisma.order.findUnique({ where: { id: delivered.id } }))!.orderStatus).toBe("DELIVERED");

    const rows = await prisma.auditLog.findMany({ where: { entityId: { in: [...pending.map((o) => o.id), delivered.id] }, action: "order.status" } });
    expect(rows).toHaveLength(3);
    for (const r of rows) {
      expect(r.entityType).toBe("order");
      expect(r.actorId).toBe(adminUser.id);
      expect(r.summary).toMatch(/^Order #\d+: Pending → Processed and ready to ship \(bulk update\)$/);
      expect((r.changes as any).orderStatus).toEqual({ from: "PENDING", to: "PROCESSED_AND_READY_TO_SHIP" });
    }
  });

  it("puts the items of cancelled orders back into stock", async () => {
    const before = (await prisma.product.findUnique({ where: { id: products["6"].id } }))!.qty;
    const a = await addOrder({ lines: [{ productId: products["6"].id, qty: 2 }] });
    const b = await addOrder({ lines: [{ productId: products["6"].id, qty: 3 }] });
    const res = await bulk({ ids: [a.id, b.id], orderStatus: "CANCELED" });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ updated: 2, unchanged: 0, failed: [] });
    expect((await prisma.product.findUnique({ where: { id: products["6"].id } }))!.qty).toBe(before + 5);
  });

  it("marks cash-on-delivery orders paid but not online ones, and counts orders already there as unchanged", async () => {
    const cod = await addOrder();
    const online = await addOrder({ method: "RAZORPAY" });
    const alreadyPaid = await addOrder({ paid: true });
    const res = await bulk({ ids: [cod.id, online.id, alreadyPaid.id], paymentStatus: "PAID" });
    expect(res.status).toBe(200);
    expect(res.body.data.updated).toBe(1);
    expect(res.body.data.unchanged).toBe(1);
    expect(res.body.data.failed).toHaveLength(1);
    expect(res.body.data.failed[0].id).toBe(online.id);
    expect(res.body.data.failed[0].reason).toMatch(/cash-on-delivery/);
    expect((await prisma.order.findUnique({ where: { id: cod.id } }))!.paymentStatus).toBe("PAID");
    expect((await prisma.order.findUnique({ where: { id: online.id } }))!.paymentStatus).toBe("UNPAID");
    const [row] = await prisma.auditLog.findMany({ where: { entityId: cod.id, action: "order.status" } });
    expect(row.summary).toMatch(/: marked paid \(bulk update\)$/);
    expect((row.changes as any).paymentStatus).toEqual({ from: "UNPAID", to: "PAID" });
    expect(await prisma.auditLog.count({ where: { entityId: { in: [online.id, alreadyPaid.id] } } })).toBe(0);
  });

  it("reports an unknown order without stopping the others", async () => {
    const ok = await addOrder();
    const ghost = randomUUID();
    const res = await bulk({ ids: [ghost, ok.id, ok.id], orderStatus: "CANCELED" });
    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Updated 1 of 2 orders"); // duplicates are dropped
    expect(res.body.data.failed).toEqual([{ id: ghost, invoiceId: null, reason: "Order not found" }]);
  });

  it("validates the request", async () => {
    const ids = Array.from({ length: 101 }, () => randomUUID());
    const tooMany = await bulk({ ids, orderStatus: "CANCELED" });
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.message).toBe("Update at most 100 orders at a time");
    expect((await bulk({})).status).toBe(400);
    expect((await bulk({ ids: [], orderStatus: "CANCELED" })).body.message).toBe("Select at least one order");
    expect((await bulk({ ids: [randomUUID()] })).body.message).toBe("Choose an order status or a payment status");
    expect((await bulk({ ids: ["nope"], orderStatus: "CANCELED" })).status).toBe(400);
    expect((await bulk({ ids: [randomUUID()], paymentStatus: "UNPAID" })).body.message).toBe("Orders can only be marked as paid");
  });

  it("audits a single status change", async () => {
    const o = await addOrder();
    const res = await admin.put(`/api/admin/orders/${o.id}/status`).send({ orderStatus: "CANCELED" });
    expect(res.status).toBe(200);
    const rows = await prisma.auditLog.findMany({ where: { entityId: o.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0].summary).toBe(`Order #${o.invoiceId}: Pending → Canceled`);
    // Nothing changed, nothing logged
    await admin.put(`/api/admin/orders/${o.id}/status`).send({ orderStatus: "CANCELED" });
    expect(await prisma.auditLog.count({ where: { entityId: o.id } })).toBe(1);
  });
});

// ---------------------------------------------------------------------------
describe("csv parser", () => {
  it("follows RFC 4180", () => {
    expect(parseCsv(`${BOM}a,b\r\n"x, ""y""",2\n"multi\nline",3\rlast,`)).toEqual([
      ["a", "b"],
      ['x, "y"', "2"],
      ["multi\nline", "3"],
      ["last", ""],
    ]);
  });
  it("skips blank records and undoes the formula guard", () => {
    expect(parseCsv("a\r\n\r\n,,\r\n\"'=1+1\",'-5,'plain\r\n")).toEqual([["a"], ["=1+1", "-5", "'plain"]]);
  });
  it("rejects an unclosed quote", () => {
    expect(() => parseCsv('a,"b\r\n')).toThrow("a quote is not closed");
  });
});

// ---------------------------------------------------------------------------
describe("bulk product CSV", () => {
  it("downloads every product with a SKU, with a note where stock follows an option", async () => {
    const res = await fetch(`${baseUrl}/api/admin/products/bulk.csv`, { headers: { Authorization: `Bearer ${adminToken}` } });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="products-\d{4}-\d{2}-\d{2}\.csv"$/);
    const raw = Buffer.from(await res.arrayBuffer());
    expect(raw.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    const lines = raw.toString("utf8").slice(1).split("\r\n");
    expect(lines[0]).toBe('"SKU","Name","Price","Offer price","Stock","Status","Note"');
    expect(lines).toContain(`"${products["1"].sku}","${products["1"].name}",1000,900,10,Yes,`);
    expect(lines).toContain(`"${products["2"].sku}","${products["2"].name}",500,,5,Yes,`);
    expect(lines).toContain(`"${products["3"].sku}","${products["3"].name}",2000,,7,Yes,"Stock follows the ""Size"" option. Change it in the product form."`);
  });

  it("previews changes from a CRLF file with BOM and quoted cells, without writing", async () => {
    const newName = `Ring, "Gold" ${uniq}`;
    const csv =
      BOM +
      csvText([
        HEADER,
        [products["1"].sku, `"Ring, ""Gold"" ${uniq}"`, "\"1,100\"", "900", 10, "Yes", "anything"],
        [products["2"].sku, ` ${products["2"].name} `, "500.00", "", 5, "yes", ""],
        [products["3"].sku, products["3"].name, 2000, "", "", "active", ""], // blank stock = unchanged
        ["", "", "", "", "", "", ""],
      ]);
    const res = await preview(csv);
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.token).toMatch(/^[a-f0-9]{64}$/);
    expect(data.totalRows).toBe(3);
    expect(data.errorCount).toBe(0);
    expect(data.unchangedCount).toBe(2);
    expect(data.changed).toEqual([
      {
        row: 2,
        productId: products["1"].id,
        sku: products["1"].sku,
        name: products["1"].name,
        changes: [
          { field: "name", from: products["1"].name, to: newName },
          { field: "price", from: 1000, to: 1100 },
        ],
      },
    ]);
    const p1 = await prisma.product.findUnique({ where: { id: products["1"].id } });
    expect(p1!.name).toBe(products["1"].name);
    expect(Number(p1!.price)).toBe(1000);
  });

  it("reports every row problem with its row, column and message", async () => {
    const long = "x".repeat(1001);
    const csv = csvText([
      HEADER,
      [products["1"].sku, products["1"].name, 1000, 900, 10, "Yes", ""], // 2: fine
      [`AT-${uniq}-nope`, "Some name", 100, "", 1, "Yes", ""], // 3
      [products["2"].sku, products["2"].name, "abc", "", 5, "Yes", ""], // 4
      [products["3"].sku, products["3"].name, 2000, "", 99, "Yes", ""], // 5
      [products["1"].sku, products["1"].name, 1000, 900, 10, "Yes", ""], // 6
      [products["4"].sku, products["4"].name, 300, "", -3, "Yes", ""], // 7
      [products["5"].sku, products["5"].name, 800, 800, 1, "Yes", ""], // 8
      ["", "Nameless", 100, "", 1, "Yes", ""], // 9
      [`AT-${uniq}-long`, long, 100, "", 1, "Yes", ""], // 10
      [`AT-${uniq}-st`, "Status test", 100, "", 1, "maybe", ""], // 11
      [products["6"].sku, "X", "0", "", "1.5", "Yes", ""], // 12
    ]);
    const res = await preview(csv);
    expect(res.status).toBe(200);
    const { errors, errorCount, changed, unchangedCount } = res.body.data;
    const find = (row: number, field: string | null) => errors.find((e: any) => e.row === row && e.field === field)?.message;
    expect(find(3, "sku")).toBe("Unknown SKU");
    expect(find(4, "price")).toBe("Price must be a number like 1299.50");
    expect(find(5, "qty")).toBe('Stock follows the "Size" option. Change it in the product form.');
    expect(find(6, "sku")).toBe("SKU also on row 2");
    expect(find(7, "qty")).toBe("Stock cannot be negative");
    expect(find(8, "offerPrice")).toBe("Offer price must be lower than the price (800)");
    expect(find(9, "sku")).toBe("SKU is required");
    expect(find(10, "name")).toBe("Value is too long");
    expect(find(11, "status")).toBe("Status must be Yes or No");
    expect(find(12, "name")).toBe("Name must be 2–120 characters");
    expect(find(12, "price")).toBe("Price must be greater than 0");
    expect(find(12, "qty")).toBe("Stock must be a whole number");
    expect(errors.find((e: any) => e.row === 4).sku).toBe(products["2"].sku);
    expect(errorCount).toBe(errors.length);
    expect(changed).toEqual([]);
    expect(unchangedCount).toBe(1);
  });

  it("rejects files it cannot read", async () => {
    const bad = async (csv: string, message: string | RegExp) => {
      const res = await preview(csv);
      expect(res.status, csv.slice(0, 60)).toBe(400);
      if (typeof message === "string") expect(res.body.message).toBe(message);
      else expect(res.body.message).toMatch(message);
    };
    await bad(csvText([["SKU", "Name", "Price", "Offer price", "Stock"], ["a", "b", 1, "", 1]]), "The file needs these columns: SKU, Name, Price, Offer price, Stock, Status (missing: Status)");
    await bad(csvText([HEADER]), "The file has no product rows");
    await bad(csvText([["SKU;Name;Price;Offer price;Stock;Status"], ["a;b;1;;1;Yes"]]), "Save the file as comma-separated CSV");
    await bad(csvText([HEADER, [products["1"].sku, `Caf${REPLACEMENT}`, 1, "", 1, "Yes", ""]]), /not UTF-8/);
    await bad(csvText([HEADER, [products["1"].sku, '"unclosed', 1, "", 1, "Yes", ""]]), "The file is not a valid CSV (a quote is not closed)");
    const many = csvText([HEADER, ...Array.from({ length: 5001 }, (_, i) => [`S${i}`, "Name", 1, "", 1, "Yes", ""])]);
    await bad(many, "The file has more than 5,000 rows. Split it into smaller files.");
    // Under 2 MB in characters but over it in UTF-8 bytes
    await bad(csvText([HEADER, [products["1"].sku, "₹".repeat(800_000), 1, "", 1, "Yes", ""]]), "The file must be 2 MB or smaller");
    const empty = await preview("");
    expect(empty.status).toBe(400);
    expect(empty.body.message).toBe("The file is empty");
  });

  it("allows exactly 5,000 rows", async () => {
    const csv = csvText([HEADER, ...Array.from({ length: 5000 }, (_, i) => [`AT-${uniq}-x${i}`, "Name", 1, "", 1, "Yes", ""])]);
    const res = await preview(csv);
    expect(res.status).toBe(200);
    expect(res.body.data.totalRows).toBe(5000);
    expect(res.body.data.errorCount).toBe(5000);
    expect(res.body.data.errors).toHaveLength(500);
  });

  it("applies all changes together and audits them", async () => {
    const csv = csvText([
      HEADER,
      [products["1"].sku, products["1"].name, 1200, 999.5, 11, "Yes", ""],
      [products["2"].sku, products["2"].name, 500, "", 5, "No", ""],
      [products["4"].sku, products["4"].name, 300, "", 2, "Yes", ""], // unchanged
    ]);
    const pre = await preview(csv);
    expect(pre.body.data.changed).toHaveLength(2);
    const startedAt = new Date(Date.now() - 1000);
    const res = await apply(csv, pre.body.data.token);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, message: "Updated 2 products", data: { updated: 2 } });

    const [p1, p2] = await Promise.all([products["1"], products["2"]].map((p) => prisma.product.findUniqueOrThrow({ where: { id: p.id } })));
    expect([Number(p1.price), Number(p1.offerPrice), p1.qty, p1.status]).toEqual([1200, 999.5, 11, true]);
    expect([Number(p2.price), p2.offerPrice, p2.qty, p2.status]).toEqual([500, null, 5, false]);
    expect(p1.updatedAt.getTime()).toBeGreaterThan(startedAt.getTime());

    const perProduct = await prisma.auditLog.findMany({ where: { entityId: { in: [products["1"].id, products["2"].id] }, action: "product.update" } });
    expect(perProduct).toHaveLength(2);
    const r1 = perProduct.find((r) => r.entityId === products["1"].id)!;
    expect(r1.summary).toBe(`Product "${products["1"].name}" (${products["1"].sku}) updated by CSV`);
    expect(r1.changes).toEqual({ price: { from: 1000, to: 1200 }, offerPrice: { from: 900, to: 999.5 }, qty: { from: 10, to: 11 } });
    const summary = await prisma.auditLog.findMany({
      where: { action: "product.bulk_update", actorId: adminUser.id, createdAt: { gte: startedAt }, summary: "Bulk CSV update: 2 products changed" },
    });
    expect(summary.length).toBeGreaterThanOrEqual(1);
    expect(summary[0].entityId).toBeNull();
    auditIds.push(...summary.map((r) => r.id));
  });

  it("refuses a stale preview and writes nothing", async () => {
    const csv = csvText([
      HEADER,
      [products["1"].sku, products["1"].name, 1500, "", 11, "Yes", ""],
      [products["2"].sku, products["2"].name, 650, "", 5, "No", ""],
    ]);
    const pre = await preview(csv);
    expect(pre.body.data.changed).toHaveLength(2);
    // Someone else edits one of the products (an unchanged field of the file still counts)
    await prisma.product.update({ where: { id: products["2"].id }, data: { qty: 6 } });
    const res = await apply(csv, pre.body.data.token);
    expect(res.status).toBe(409);
    expect(res.body.message).toBe("Products changed since the preview (orders, edits or stock). Preview the file again.");
    expect(Number((await prisma.product.findUniqueOrThrow({ where: { id: products["1"].id } })).price)).toBe(1200);
    expect(Number((await prisma.product.findUniqueOrThrow({ where: { id: products["2"].id } })).price)).toBe(500);
  });

  it("refuses a wrong token, a file with errors and a file without changes", async () => {
    const p2 = await prisma.product.findUniqueOrThrow({ where: { id: products["2"].id } });
    const same = csvText([HEADER, [products["2"].sku, p2.name, 500, "", p2.qty, "No", ""]]);
    const change = csvText([HEADER, [products["2"].sku, p2.name, 510, "", p2.qty, "No", ""]]);
    expect((await apply(change, "0".repeat(64))).status).toBe(409);
    const errorFile = csvText([HEADER, [products["2"].sku, p2.name, "abc", "", p2.qty, "No", ""]]);
    const pre = await preview(errorFile);
    const res = await apply(errorFile, pre.body.data.token);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Fix the errors in the file and preview it again");
    const noop = await apply(same, (await preview(same)).body.data.token);
    expect(noop.status).toBe(400);
    expect(noop.body.message).toBe("Nothing to update");
    expect((await apply(change, "not-a-token")).body.message).toBe("Preview the file first");
    expect(Number((await prisma.product.findUniqueOrThrow({ where: { id: products["2"].id } })).price)).toBe(500);
  });

  it("never writes the stock of a product whose stock follows options", async () => {
    const csv = csvText([HEADER, [products["3"].sku, `${products["3"].name} new`, 2100, "", 7, "Yes", ""]]);
    const pre = await preview(csv);
    expect(pre.body.data.errorCount).toBe(0);
    expect(pre.body.data.changed[0].changes.map((c: any) => c.field)).toEqual(["name", "price"]);
    // Stock moves (an order) between preview and apply: the file now asks for a stock change
    await prisma.productVariantItem.updateMany({ where: { variant: { productId: products["3"].id }, name: "2.4" }, data: { stock: 2 } });
    await prisma.product.update({ where: { id: products["3"].id }, data: { qty: 6 } });
    const stale = await apply(csv, pre.body.data.token);
    expect(stale.status).toBe(400);
    expect(stale.body.message).toBe("Fix the errors in the file and preview it again");
    expect(Number((await prisma.product.findUniqueOrThrow({ where: { id: products["3"].id } })).price)).toBe(2000);
    const again = await preview(csv);
    expect(again.body.data.errors[0]).toMatchObject({ row: 2, field: "qty" });
    const blankStock = csvText([HEADER, [products["3"].sku, `${products["3"].name} new`, 2100, "", "", "Yes", ""]]);
    const appliedAt = new Date(Date.now() - 1000);
    const ok = await apply(blankStock, (await preview(blankStock)).body.data.token);
    expect(ok.status).toBe(200);
    await trackBulkSummaries(appliedAt);
    const p3 = await prisma.product.findUniqueOrThrow({ where: { id: products["3"].id } });
    expect([p3.qty, Number(p3.price)]).toEqual([6, 2100]);
  });
});

// ---------------------------------------------------------------------------
describe("new-order polling", () => {
  const poll = (since?: string) => admin.get(`/api/admin/orders/new-count${since ? `?since=${encodeURIComponent(since)}` : ""}`);

  it("gives a baseline without since", async () => {
    const res = await poll();
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.data.count).toBe(0);
    expect(res.body.data.latest).toEqual([]);
    const lag = Date.now() - Date.parse(res.body.data.serverTime);
    expect(lag).toBeGreaterThanOrEqual(29_000);
    expect(lag).toBeLessThan(40_000);
  });

  it("counts orders inside the window and lists the newest", async () => {
    const serverTime = Date.parse((await poll()).body.data.serverTime);
    const inWindow = await addOrder({ createdAt: new Date(serverTime - 10_000), amount: 2499.5, name: `Window ${uniq}` });
    const fresh = await addOrder({ createdAt: new Date() });
    const res = await poll(new Date(serverTime - 60_000).toISOString());
    expect(res.status).toBe(200);
    expect(res.body.data.count).toBeGreaterThanOrEqual(1);
    expect(res.body.data.latest.length).toBeLessThanOrEqual(5);
    const mine = res.body.data.latest.find((o: any) => o.id === inWindow.id);
    expect(mine).toEqual({ id: inWindow.id, invoiceId: inWindow.invoiceId, amount: 2499.5, customer: `Window ${uniq}`, createdAt: inWindow.createdAt.toISOString() });
    // Newer than the lagged window edge: not counted yet
    expect(res.body.data.latest.some((o: any) => o.id === fresh.id)).toBe(false);
    expect(Date.parse(res.body.data.serverTime)).toBeLessThan(fresh.createdAt.getTime());

    // ...but picked up by the next window
    const later = Date.now() + 31_000;
    const spy = vi.spyOn(Date, "now").mockReturnValue(later);
    try {
      const next = await poll(res.body.data.serverTime);
      expect(next.body.data.latest.some((o: any) => o.id === fresh.id)).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });

  it("looks back at most 7 days and rejects a bad time", async () => {
    const old = await addOrder({ createdAt: new Date(Date.now() - 8 * 86_400_000) });
    const res = await poll(new Date(Date.now() - 30 * 86_400_000).toISOString());
    expect(res.status).toBe(200);
    const count = await prisma.order.count({ where: { createdAt: { gt: new Date(Date.parse(res.body.data.serverTime) - 7 * 86_400_000), lte: new Date(res.body.data.serverTime) } } });
    expect(Math.abs(res.body.data.count - count)).toBeLessThanOrEqual(2);
    expect(res.body.data.latest.some((o: any) => o.id === old.id)).toBe(false);
    const bad = await poll("yesterday-ish");
    expect(bad.status).toBe(400);
    expect(bad.body.message).toBe("Invalid time");
  });
});

// ---------------------------------------------------------------------------
describe("activity log", () => {
  let brandId = "";

  it("records brand create, update and delete with the admin's name and IP", async () => {
    const created = await admin.post("/api/admin/brands").send({ name: `AT ${uniq}` });
    expect(created.status).toBe(201);
    brandId = created.body.data.id;
    brandIds.push(brandId);
    expect((await admin.put(`/api/admin/brands/${brandId}`).send({ name: `AT ${uniq} renamed` })).status).toBe(200);
    // Saving the same values again is not a change
    expect((await admin.put(`/api/admin/brands/${brandId}`).send({ name: `AT ${uniq} renamed` })).status).toBe(200);
    expect((await admin.delete(`/api/admin/brands/${brandId}`)).status).toBe(200);
    expect((await admin.delete(`/api/admin/brands/${brandId}`)).status).toBe(404);

    const rows = await prisma.auditLog.findMany({ where: { entityId: brandId }, orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => r.action)).toEqual(["brand.create", "brand.update", "brand.delete"]);
    expect(rows.map((r) => r.summary)).toEqual([`Brand "AT ${uniq}" created`, `Brand "AT ${uniq} renamed" updated`, `Brand "AT ${uniq} renamed" deleted`]);
    expect(rows[1].changes).toEqual({ name: { from: `AT ${uniq}`, to: `AT ${uniq} renamed` } });
    for (const r of rows) {
      expect(r.actorId).toBe(adminUser.id);
      expect(r.actorName).toBe(adminUser.name);
      expect(r.ip).toBeTruthy();
      expect(r.entityType).toBe("brand");
    }
  });

  it("masks secrets in settings changes", async () => {
    const original = await prisma.emailSetting.findFirst();
    const secret = `Secr3t-${uniq}`;
    const startedAt = new Date(Date.now() - 1000);
    try {
      const res = await admin.put("/api/admin/settings/email").send({
        email: original?.email ?? "shop@example.test",
        host: `smtp-${uniq}.example.test`,
        username: original?.username ?? "shop",
        password: secret,
        port: original?.port ?? 587,
        encryption: original?.encryption ?? "tls",
      });
      expect(res.status).toBe(200);
      const [row] = await prisma.auditLog.findMany({ where: { action: "settings.email", actorId: adminUser.id, createdAt: { gte: startedAt } }, orderBy: { createdAt: "desc" }, take: 1 });
      expect(row).toBeTruthy();
      auditIds.push(row.id);
      expect(row.entityType).toBe("settings");
      expect(row.entityId).toBe("email");
      expect((row.changes as any).password).toEqual({ from: "••••", to: "••••" });
      expect((row.changes as any).host.to).toBe(`smtp-${uniq}.example.test`);
      expect(JSON.stringify(row)).not.toContain(secret);

      // Keeping the stored password (masked echo) records no password change
      const keep = await admin.put("/api/admin/settings/email").send({
        email: original?.email ?? "shop@example.test",
        host: `smtp2-${uniq}.example.test`,
        username: original?.username ?? "shop",
        password: "••••abcd",
        port: original?.port ?? 587,
        encryption: original?.encryption ?? "tls",
      });
      expect(keep.status).toBe(200);
      const [row2] = await prisma.auditLog.findMany({ where: { action: "settings.email", actorId: adminUser.id, createdAt: { gte: startedAt } }, orderBy: { createdAt: "desc" }, take: 1 });
      auditIds.push(row2.id);
      expect(row2.id).not.toBe(row.id);
      expect((row2.changes as any).password).toBeUndefined();
    } finally {
      if (original) {
        const { id, createdAt: _c, updatedAt: _u, ...rest } = original;
        await prisma.emailSetting.update({ where: { id }, data: rest });
      } else {
        await prisma.emailSetting.deleteMany({ where: { host: { contains: uniq } } });
      }
    }
  });

  it("lists entries with filters, paging and links", async () => {
    const list = await admin.get(`/api/admin/activity?entityType=brand&q=${uniq}&page=1`);
    expect(list.status).toBe(200);
    expect(list.body.pagination).toMatchObject({ page: 1, limit: 25, total: 3, totalPages: 1 });
    expect(list.body.data.map((r: any) => r.action)).toEqual(["brand.delete", "brand.update", "brand.create"]);
    expect(list.body.data[0]).toMatchObject({ entityType: "brand", entityId: brandId, actorId: adminUser.id, actorName: adminUser.name, ref: null });

    const today = storeDay();
    const yesterday = storeDay(-1);
    expect((await admin.get(`/api/admin/activity?entityType=brand&q=${uniq}&from=${today}&to=${today}`)).body.pagination.total).toBe(3);
    expect((await admin.get(`/api/admin/activity?entityType=brand&q=${uniq}&from=${today}`)).body.pagination.total).toBe(3);
    expect((await admin.get(`/api/admin/activity?entityType=brand&q=${uniq}&from=${yesterday}&to=${yesterday}`)).body.pagination.total).toBe(0);
    expect((await admin.get(`/api/admin/activity?entityType=brand&q=${uniq}&actorId=${randomUUID()}`)).body.pagination.total).toBe(0);
    // A page past the end shows the last page
    expect((await admin.get(`/api/admin/activity?entityType=brand&q=${uniq}&page=9`)).body.pagination.page).toBe(1);

    const reversed = await admin.get(`/api/admin/activity?from=${today}&to=${yesterday}`);
    expect(reversed.status).toBe(400);
    expect(reversed.body.errors["query.to"]).toEqual(["The From date must be on or before the To date"]);
    expect((await admin.get(`/api/admin/activity?entityType=planet`)).status).toBe(400);
    expect((await admin.get(`/api/admin/activity?actorId=nope`)).status).toBe(400);
    expect((await buyer.get(`/api/admin/activity`)).status).toBe(403);

    // Links: an order row carries its invoice number, a product row its SKU
    const o = await addOrder();
    await admin.put(`/api/admin/orders/${o.id}/status`).send({ orderStatus: "CANCELED" });
    const orders = await admin.get(`/api/admin/activity?entityType=order&q=${o.id}`);
    expect(orders.body.data).toHaveLength(1);
    expect(orders.body.data[0].ref).toBe(String(o.invoiceId));
    const prod = await admin.get(`/api/admin/activity?entityType=product&q=${products["1"].id}`);
    expect(prod.body.data[0].ref).toBe(products["1"].sku);
  });

  it("lists the people who made changes", async () => {
    const res = await admin.get("/api/admin/activity/actors");
    expect(res.status).toBe(200);
    expect(res.body.data).toContainEqual({ id: adminUser.id, name: adminUser.name });
  });

  it("audits product edits, including photos and options", async () => {
    const id = products["4"].id;
    const res = await admin.put(`/api/admin/products/${id}`).send({
      price: 350,
      gallery: ["/images/figma/bestseller-1.png", "/images/figma/bestseller-2.png"],
      variants: [{ name: "Size", items: [{ name: "S", price: 0, isDefault: true }, { name: "M", price: 0, isDefault: false }] }],
    });
    expect(res.status).toBe(200);
    const [row] = await prisma.auditLog.findMany({ where: { entityId: id, action: "product.update" }, orderBy: { createdAt: "desc" }, take: 1 });
    expect(row.summary).toBe(`Product "${products["4"].name}" updated`);
    expect(row.changes).toEqual({ price: { from: 300, to: 350 }, gallery: { from: "0 photos", to: "2 photos" }, options: { from: "None", to: "Size (2)" } });
  });

  it("audits account changes without passwords", async () => {
    const email = `at-user+${uniq}@example.test`;
    const password = `Pw-${uniq}-9xyz`;
    const res = await admin.post("/api/admin/users").send({ name: `AT User ${uniq}`, email, password, role: "USER" });
    expect(res.status).toBe(201);
    userIds.push(res.body.data.id);
    expect((await admin.put(`/api/admin/users/${res.body.data.id}/status`).send({ status: false })).status).toBe(200);
    const link = await admin.post(`/api/admin/users/${res.body.data.id}/reset-link`);
    const rows = await prisma.auditLog.findMany({ where: { entityId: res.body.data.id }, orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => r.action).slice(0, 2)).toEqual(["user.create", "user.disable"]);
    expect(rows[0].summary).toBe(`Created USER account AT User ${uniq} <${email}>`);
    expect(rows[1].summary).toBe(`Account ${email} disabled`);
    // A disabled account cannot get a link
    expect(link.status).toBe(400);
    await admin.put(`/api/admin/users/${res.body.data.id}/status`).send({ status: true });
    const ok = await admin.post(`/api/admin/users/${res.body.data.id}/reset-link`);
    expect(ok.status).toBe(201);
    const all = await prisma.auditLog.findMany({ where: { entityId: res.body.data.id }, orderBy: { createdAt: "asc" } });
    expect(all.map((r) => r.action)).toEqual(["user.create", "user.disable", "user.enable", "user.reset_link"]);
    expect(all[3].summary).toBe(`Password reset link created for ${email}`);
    const json = JSON.stringify(all);
    expect(json).not.toContain(password);
    expect(json).not.toContain(ok.body.data.token);
  });

  it("still succeeds when the audit write fails", async () => {
    const created = await admin.post("/api/admin/brands").send({ name: `AT ${uniq} two` });
    brandIds.push(created.body.data.id);
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const spy = vi.spyOn(prisma.auditLog, "createMany").mockRejectedValueOnce(new Error("x"));
    try {
      const res = await admin.put(`/api/admin/brands/${created.body.data.id}`).send({ name: `AT ${uniq} three` });
      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe(`AT ${uniq} three`);
      expect(spy).toHaveBeenCalled();
      expect(errorLog).toHaveBeenCalledWith("Audit log write failed", expect.any(Error));
    } finally {
      spy.mockRestore();
      errorLog.mockRestore();
    }
    expect(await prisma.auditLog.count({ where: { entityId: created.body.data.id, action: "brand.update" } })).toBe(0);
  });
});
