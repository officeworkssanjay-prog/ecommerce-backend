import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, Prisma } from "@ecommerce/database";
import { app } from "../app";

/**
 * The dashboard is checked by difference: read it, add known orders, read it again.
 * That way the test passes on an empty database and on one full of other orders.
 */
const uniq = Date.now().toString(36);
const city = `Testpur ${uniq}`;
let admin: ReturnType<typeof request.agent>;
let buyer: ReturnType<typeof request.agent>;
let userId: string;
let categoryId: string | undefined;
let productId: string | undefined;
let soldOutId: string | undefined;
const productIds: string[] = [];
const orderIds: string[] = [];
let tz = "Asia/Kolkata";

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

type Summary = {
  orderValue: number;
  collected: number;
  codDue: number;
  codDueOrders: number;
  totalOrders: number;
  periods: Record<"today" | "week" | "month", { orders: number; value: number; previousOrders: number; previousValue: number }>;
  statusCounts: Record<string, number>;
  attention: { outOfStock: number; stalePending: number };
};
type SalesDay = { date: string; orders: number; value: number };

const summary = async (): Promise<Summary> => {
  const res = await admin.get("/api/admin/dashboard");
  expect(res.status).toBe(200);
  return res.body.data;
};
const sales = async (days = 7): Promise<SalesDay[]> => {
  const res = await admin.get(`/api/admin/dashboard/sales?days=${days}`);
  expect(res.status).toBe(200);
  return res.body.data;
};

// ---------- store clock ----------
// Wall-clock time in the store's zone, expressed as if it were UTC milliseconds, so calendar maths is plain Date.UTC.
function wall(t: number): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(t))
      .map((p) => [p.type, Number(p.value)])
  );
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) + (t % 1000);
}
/** The real instant at which the store's clock shows wall time `w`. */
function fromWall(w: number): number {
  let t = w - (wall(w) - w);
  t = w - (wall(t) - t);
  return t;
}
const storeDate = (t: number = Date.now()) => new Date(wall(t)).toISOString().slice(0, 10);

/** The period boundaries the dashboard uses, worked out independently from the store's zone. */
function storeClock(now: number) {
  const n = wall(now);
  const d = new Date(n);
  const [y, m, day] = [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()];
  const dayStart = Date.UTC(y, m, day);
  const lastDayPrevMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    now,
    n,
    dayStart,
    midnight: fromWall(dayStart),
    yesterdayStart: fromWall(dayStart - DAY),
    yesterdayEnd: fromWall(n - DAY),
    weekStart: fromWall(n - 7 * DAY),
    prevWeekStart: fromWall(n - 14 * DAY),
    monthStartWall: Date.UTC(y, m, 1),
    monthStart: fromWall(Date.UTC(y, m, 1)),
    prevMonthStartWall: Date.UTC(y, m - 1, 1),
    prevMonthStart: fromWall(Date.UTC(y, m - 1, 1)),
    // Postgres clamps "- interval '1 month'" to the end of a shorter month.
    prevMonthEnd: fromWall(Date.UTC(y, m - 1, Math.min(day, lastDayPrevMonth)) + (n - dayStart)),
  };
}
type Clock = ReturnType<typeof storeClock>;

// ---------- orders ----------
type Spec = {
  label: string;
  amount: number;
  at: number;
  status?: string;
  paid?: boolean;
  method?: "COD" | "RAZORPAY";
  qty?: number;
  unit?: number;
  line?: boolean;
  cityName?: string;
};
const isSale = (s: Spec) => (s.status ?? "PENDING") !== "CANCELED" && ((s.method ?? "COD") === "COD" || !!s.paid);

let invoice = 900_000_000 + Math.floor(Math.random() * 90_000_000);
const orderData = (s: Spec) => ({
  invoiceId: invoice++,
  userId,
  subTotal: new Prisma.Decimal(s.amount),
  amount: new Prisma.Decimal(s.amount),
  productQty: s.qty ?? 1,
  paymentMethod: s.method ?? "COD",
  paymentStatus: s.paid ? ("PAID" as const) : ("UNPAID" as const),
  orderStatus: (s.status ?? "PENDING") as never,
  orderAddress: { name: "Test", city: s.cityName ?? city, zipCode: "302001" },
  shippingMethod: { name: "Standard delivery", type: "flat_cost", cost: 0 },
  createdAt: new Date(s.at),
});

