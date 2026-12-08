import type { Server } from "http";
import type { AddressInfo } from "net";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, Prisma } from "@ecommerce/database";
import { gstSplit, gstStateCode } from "@ecommerce/shared-types";
import { app } from "../app";
import { csvCell, csvRow } from "../utils/csv";

/**
 * Reports are checked by difference or on isolated data (GST in 2003-07, old COD orders in 2002, unique state names),
 * so the test passes on a database full of other orders.
 */
const uniq = Date.now().toString(36);
let admin: ReturnType<typeof request.agent>;
let buyer: ReturnType<typeof request.agent>;
const orderIds: string[] = [];
const userIds: string[] = [];
let tz = "Asia/Kolkata";
let server: Server;
let baseUrl = "";
let adminToken = "";
let originalSetting: { id: string; gstin: string | null; gstPercent: Prisma.Decimal } | null = null;

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const BOM = String.fromCharCode(0xfeff);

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
/** Store-local wall time → real instant. Month is 1-based. */
const at = (y: number, m: number, d: number, h = 12, min = 0) => fromWall(Date.UTC(y, m - 1, d, h, min));

// ---------- fixtures ----------
let invoice = 1_900_000_000 + (Date.now() % 50_000_000);

async function addUser(n: string) {
  const user = await prisma.user.create({ data: { name: `Report ${n} ${uniq}`, email: `reports+${uniq}-${n}@example.test`, phone: `98${String(Date.now()).slice(-8)}` } });
  userIds.push(user.id);
  return user;
}

type Spec = {
  userId: string;
  amount: number;
  at: number;
  method?: "COD" | "RAZORPAY";
  paid?: boolean;
  status?: string;
  gst?: number | null;
  address?: Record<string, unknown>;
  shippingCost?: number;
  coupon?: Record<string, unknown> | null;
};

async function addOrder(s: Spec) {
  const order = await prisma.order.create({
    data: {
      invoiceId: invoice++,
      userId: s.userId,
      subTotal: new Prisma.Decimal(s.amount),
      amount: new Prisma.Decimal(s.amount),
      productQty: 1,
      paymentMethod: s.method ?? "COD",
      paymentStatus: s.paid ? "PAID" : "UNPAID",
      orderStatus: (s.status ?? "PENDING") as never,
      gstPercent: s.gst === undefined || s.gst === null ? null : new Prisma.Decimal(s.gst),
      orderAddress: (s.address ?? { name: "Report Test", state: "Rajasthan", city: "Jaipur", zipCode: "302001" }) as Prisma.InputJsonValue,
      shippingMethod: { name: "Standard delivery", type: "flat_cost", cost: s.shippingCost ?? 0 },
      ...(s.coupon && { coupon: s.coupon as Prisma.InputJsonValue }),
      createdAt: new Date(s.at),
    },
  });
  orderIds.push(order.id);
  return order;
}

// ---------- CSV ----------
type Csv = { status: number; raw: Buffer; text: string; lines: string[]; headers: Record<string, string>; body: any };
/**
 * Downloads go through one long-lived server with fetch rather than supertest: supertest's throwaway server per
 * request intermittently reset the larger chunked downloads here (ECONNRESET), while the server had sent them in full.
 */
async function getCsv(path: string): Promise<Csv> {
  const res = await fetch(`${baseUrl}${path}`, { headers: { Authorization: `Bearer ${adminToken}` } });
  // Raw bytes, so the BOM is checked as sent rather than after text decoding.
  const raw = Buffer.from(await res.arrayBuffer());
  const text = raw.toString("utf8");
  const headers = Object.fromEntries(res.headers.entries());
  const body = headers["content-type"]?.includes("json") ? JSON.parse(text) : undefined;
  // Every line ends with CRLF, so the split leaves one empty string at the end.
  const lines = text.split("\r\n");
  return { status: res.status, raw, text, lines, headers, body };
}
const rowsFor = (csv: Csv, invoiceIds: number[]) => csv.lines.slice(1).filter((l) => invoiceIds.some((id) => l.startsWith(`${id},`)));
const invoiceOf = (line: string) => Number(line.split(",")[0]);

beforeAll(async () => {
  admin = request.agent(app);
  buyer = request.agent(app);
  const login = await admin.post("/api/auth/login").send({ email: "admin@sawariyajewels.com", password: "admin123" });
  expect(login.status).toBe(200);
  adminToken = login.body.token;
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  expect((await buyer.post("/api/auth/login").send({ email: "collector@gmail.com", password: "user123" })).status).toBe(200);
  const setting = await prisma.generalSetting.findFirst({ select: { id: true, gstin: true, gstPercent: true, timeZone: true } });
  tz = setting?.timeZone || "Asia/Kolkata";
  if (setting) originalSetting = { id: setting.id, gstin: setting.gstin, gstPercent: setting.gstPercent };
});

afterAll(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  if (orderIds.length) await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  if (userIds.length) await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  if (originalSetting) {
    await prisma.generalSetting.update({ where: { id: originalSetting.id }, data: { gstin: originalSetting.gstin, gstPercent: originalSetting.gstPercent } });
  }
});

describe("access", () => {
  const paths = [
    "/api/admin/reports/gst",
    "/api/admin/reports/gst.csv",
    "/api/admin/reports/orders.csv?from=2026-01-01&to=2026-01-02",
    "/api/admin/reports/customers",
    "/api/admin/reports/customers.csv",
    "/api/admin/reports/cod",
    "/api/admin/reports/cod/unreconciled",
    "/api/admin/reports/cod/unreconciled.csv",
  ];
  it("needs a login", async () => {
    for (const p of paths) expect((await request(app).get(p)).status, p).toBe(401);
  });
  it("is for admins only", async () => {
    for (const p of paths) expect((await buyer.get(p)).status, p).toBe(403);
  });
});

describe("validation", () => {
  const bad = async (path: string, key: string) => {
    const res = await admin.get(path);
    expect(res.status, path).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errors[key], `${path} → ${JSON.stringify(res.body.errors)}`).toBeTruthy();
    return res;
  };
  it("rejects bad export dates", async () => {
    await bad("/api/admin/reports/orders.csv?from=2026-02-30&to=2026-03-01", "query.from");
    await bad("/api/admin/reports/orders.csv?to=2026-03-01", "query.from");
    await bad("/api/admin/reports/orders.csv?from=2026-1-01&to=2026-03-01", "query.from");
    const reversed = await bad("/api/admin/reports/orders.csv?from=2026-03-02&to=2026-03-01", "query.to");
    expect(reversed.body.message).toBe("The From date must be on or before the To date");
    const long = await bad("/api/admin/reports/orders.csv?from=2025-01-01&to=2026-02-05", "query.to");
    expect(long.body.message).toBe("Export at most 366 days at a time");
    await bad("/api/admin/reports/orders.csv?from=2026-01-01&to=2026-01-02&status=LOST", "query.status");
    await bad("/api/admin/reports/orders.csv?from=2026-01-01&to=2026-01-02&paymentMethod=CARD", "query.paymentMethod");
  });
  it("allows exactly 366 days", async () => {
    const res = await getCsv("/api/admin/reports/orders.csv?from=2001-01-01&to=2002-01-01");
    expect(res.status).toBe(200);
  });
  it("rejects bad report options", async () => {
    await bad("/api/admin/reports/gst?month=2026-13", "query.month");
    await bad("/api/admin/reports/gst.csv?month=26-01", "query.month");
    await bad("/api/admin/reports/customers?range=45", "query.range");
    await bad("/api/admin/reports/customers.csv?range=7", "query.range");
    await bad("/api/admin/reports/cod?days=7", "query.days");
    await bad("/api/admin/reports/cod/unreconciled?page=0", "query.page");
  });
});

describe("csv helper", () => {
  it("quotes text, neutralises formulas and leaves numbers alone", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    expect(csvCell(true)).toBe("Yes");
    expect(csvCell(false)).toBe("No");
    expect(csvCell(-5)).toBe("-5");
    expect(csvCell(10.005)).toBe("10.01");
    expect(csvCell(1234.5)).toBe("1234.5");
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell("=1+1")).toBe(`"'=1+1"`);
    expect(csvCell("+91")).toBe(`"'+91"`);
    expect(csvCell("-2")).toBe(`"'-2"`);
    expect(csvCell("@SUM(A1)")).toBe(`"'@SUM(A1)"`);
    expect(csvCell("\tx")).toBe(`"'\tx"`);
    expect(csvCell("\rx")).toBe(`"'\rx"`);
    expect(csvCell("line\nbreak")).toBe('"line\nbreak"');
    expect(csvRow(["a", 1, null])).toBe('"a",1,\r\n');
  });
});