async function addOrder(s: Spec) {
  const createdAt = new Date(s.at);
  const order = await prisma.order.create({
    data: {
      ...orderData(s),
      ...(s.line !== false && {
        orderProducts: { create: [{ productId: productId!, productName: "Dashboard test piece", unitPrice: new Prisma.Decimal(s.unit ?? s.amount), qty: s.qty ?? 1, createdAt }] },
      }),
    },
  });
  orderIds.push(order.id);
  return order;
}

/** Orders placed at chosen points around the store's midnight and period boundaries. */
function scenarioSpecs(c: Clock): Spec[] {
  const sinceMidnight = c.now - c.midnight;
  const untilMidnight = c.midnight + DAY - c.now;
  return [
    // A few minutes after midnight would be in the future right after midnight, so stay between midnight and now.
    { label: "today, just after store midnight", amount: 1000, at: c.midnight + Math.min(MIN, sinceMidnight / 2) },
    { label: "today, paid online", amount: 2500, method: "RAZORPAY", paid: true, status: "SHIPPED", at: c.now },
    { label: "cancelled", amount: 700, status: "CANCELED", at: c.now },
    { label: "stale pending", amount: 300, at: c.now - 3 * DAY },
    // A huge line so this product and category rank first in any database.
    { label: "big delivered, yesterday", amount: 100_000_000, qty: 1000, unit: 100_000, status: "DELIVERED", paid: true, at: fromWall(c.n - DAY - Math.min(2 * HOUR, sinceMidnight / 3)) },
    { label: "unpaid online, today", amount: 4000, method: "RAZORPAY", qty: 5, unit: 800, at: c.now },
    { label: "yesterday, just before store midnight", amount: 11, status: "DELIVERED", line: false, at: c.midnight - MIN },
    { label: "yesterday, before this time of day", amount: 13, status: "DELIVERED", paid: true, line: false, at: fromWall(c.n - DAY - Math.min(HOUR, sinceMidnight / 2)) },
    { label: "yesterday, after this time of day", amount: 17, status: "DELIVERED", line: false, at: fromWall(c.n - DAY + Math.min(HOUR, untilMidnight / 2)) },
    { label: "10 days ago", amount: 19, status: "DELIVERED", line: false, at: c.now - 10 * DAY },
    { label: "last month, before this point of the month", amount: 23, method: "RAZORPAY", paid: true, status: "DELIVERED", line: false, at: fromWall(c.prevMonthStartWall + (c.n - c.monthStartWall) / 2) },
    { label: "unpaid online, yesterday", amount: 29, method: "RAZORPAY", status: "DELIVERED", line: false, at: fromWall(c.n - DAY - Math.min(HOUR, sinceMidnight / 2)) },
  ];
}

type Scenario = { clock: Clock; specs: Spec[]; before: Summary; after: Summary; salesBefore: SalesDay[]; salesAfter: SalesDay[]; sameDay: boolean };

async function runScenario(): Promise<Scenario> {
  const firstDay = storeDate();
  const before = await summary();
  const salesBefore = await sales(7);
  const clock = storeClock(Date.now());
  const specs = scenarioSpecs(clock);
  for (const s of specs) await addOrder(s);
  const after = await summary();
  const salesAfter = await sales(7);
  return { clock, specs, before, after, salesBefore, salesAfter, sameDay: firstDay === storeDate() };
}

let sc: Scenario;
let before: Summary;
let after: Summary;
let outOfStockBefore: number;
const at = (label: string) => sc.specs.find((s) => s.label === label)!.at;
const total = (pred: (s: Spec) => boolean) => {
  const hit = sc.specs.filter((s) => isSale(s) && pred(s));
  return { orders: hit.length, value: hit.reduce((sum, s) => sum + s.amount, 0) };
};

beforeAll(async () => {
  admin = request.agent(app);
  buyer = request.agent(app);
  expect((await admin.post("/api/auth/login").send({ email: "admin@sawariyajewels.com", password: "admin123" })).status).toBe(200);
  const b = await buyer.post("/api/auth/login").send({ email: "collector@gmail.com", password: "user123" });
  expect(b.status).toBe(200);
  userId = b.body.user.id;
  tz = (await prisma.generalSetting.findFirst({ select: { timeZone: true } }))?.timeZone || "Asia/Kolkata";

  const category = await prisma.category.create({ data: { name: `Dashboard Test ${uniq}`, slug: `dashboard-test-${uniq}` } });
  categoryId = category.id;
  const product = await prisma.product.create({
    data: { name: "Dashboard test piece", slug: `dashboard-test-piece-${uniq}`, categoryId, thumbImage: "/images/figma/bestseller-1.png", qty: 50, price: 1000 },
  });
  productId = product.id;

  // The sold-out product goes in between the reads so outOfStock moves by one.
  const firstOrder = orderIds.length;
  outOfStockBefore = (await summary()).attention.outOfStock;
  const soldOut = await prisma.product.create({
    data: { name: "Dashboard sold out", slug: `dashboard-sold-out-${uniq}`, categoryId, thumbImage: "/images/figma/bestseller-1.png", qty: 0, price: 1000 },
  });
  soldOutId = soldOut.id;

  sc = await runScenario();
  if (!sc.sameDay) {
    // The store's day turned over mid-measurement; throw these orders away and measure again.
    const stale = orderIds.splice(firstOrder);
    if (stale.length) await prisma.order.deleteMany({ where: { id: { in: stale } } });
    sc = await runScenario();
  }
  before = sc.before;
  after = sc.after;
}, 60_000);

afterAll(async () => {
  // Never run a delete without ids: an empty filter would wipe the table.
  if (orderIds.length) await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  const products = [productId, soldOutId, ...productIds].filter((id): id is string => !!id);
  if (products.length) await prisma.product.deleteMany({ where: { id: { in: products } } });
  if (categoryId) await prisma.category.deleteMany({ where: { id: categoryId } });
});