describe("gstSplit", () => {
  it("splits intra-state, inter-state and unknown places", () => {
    expect(gstSplit(1030, 3, "08", "Rajasthan")).toMatchObject({ supply: "intra", placeCode: "08", total: 103000, taxable: 100000, cgst: 1500, sgst: 1500, igst: 0, unassigned: 0 });
    expect(gstSplit(1030, 3, "08", "Maharashtra")).toMatchObject({ supply: "inter", placeCode: "27", taxable: 100000, cgst: 0, sgst: 0, igst: 3000 });
    expect(gstSplit(1030, 3, "08", "Atlantis")).toMatchObject({ supply: "unknown", placeCode: null, taxable: 100000, unassigned: 3000, igst: 0 });
    expect(gstSplit(1030, 3, null, "Rajasthan")).toMatchObject({ supply: "unknown", unassigned: 3000 });
    expect(gstSplit(1031, 3, "08", "Rajasthan")).toMatchObject({ taxable: 100097, cgst: 1501, sgst: 1502 });
    expect(gstSplit(1031, 0, "08", "Rajasthan")).toMatchObject({ rate: 0, total: 103100, taxable: 103100, cgst: 0, sgst: 0, igst: 0, unassigned: 0 });
    expect(gstSplit(500, -3, "08", "Rajasthan")).toMatchObject({ rate: 0, taxable: 50000 });
    expect(gstStateCode("  Jammu & Kashmir ")).toBe("01");
  });

  it("rounds exactly like the printed bill did", () => {
    // The bill's formula before it moved to shared-types.
    const bill = (amount: number, rate: number, seller: string, state: string) => {
      const total = Math.round(amount * 100);
      const taxable = Math.round(total / (1 + rate / 100));
      const tax = total - taxable;
      const place = gstStateCode(state);
      if (!place) return { taxable, cgst: 0, sgst: 0, igst: 0, unassigned: tax };
      if (place !== seller) return { taxable, cgst: 0, sgst: 0, igst: tax, unassigned: 0 };
      const half = Math.floor(tax / 2);
      return { taxable, cgst: half, sgst: tax - half, igst: 0, unassigned: 0 };
    };
    for (const rate of [3, 5, 12, 18, 0.25]) {
      for (let paise = 1; paise < 400_000; paise += 997) {
        const amount = paise / 100;
        for (const state of ["Rajasthan", "Kerala", "Nowhere"]) {
          const s = gstSplit(amount, rate, "08", state);
          expect({ taxable: s.taxable, cgst: s.cgst, sgst: s.sgst, igst: s.igst, unassigned: s.unassigned }).toEqual(bill(amount, rate, "08", state));
          expect(s.taxable + s.cgst + s.sgst + s.igst + s.unassigned).toBe(s.total);
        }
      }
    }
  });
});

// ---------- GST report and orders export (isolated in 2003-06 / 2003-07) ----------
type GstFixture = { inv: number; sale: boolean; julyFirst: boolean; method: "COD" | "RAZORPAY"; status: string };
const gst: Record<string, GstFixture> = {};
let gstUser: { id: string; email: string; name: string };

describe("GST report", () => {
  type Report = any;
  const report = async (month: string): Promise<Report> => {
    const res = await admin.get(`/api/admin/reports/gst?month=${month}`);
    expect(res.status).toBe(200);
    return res.body.data;
  };
  let before: Report;
  let beforeJune: Report;

  beforeAll(async () => {
    await prisma.generalSetting.update({ where: { id: originalSetting!.id }, data: { gstin: "08ABCDE1234F1Z5", gstPercent: 3 } });
    before = await report("2003-07");
    beforeJune = await report("2003-06");
    gstUser = await addUser("gst");
    const add = async (key: string, s: Omit<Spec, "userId">, sale: boolean) => {
      const o = await addOrder({ userId: gstUser.id, ...s });
      gst[key] = { inv: o.invoiceId, sale, julyFirst: storeDate(s.at) === "2003-07-01", method: s.method ?? "COD", status: s.status ?? "PENDING" };
    };
    await add(
      "rajasthan",
      {
        amount: 1030,
        gst: 3,
        at: at(2003, 7, 1, 0, 30),
        shippingCost: 30,
        coupon: { code: "SAVE10", name: "Save", discountType: "amount", discount: 10, calculatedDiscount: 10 },
        address: { name: 'Ravi "R" Kumar', email: "ravi@example.test", phone: "9876543210", state: "Rajasthan", city: "Jaipur", zipCode: "302001" },
      },
      true
    );
    await add("maharashtra", { amount: 2060, gst: 3, method: "RAZORPAY", paid: true, status: "DELIVERED", at: at(2003, 7, 1, 10), address: { name: "Mona", state: "Maharashtra", city: "Pune" } }, true);
    await add("atlantis", { amount: 103, gst: 3, at: at(2003, 7, 15), address: { name: "Atl", state: "Atlantis", city: "Sunken" } }, true);
    await add("untaxed", { amount: 500, gst: null, at: at(2003, 7, 20) }, true);
    await add("cancelled", { amount: 999, gst: 3, status: "CANCELED", at: at(2003, 7, 1, 13) }, false);
    await add("unpaidOnline", { amount: 777, gst: 3, method: "RAZORPAY", at: at(2003, 7, 1, 14) }, false);
    await add("june", { amount: 1030, gst: 3, at: at(2003, 6, 30, 23, 30) }, true);
    // Not sales, so they test the export's day boundaries without touching the GST figures.
    await add("lastMinute", { amount: 50, method: "RAZORPAY", at: at(2003, 7, 1, 23, 59) }, false);
    await add("nextDay", { amount: 60, method: "RAZORPAY", at: at(2003, 7, 2, 0, 0) }, false);
    await add(
      "formula",
      { amount: 70, method: "RAZORPAY", at: at(2003, 7, 1, 15), address: { name: '=HYPERLINK("x")', phone: "+919999999999", state: "Rajasthan", city: "Jaipur" } },
      false
    );
  });

  it("totals only the month's sales, split by rate and place", async () => {
    const after = await report("2003-07");
    expect(after).toMatchObject({ month: "2003-07", timeZone: tz, configured: true });
    expect(after.seller).toMatchObject({ gstin: "08ABCDE1234F1Z5", stateCode: "08", state: "Rajasthan" });

    // Four sales in July: Rajasthan 1030, Maharashtra 2060, Atlantis 103 (all 3%) and Rajasthan 500 with no saved rate.
    const d = (k: string) => Math.round((after.totals[k] - before.totals[k]) * 100) / 100;
    expect(d("orders")).toBe(4);
    expect(d("taxable")).toBe(1000 + 2000 + 100 + 500);
    expect(d("cgst")).toBe(15);
    expect(d("sgst")).toBe(15);
    expect(d("igst")).toBe(60);
    expect(d("unassigned")).toBe(3);
    expect(d("total")).toBe(1030 + 2060 + 103 + 500);
    expect(after.untaxedOrders - before.untaxedOrders).toBe(1);
    expect(after.unknownPlaceOrders - before.unknownPlaceOrders).toBe(1);

    const row = (r: Report, list: "byRate" | "byPlace", id: string) => r[list].find((x: any) => x.id === id) ?? { orders: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, unassigned: 0, total: 0 };
    const delta = (list: "byRate" | "byPlace", id: string, k: string) => Math.round((row(after, list, id)[k] - row(before, list, id)[k]) * 100) / 100;
    expect(delta("byRate", "3", "orders")).toBe(3);
    expect(delta("byRate", "3", "taxable")).toBe(3100);
    expect(delta("byRate", "0", "orders")).toBe(1);
    expect(delta("byRate", "0", "taxable")).toBe(500);
    expect(delta("byRate", "0", "cgst")).toBe(0);
    expect(after.byRate.map((r: any) => r.rate)).toEqual([...after.byRate.map((r: any) => r.rate)].sort((a, b) => b - a));

    expect(row(after, "byPlace", "08")).toMatchObject({ state: "Rajasthan", stateCode: "08", supply: "intra" });
    expect(row(after, "byPlace", "27")).toMatchObject({ state: "Maharashtra", stateCode: "27", supply: "inter" });
    expect(row(after, "byPlace", "unknown")).toMatchObject({ state: "Not recognised", stateCode: null, supply: "unknown" });
    expect(after.byPlace[after.byPlace.length - 1].id).toBe("unknown");
    expect(delta("byPlace", "08", "cgst")).toBe(15);
    expect(delta("byPlace", "27", "igst")).toBe(60);
    expect(delta("byPlace", "unknown", "unassigned")).toBe(3);

    // 23:30 on 30 June store time is June, whatever the UTC date.
    const june = await report("2003-06");
    expect(june.totals.orders - beforeJune.totals.orders).toBe(1);
  });

  it("exports one row per sale order", async () => {
    const csv = await getCsv("/api/admin/reports/gst.csv?month=2003-07");
    expect(csv.status).toBe(200);
    expect(csv.headers["content-type"]).toMatch(/^text\/csv; charset=utf-8/);
    expect(csv.headers["content-disposition"]).toBe('attachment; filename="gst-orders-2003-07.csv"');
    expect(csv.headers["cache-control"]).toBe("no-store");
    expect([...csv.raw.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(csv.lines[0]).toBe(
      `${BOM}"Invoice no","Date","State","Place of supply code","GST rate %","Taxable value","CGST","SGST","IGST","Unassigned GST","Total"`
    );
    expect(csv.text.endsWith("\r\n")).toBe(true);
    expect(csv.text.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);

    const ours = Object.values(gst).map((g) => g.inv);
    const rows = rowsFor(csv, ours);
    const julySales = Object.entries(gst).filter(([k, g]) => g.sale && k !== "june").map(([, g]) => g.inv);
    expect(rows.map(invoiceOf).sort()).toEqual([...julySales].sort());
    expect(rows).toContain(`${gst.rajasthan.inv},"2003-07-01","Rajasthan","08",3,1000,15,15,0,0,1030`);
    expect(rows).toContain(`${gst.maharashtra.inv},"2003-07-01","Maharashtra","27",3,2000,0,0,60,0,2060`);
    expect(rows).toContain(`${gst.atlantis.inv},"2003-07-15","Atlantis",,3,100,0,0,0,3,103`);
    expect(rows).toContain(`${gst.untaxed.inv},"2003-07-20","Rajasthan","08",0,500,0,0,0,0,500`);
  });

  it("reports GST as not set up without a GSTIN", async () => {
    await prisma.generalSetting.update({ where: { id: originalSetting!.id }, data: { gstin: null } });
    try {
      const r = await report("2003-07");
      expect(r).toMatchObject({ configured: false, byRate: [], byPlace: [], untaxedOrders: 0, unknownPlaceOrders: 0 });
      expect(r.totals).toEqual({ orders: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, unassigned: 0, total: 0 });
      const csv = await getCsv("/api/admin/reports/gst.csv?month=2003-07");
      expect(csv.status).toBe(409);
      expect(csv.body).toMatchObject({ success: false, message: "GST is not set up. Add the store GSTIN in Settings first." });
    } finally {
      await prisma.generalSetting.update({ where: { id: originalSetting!.id }, data: { gstin: "08ABCDE1234F1Z5" } });
    }
  });

  it("defaults to the current store month", async () => {
    const res = await admin.get("/api/admin/reports/gst");
    expect(res.status).toBe(200);
    expect(res.body.data.month).toBe(storeDate().slice(0, 7));
  });
});

describe("orders export", () => {
  const HEADER =
    '"Invoice no","Order date","Customer name","Email","Phone","City","State","Pincode","Items","Subtotal","Shipping","COD fee","Gift wrap","Coupon code","Coupon discount","Prepaid discount","Total","Payment method","Payment status","Order status","Courier","Tracking no"';
  const ours = () => Object.values(gst).map((g) => g.inv);
  const julyFirst = () => Object.values(gst).filter((g) => g.julyFirst);

  it("exports every order of the store-zone days, cancelled ones too", async () => {
    const csv = await getCsv("/api/admin/reports/orders.csv?from=2003-07-01&to=2003-07-01");
    expect(csv.status).toBe(200);
    expect(csv.headers["content-type"]).toMatch(/text\/csv/);
    expect(csv.headers["content-disposition"]).toContain("orders-2003-07-01-to-2003-07-01.csv");
    expect(csv.headers["access-control-expose-headers"]).toBe("Content-Disposition");
    expect(csv.lines[0]).toBe(BOM + HEADER);
    const rows = rowsFor(csv, ours());
    expect(rows.map(invoiceOf).sort()).toEqual(julyFirst().map((g) => g.inv).sort());
    expect(rows.map(invoiceOf)).toContain(gst.cancelled.inv);
    expect(rows.map(invoiceOf)).toContain(gst.lastMinute.inv);
    expect(rows.map(invoiceOf)).not.toContain(gst.june.inv);
    expect(rows.map(invoiceOf)).not.toContain(gst.nextDay.inv);
    // Oldest first.
    expect(rows.map(invoiceOf)[0]).toBe(gst.rajasthan.inv);

    expect(rows).toContain(
      `${gst.rajasthan.inv},"2003-07-01 00:30","Ravi ""R"" Kumar","ravi@example.test","9876543210","Jaipur","Rajasthan","302001",1,1030,30,0,0,"SAVE10",10,0,1030,"COD","Unpaid","Pending",,`
    );
    const cancelled = rows.find((l) => invoiceOf(l) === gst.cancelled.inv)!;
    expect(cancelled).toContain(`"Canceled"`);
    // No email in the address: the account's email is used.
    expect(rows.find((l) => invoiceOf(l) === gst.maharashtra.inv)).toContain(`"Mona","${gstUser.email}"`);
    expect(rows.find((l) => invoiceOf(l) === gst.maharashtra.inv)).toContain(`"RAZORPAY","Paid","Delivered"`);
  });

  it("neutralises spreadsheet formulas", async () => {
    const csv = await getCsv("/api/admin/reports/orders.csv?from=2003-07-01&to=2003-07-01");
    const line = rowsFor(csv, [gst.formula.inv])[0];
    expect(line).toContain(`"'=HYPERLINK(""x"")"`);
    expect(line).toContain(`"'+919999999999"`);
  });

  it("filters by status and payment method", async () => {
    const cancelled = await getCsv("/api/admin/reports/orders.csv?from=2003-07-01&to=2003-07-01&status=CANCELED");
    expect(cancelled.headers["content-disposition"]).toContain("orders-2003-07-01-to-2003-07-01-canceled.csv");
    expect(rowsFor(cancelled, ours()).map(invoiceOf)).toEqual([gst.cancelled.inv]);

    const online = await getCsv("/api/admin/reports/orders.csv?from=2003-07-01&to=2003-07-01&paymentMethod=RAZORPAY");
    expect(online.headers["content-disposition"]).toContain("orders-2003-07-01-to-2003-07-01-razorpay.csv");
    const expected = julyFirst().filter((g) => g.method === "RAZORPAY").map((g) => g.inv);
    expect(rowsFor(online, ours()).map(invoiceOf).sort()).toEqual(expected.sort());

    const both = await getCsv("/api/admin/reports/orders.csv?from=2003-07-01&to=2003-07-01&status=DELIVERED&paymentMethod=RAZORPAY");
    expect(both.headers["content-disposition"]).toContain("-delivered-razorpay.csv");
    expect(rowsFor(both, ours()).map(invoiceOf)).toEqual([gst.maharashtra.inv]);
  });

  it("returns just the header for an empty range", async () => {
    const csv = await getCsv("/api/admin/reports/orders.csv?from=2001-03-01&to=2001-03-02");
    expect(csv.status).toBe(200);
    expect(csv.text).toBe(`${BOM}${HEADER}\r\n`);
  });

  it("streams a full 90-day export across many batches", async () => {
    const to = storeDate();
    const fromT = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10)) - 89 * DAY;
    const from = new Date(fromT).toISOString().slice(0, 10);
    const start = new Date(fromWall(fromT));
    const end = new Date(fromWall(Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10)) + DAY));
    const expected = await prisma.order.count({ where: { createdAt: { gte: start, lt: end } } });
    const csv = await getCsv(`/api/admin/reports/orders.csv?from=${from}&to=${to}`);
    expect(csv.status).toBe(200);
    const dataLines = csv.lines.slice(1, -1);
    expect(csv.lines[csv.lines.length - 1]).toBe("");
    expect(dataLines.length).toBe(expected);
    // Every invoice once: keyset paging neither skips nor repeats rows at batch edges.
    expect(new Set(dataLines.map(invoiceOf)).size).toBe(expected);
  }, 60_000);
});