describe("GET /api/admin/dashboard", () => {
  it("counts order value from sales only, and collected only when paid", () => {
    expect(after.totalOrders - before.totalOrders).toBe(sc.specs.length);
    // Cancelled (700) and unpaid online (4000, 29) orders are not sales.
    expect(after.orderValue - before.orderValue).toBeCloseTo(total(() => true).value, 2);
    expect(after.orderValue - before.orderValue).toBeCloseTo(1000 + 2500 + 300 + 100_000_000 + 11 + 13 + 17 + 19 + 23, 2);
    expect(after.collected - before.collected).toBeCloseTo(2500 + 100_000_000 + 13 + 23, 2);
  });

  it("shows cash on delivery still due (unpaid, not cancelled)", () => {
    expect(after.codDue - before.codDue).toBeCloseTo(1000 + 300 + 11 + 17 + 19, 2);
    expect(after.codDueOrders - before.codDueOrders).toBe(5);
  });

  it("starts today at the store's midnight and leaves unpaid online orders out", () => {
    expect(storeDate(at("today, just after store midnight"))).toBe(storeDate(sc.clock.now));
    expect(storeDate(at("yesterday, just before store midnight"))).toBe(storeDate(sc.clock.now - DAY));
    // Just after midnight and the paid online order; not the cancelled one, the unpaid online one or anything from yesterday.
    expect(after.periods.today.orders - before.periods.today.orders).toBe(2);
    expect(after.periods.today.value - before.periods.today.value).toBeCloseTo(3500, 2);
  });

  it("compares today with yesterday up to the same time of day", () => {
    const c = sc.clock;
    // The orders were placed so these hold whatever the time of day.
    expect(at("yesterday, before this time of day")).toBeGreaterThanOrEqual(c.yesterdayStart);
    expect(at("yesterday, before this time of day")).toBeLessThan(c.yesterdayEnd);
    expect(at("yesterday, after this time of day")).toBeGreaterThan(c.yesterdayEnd);
    expect(at("yesterday, after this time of day")).toBeLessThan(c.midnight);
    const expected = total((s) => s.at >= c.yesterdayStart && s.at < c.yesterdayEnd);
    expect(after.periods.today.previousOrders - before.periods.today.previousOrders).toBe(expected.orders);
    expect(after.periods.today.previousValue - before.periods.today.previousValue).toBeCloseTo(expected.value, 2);
    // Always the big order and the one earlier in the day; the unpaid online one never.
    expect(expected.value).toBeGreaterThanOrEqual(100_000_000 + 13);
  });

  it("compares the last 7 days with the 7 before", () => {
    const c = sc.clock;
    const week = total((s) => s.at >= c.weekStart);
    expect(after.periods.week.orders - before.periods.week.orders).toBe(week.orders);
    expect(after.periods.week.value - before.periods.week.value).toBeCloseTo(week.value, 2);
    // Only the order from 10 days ago falls in the 7 days before.
    expect(after.periods.week.previousOrders - before.periods.week.previousOrders).toBe(1);
    expect(after.periods.week.previousValue - before.periods.week.previousValue).toBeCloseTo(19, 2);
  });

  it("compares this month so far with the same stretch of last month", () => {
    const c = sc.clock;
    const month = total((s) => s.at >= c.monthStart);
    expect(after.periods.month.orders - before.periods.month.orders).toBe(month.orders);
    expect(after.periods.month.value - before.periods.month.value).toBeCloseTo(month.value, 2);
    const last = at("last month, before this point of the month");
    expect(last).toBeGreaterThanOrEqual(c.prevMonthStart);
    expect(last).toBeLessThan(c.prevMonthEnd);
    const previous = total((s) => s.at >= c.prevMonthStart && s.at < c.prevMonthEnd);
    expect(after.periods.month.previousOrders - before.periods.month.previousOrders).toBe(previous.orders);
    expect(after.periods.month.previousValue - before.periods.month.previousValue).toBeCloseTo(previous.value, 2);
    expect(previous.value).toBeGreaterThanOrEqual(23);
  });

  it("counts every status, and flags stale pending orders and sold-out products", () => {
    expect(after.statusCounts.PENDING - before.statusCounts.PENDING).toBe(3);
    expect(after.statusCounts.CANCELED - before.statusCounts.CANCELED).toBe(1);
    expect(after.statusCounts.DELIVERED - before.statusCounts.DELIVERED).toBe(7);
    expect(after.attention.stalePending - before.attention.stalePending).toBe(1);
    expect(after.attention.outOfStock - outOfStockBefore).toBe(1);
  });

  it("is for admins only", async () => {
    expect((await buyer.get("/api/admin/dashboard")).status).toBe(403);
    expect((await request(app).get("/api/admin/dashboard")).status).toBe(401);
  });
});

describe("GET /api/admin/dashboard/sales", () => {
  it("returns one row per day ending today, with empty days as zero", () => {
    const days = sc.salesAfter;
    expect(days).toHaveLength(7);
    for (let i = 1; i < days.length; i++) {
      expect(new Date(days[i].date).getTime() - new Date(days[i - 1].date).getTime()).toBe(DAY);
    }
    expect(days[6].date).toBe(storeDate(sc.clock.now));
    expect(days.every((d) => d.orders >= 0 && d.value >= 0)).toBe(true);
  });

  it("puts each sale in its store-local day, leaving cancelled and unpaid online orders out", () => {
    const beforeByDate = new Map(sc.salesBefore.map((d) => [d.date, d]));
    for (const day of sc.salesAfter) {
      const prev = beforeByDate.get(day.date)!;
      const expected = total((s) => storeDate(s.at) === day.date);
      expect({ date: day.date, orders: day.orders - prev.orders }).toEqual({ date: day.date, orders: expected.orders });
      expect(day.value - prev.value).toBeCloseTo(expected.value, 2);
    }
    const [yesterday, today] = sc.salesAfter.slice(-2).map((d) => ({ ...d, prev: beforeByDate.get(d.date)! }));
    expect(today.value - today.prev.value).toBeCloseTo(1000 + 2500, 2);
    // Just before midnight lands in yesterday's bar, with the rest of yesterday's sales.
    expect(yesterday.orders - yesterday.prev.orders).toBe(4);
    expect(yesterday.value - yesterday.prev.value).toBeCloseTo(100_000_000 + 11 + 13 + 17, 2);
  });

  it("defaults to 30 days and rejects other ranges", async () => {
    expect((await admin.get("/api/admin/dashboard/sales")).body.data).toHaveLength(30);
    expect((await admin.get("/api/admin/dashboard/sales?days=90")).body.data).toHaveLength(90);
    expect((await admin.get("/api/admin/dashboard/sales?days=5")).status).toBe(400);
  });
});

describe("GET /api/admin/dashboard/top", () => {
  it("ranks products and categories by what sold, leaving cancelled and unpaid online orders out", async () => {
    const res = await admin.get("/api/admin/dashboard/top?days=7");
    expect(res.status).toBe(200);
    const { products, categories, cities } = res.body.data;
    expect(products[0].productId).toBe(productId);
    // 1000 delivered + 1 + 1 + 1; the cancelled piece and the 5 on the unpaid online order are left out.
    expect(products[0].units).toBe(1003);
    expect(categories[0].name).toBe(`Dashboard Test ${uniq}`);
    expect(cities.length).toBeGreaterThan(0);
    expect(cities.length).toBeLessThanOrEqual(5);
  });

  it("merges cities typed differently and leaves cancelled and unpaid online orders out", async () => {
    const top = async () => {
      const res = await admin.get("/api/admin/dashboard/top?days=7");
      expect(res.status).toBe(200);
      return res.body.data.cities as { city: string; orders: number; value: number }[];
    };
    const name = `testpur ${uniq}z`;
    // Enough orders to outrank every other city in the last 7 days, whatever else is in the database.
    const needed = ((await top())[0]?.orders ?? 0) + 2;
    const now = Date.now();
    const specs: Spec[] = Array.from({ length: needed }, (_, i) => ({
      label: `city ${i}`,
      amount: 10,
      status: "DELIVERED",
      at: now - (i + 1) * MIN,
      cityName: i % 2 ? `  ${name} ` : name.toUpperCase(),
    }));
    specs.push({ label: "city cancelled", amount: 999_999, status: "CANCELED", at: now, cityName: name });
    specs.push({ label: "city unpaid online", amount: 888_888, method: "RAZORPAY", at: now, cityName: ` ${name}` });
    const rows = await prisma.order.createManyAndReturn({ data: specs.map(orderData), select: { id: true } });
    orderIds.push(...rows.map((r) => r.id));

    const [first] = await top();
    expect(first).toEqual({ city: `Testpur ${uniq.charAt(0).toUpperCase()}${uniq.slice(1)}z`, orders: needed, value: needed * 10 });
  });

  it("is for admins only", async () => {
    expect((await buyer.get("/api/admin/dashboard/top")).status).toBe(403);
  });
});

describe("GET /api/admin/products?stock=", () => {
  it("lists sold-out or low-stock products, keeping search and paging", async () => {
    const tag = `Stockfilter ${uniq}`;
    const make = async (suffix: string, qty: number, status = true) => {
      const p = await prisma.product.create({
        data: { name: `${tag} ${suffix}`, slug: `stockfilter-${uniq}-${suffix}`, categoryId: categoryId!, thumbImage: "/images/figma/bestseller-1.png", qty, price: 1000, status },
      });
      productIds.push(p.id);
      return p.id;
    };
    const out = await make("out", 0);
    const low = await make("low", 3);
    const edge = await make("edge", 5);
    await make("plenty", 50);
    await make("hidden", 0, false);

    const ids = async (query: string) => {
      const res = await admin.get(`/api/admin/products?q=${encodeURIComponent(tag)}${query}`);
      expect(res.status).toBe(200);
      return (res.body.data as { id: string }[]).map((p) => p.id).sort();
    };
    expect(await ids("&stock=out")).toEqual([out]);
    expect(await ids("&stock=low")).toEqual([low, edge].sort());
    expect(await ids("")).toHaveLength(5);
    expect(await ids("&stock=")).toHaveLength(5);

    const paged = await admin.get(`/api/admin/products?q=${encodeURIComponent(tag)}&stock=low&page=1`);
    expect(paged.status).toBe(200);
    expect(paged.body.pagination.total).toBe(2);

    expect((await admin.get("/api/admin/products?stock=some")).status).toBe(400);
  });
});