// ---------- customers ----------
describe("customers report", () => {
  type CR = any;
  const report = async (range: string): Promise<CR> => {
    const res = await admin.get(`/api/admin/reports/customers?range=${range}`);
    expect(res.status).toBe(200);
    return res.body.data;
  };
  let before30: CR;
  let beforeAll_: CR;
  let users: Record<"a" | "b" | "c" | "d", { id: string; email: string; name: string }>;
  let topState: string;

  beforeAll(async () => {
    before30 = await report("30");
    beforeAll_ = await report("all");
    topState = before30.byState[0]?.state ?? "Rajasthan";
    users = { a: await addUser("a"), b: await addUser("b"), c: await addUser("c"), d: await addUser("d") };
    const now = Date.now();
    await addOrder({ userId: users.a.id, amount: 50_000_000, at: now - MIN, address: { name: "Big A", state: `Teststate ${uniq}`, city: "X" } });
    // Different case and spacing of the busiest state: grouped with it.
    const bState = `  ${topState.toUpperCase()} `;
    await addOrder({ userId: users.b.id, amount: 1000, at: now - 3 * DAY, address: { name: "B", state: bState } });
    await addOrder({ userId: users.b.id, amount: 2000, method: "RAZORPAY", paid: true, at: now - 9 * DAY, address: { name: "B", state: bState } });
    // Own state, so these never land in the busiest state checked below (that can be the default Rajasthan).
    const cAddress = { name: "C", state: `Teststate C ${uniq}`, city: "Y" };
    await addOrder({ userId: users.c.id, amount: 300, at: now - 400 * DAY, address: cAddress });
    await addOrder({ userId: users.c.id, amount: 400, at: now - HOUR, address: cAddress });
    await addOrder({ userId: users.d.id, amount: 900, status: "CANCELED", at: now - HOUR });
  });

  it("counts new, returning and repeat customers over a rolling window", async () => {
    const after = await report("30");
    expect(after.range).toBe("30");
    expect(Math.abs(Date.parse(after.since) - (Date.now() - 30 * DAY))).toBeLessThan(5 * MIN);
    const d = (k: string) => Math.round((after.summary[k] - before30.summary[k]) * 100) / 100;
    expect(d("activeCustomers")).toBe(3);
    expect(d("newCustomers")).toBe(2);
    expect(d("returningCustomers")).toBe(1);
    expect(d("repeatCustomers")).toBe(2);
    expect(d("orders")).toBe(4);
    expect(d("spend")).toBe(50_000_000 + 3000 + 400);

    expect(after.top.length).toBeLessThanOrEqual(20);
    expect(after.top[0]).toMatchObject({ id: users.a.id, email: users.a.email, orders: 1, spend: 50_000_000 });
    expect(Date.parse(after.top[0].lastOrderAt)).toBeGreaterThan(Date.now() - 5 * MIN);
    expect(after.top.find((t: any) => t.id === users.d.id)).toBeUndefined();

    expect(after.byState.length).toBeLessThanOrEqual(15);
    const sb = (r: CR) => r.byState.find((s: any) => s.id === topState.trim().toLowerCase()) ?? { orders: 0, customers: 0, spend: 0 };
    expect(sb(after).orders - sb(before30).orders).toBe(2);
    expect(sb(after).customers - sb(before30).customers).toBe(1);
    expect(after.byState.every((s: any) => s.id === s.id.trim().toLowerCase() && s.id !== "")).toBe(true);
    const orders = after.byState.map((s: any) => s.orders);
    expect(orders).toEqual([...orders].sort((a: number, b: number) => b - a));
  });

  it("treats every active customer as new over all time", async () => {
    const after = await report("all");
    expect(after.since).toBeNull();
    expect(after.summary.newCustomers - beforeAll_.summary.newCustomers).toBe(3);
    expect(after.summary.activeCustomers - beforeAll_.summary.activeCustomers).toBe(3);
    expect(after.summary.returningCustomers).toBe(0);
    expect(after.summary.orders - beforeAll_.summary.orders).toBe(5);
  });

  it("exports the ranking as CSV", async () => {
    const csv = await getCsv("/api/admin/reports/customers.csv?range=30");
    expect(csv.status).toBe(200);
    expect(csv.headers["content-disposition"]).toContain("top-customers-30-days.csv");
    expect(csv.lines[0]).toBe(`${BOM}"Rank","Customer name","Email","Phone","Orders","Spend","Average order value","Last order date"`);
    const a = await prisma.user.findUniqueOrThrow({ where: { id: users.a.id } });
    expect(csv.lines[1]).toBe(`1,"${a.name}","${a.email}","${a.phone}",1,50000000,50000000,"${storeDate(Date.now() - MIN)}"`);
    const b = csv.lines.find((l) => l.includes(users.b.email))!;
    expect(b).toMatch(/,2,3000,1500,"/);
    expect(csv.lines.length - 2).toBeLessThanOrEqual(1000);

    const all = await getCsv("/api/admin/reports/customers.csv?range=all");
    expect(all.headers["content-disposition"]).toContain("top-customers-all-time.csv");
    const def = await getCsv("/api/admin/reports/customers.csv");
    expect(def.headers["content-disposition"]).toContain("top-customers-90-days.csv");
  });
});

// ---------- cash on delivery ----------
describe("cash on delivery report", () => {
  type CodR = any;
  const report = async (days?: number): Promise<CodR> => {
    const res = await admin.get(`/api/admin/reports/cod${days ? `?days=${days}` : ""}`);
    expect(res.status).toBe(200);
    return res.body.data;
  };
  let before: CodR;
  let before90: CodR;
  const old: { id: string; invoiceId: number; createdAt: Date }[] = [];
  const codState = `Codstate ${uniq}`;
  const tinyState = `Tinystate ${uniq}`;
  const pincode = `99${String(Math.floor(Math.random() * 10_000)).padStart(4, "0")}`;
  const tinyPincode = `98${String(Math.floor(Math.random() * 10_000)).padStart(4, "0")}`;

  beforeAll(async () => {
    before = await report(30);
    before90 = await report(90);
    const u = await addUser("cod");
    for (const [i, amount] of [101, 202, 303].entries()) {
      const o = await addOrder({
        userId: u.id,
        amount,
        status: "DELIVERED",
        at: at(2002, 3, 1 + i, 9),
        address: { name: i === 0 ? "" : `Old ${i}`, phone: "9000000000", state: "Rajasthan", city: "Jaipur", zipCode: "302001" },
      });
      await prisma.order.update({ where: { id: o.id }, data: { courierName: "Delhivery", trackingNumber: `AWB${uniq}${i}` } });
      old.push(o);
    }
    // Neither counts as cash to reconcile: one is paid, the other is online.
    await addOrder({ userId: u.id, amount: 404, status: "DELIVERED", paid: true, at: at(2002, 3, 1, 8) });
    await addOrder({ userId: u.id, amount: 505, method: "RAZORPAY", status: "DELIVERED", at: at(2002, 3, 1, 8) });

    const now = Date.now();
    for (let i = 0; i < 25; i++) {
      await addOrder({ userId: u.id, amount: 100, status: i < 20 ? "CANCELED" : "PENDING", at: now - (i + 1) * MIN, address: { name: "C", state: codState, city: "Codcity", zipCode: pincode } });
    }
    for (let i = 0; i < 4; i++) {
      await addOrder({ userId: u.id, amount: 100, status: "CANCELED", at: now - (i + 1) * MIN, address: { name: "T", state: tinyState, city: "Tiny", zipCode: tinyPincode } });
    }
    // Online orders never count as COD cancellations.
    await addOrder({ userId: u.id, amount: 100, method: "RAZORPAY", status: "CANCELED", at: now - MIN, address: { name: "C", state: codState, city: "Codcity", zipCode: pincode } });
    // Older than 30 days but inside 90.
    await addOrder({ userId: u.id, amount: 100, status: "CANCELED", at: now - 45 * DAY, address: { name: "C", state: codState, city: "Codcity", zipCode: pincode } });
  });

  it("sums delivered COD orders not yet paid", async () => {
    const after = await report();
    expect(after.days).toBe(30);
    expect(after.unreconciled.orders - before.unreconciled.orders).toBe(3);
    expect(Math.round((after.unreconciled.amount - before.unreconciled.amount) * 100) / 100).toBe(606);
    expect(Date.parse(after.unreconciled.oldestAt)).toBeLessThanOrEqual(old[0].createdAt.getTime());
  });

  it("works out COD cancellation rates by state and pincode", async () => {
    const after = await report(30);
    expect(after.window.orders - before.window.orders).toBe(29);
    expect(after.window.cancelled - before.window.cancelled).toBe(24);
    expect(after.window.rate).toBe(Math.round((after.window.cancelled / after.window.orders) * 10_000) / 10_000);

    const st = after.byState.find((s: any) => s.state === codState);
    expect(st).toEqual({ id: codState.toLowerCase(), state: codState, orders: 25, cancelled: 20, rate: 0.8 });
    expect(after.byState.find((s: any) => s.state === tinyState)).toBeUndefined();
    const pin = after.byPincode.find((p: any) => p.pincode === pincode);
    expect(pin).toEqual({ id: pincode, pincode, city: "Codcity", state: codState, orders: 25, cancelled: 20, rate: 0.8 });
    expect(after.byPincode.find((p: any) => p.pincode === tinyPincode)).toBeUndefined();
    expect(after.byState.length).toBeLessThanOrEqual(15);
    expect(after.byState.every((s: any) => s.orders >= 5 && s.cancelled > 0)).toBe(true);

    const wide = await report(90);
    expect(wide.days).toBe(90);
    expect(wide.window.orders - before90.window.orders).toBe(30);
    expect(wide.byState.find((s: any) => s.state === codState)).toMatchObject({ orders: 26, cancelled: 21 });
  });

  it("lists orders to reconcile, oldest first, 25 a page", async () => {
    const res = await admin.get("/api/admin/reports/cod/unreconciled");
    expect(res.status).toBe(200);
    expect(res.body.pagination).toMatchObject({ page: 1, limit: 25 });
    expect(res.body.data.length).toBeLessThanOrEqual(25);
    expect(res.body.data.slice(0, 3).map((r: any) => r.id)).toEqual(old.map((o) => o.id));
    expect(res.body.data[0]).toEqual({
      id: old[0].id,
      invoiceId: old[0].invoiceId,
      createdAt: old[0].createdAt.toISOString(),
      customerName: `Report cod ${uniq}`,
      phone: "9000000000",
      city: "Jaipur",
      state: "Rajasthan",
      pincode: "302001",
      amount: 101,
      courierName: "Delhivery",
      trackingNumber: `AWB${uniq}0`,
    });
    expect(res.body.data[1].customerName).toBe("Old 1");

    const far = await admin.get("/api/admin/reports/cod/unreconciled?page=99999");
    expect(far.status).toBe(200);
    expect(far.body.pagination.page).toBe(far.body.pagination.totalPages);
  });

  it("exports orders to reconcile", async () => {
    const csv = await getCsv("/api/admin/reports/cod/unreconciled.csv");
    expect(csv.status).toBe(200);
    expect(csv.headers["content-disposition"]).toContain(`cod-to-reconcile-${storeDate()}.csv`);
    expect(csv.lines[0]).toBe(`${BOM}"Invoice no","Order date","Customer name","Phone","City","State","Pincode","Amount","Courier","Tracking no","Days since order"`);
    const rows = rowsFor(csv, old.map((o) => o.invoiceId));
    expect(rows.map(invoiceOf)).toEqual(old.map((o) => o.invoiceId));
    const age = Math.round((Date.UTC(+storeDate().slice(0, 4), +storeDate().slice(5, 7) - 1, +storeDate().slice(8, 10)) - Date.UTC(2002, 2, 2)) / DAY);
    expect(rows[1]).toBe(`${old[1].invoiceId},"2002-03-02 09:00","Old 1","9000000000","Jaipur","Rajasthan","302001",202,"Delhivery","AWB${uniq}1",${age}`);
  });
});
