import { prisma, Prisma } from "@ecommerce/database";
import {
  GST_STATE_NAMES,
  gstSplit,
  REPORT_TOP_CANCELLATIONS,
  REPORT_TOP_CUSTOMERS,
  REPORT_TOP_STATES,
  CANCELLATION_MIN_ORDERS,
  type CancellationByPincode,
  type CancellationByState,
  type CodReport,
  type CodUnreconciledRow,
  type CustomerReport,
  type CustomerReportRange,
  type GstPlaceRow,
  type GstRateRow,
  type GstReport,
  type GstSplit,
  type GstTotals,
  type ReportOrdersExportQuery,
} from "@ecommerce/shared-types";
import type { CsvValue } from "../utils/csv";
import { isSale, storeTimeZone } from "./dashboard.service";

const PAGE_SIZE = 25;
const BATCH_SIZE = 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// Qualified with the alias because some queries join "User", which also has createdAt.
const localAt = (tz: string) => Prisma.sql`((o."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz})`;
const utcStartOfDay = (day: string, tz: string) => Prisma.sql`((${day}::date)::timestamp AT TIME ZONE ${tz}) AT TIME ZONE 'UTC'`;
const sale = isSale(Prisma.sql`o`);

const num = (v: unknown) => Number(v ?? 0);
const money = (v: unknown) => Math.round(num(v) * 100) / 100;
const ratio = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 10_000) / 10_000 : 0);
const humanize = (value: string) => {
  const s = value.toLowerCase().replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const paidLabel = (status: string) => (status === "PAID" ? "Paid" : "Unpaid");
const blankToNull = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);

/** Today's date (YYYY-MM-DD) or month (YYYY-MM) on the store's clock. */
const storeToday = (tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const storeMonth = (tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit" }).format(new Date());

type Keyed = { _at: Date; _id: string };

/**
 * Walks a query in (createdAt, id) order, `size` rows at a time, so big exports never hold the whole table in memory.
 * `page` must filter with `after`, end with ORDER BY o."createdAt", o.id LIMIT size and select "_at" and "_id".
 */
async function* batches<T extends Keyed>(page: (after: Prisma.Sql, size: number) => Promise<T[]>, size = BATCH_SIZE): AsyncGenerator<T[]> {
  let after = Prisma.sql`TRUE`;
  for (;;) {
    const rows = await page(after, size);
    if (rows.length) yield rows;
    if (rows.length < size) return;
    const last = rows[rows.length - 1];
    after = Prisma.sql`(o."createdAt", o.id) > (${last._at}, ${last._id})`;
  }
}

async function* mapBatches<T, U>(source: AsyncIterable<T[]>, fn: (row: T) => U): AsyncGenerator<U[]> {
  for await (const rows of source) yield rows.map(fn);
}

// ---------------------------------------------------------------------------
// Orders export
// ---------------------------------------------------------------------------
export const ORDERS_CSV_HEADER = [
  "Invoice no", "Order date", "Customer name", "Email", "Phone", "City", "State", "Pincode", "Items", "Subtotal", "Shipping", "COD fee", "Gift wrap",
  "Coupon code", "Coupon discount", "Prepaid discount", "Total", "Payment method", "Payment status", "Order status", "Courier", "Tracking no",
];

interface OrderExportRow extends Keyed {
  invoiceId: number;
  at: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  items: number;
  subTotal: Prisma.Decimal;
  shipping: Prisma.Decimal;
  codFee: Prisma.Decimal;
  giftWrapFee: Prisma.Decimal;
  couponCode: string | null;
  couponDiscount: Prisma.Decimal;
  prepaidDiscount: Prisma.Decimal;
  amount: Prisma.Decimal;
  paymentMethod: string;
  paymentStatus: string;
  orderStatus: string;
  courierName: string | null;
  trackingNumber: string | null;
}

/** Every order placed on the store-zone days from..to (both included), cancelled ones too. */
export async function ordersExport(q: ReportOrdersExportQuery): Promise<AsyncGenerator<CsvValue[][]>> {
  const tz = await storeTimeZone();
  const filters = Prisma.sql`
    o."createdAt" >= ${utcStartOfDay(q.from, tz)}
    AND o."createdAt" < ((${q.to}::date + 1)::timestamp AT TIME ZONE ${tz}) AT TIME ZONE 'UTC'
    ${q.status ? Prisma.sql`AND o."orderStatus" = ${q.status}::"OrderStatus"` : Prisma.empty}
    ${q.paymentMethod ? Prisma.sql`AND o."paymentMethod" = ${q.paymentMethod}` : Prisma.empty}`;
  const rows = batches<OrderExportRow>(
    (after, size) => prisma.$queryRaw<OrderExportRow[]>`
      SELECT o."createdAt" AS "_at", o.id AS "_id", o."invoiceId",
             to_char(${localAt(tz)}, 'YYYY-MM-DD HH24:MI') AS at,
             coalesce(nullif(trim(o."orderAddress"->>'name'), ''), u.name) AS name,
             coalesce(nullif(trim(o."orderAddress"->>'email'), ''), u.email) AS email,
             o."orderAddress"->>'phone' AS phone, o."orderAddress"->>'city' AS city,
             o."orderAddress"->>'state' AS state, o."orderAddress"->>'zipCode' AS pincode,
             o."productQty" AS items, o."subTotal",
             coalesce((o."shippingMethod"->>'cost')::numeric, 0) AS shipping,
             o."codFee", o."giftWrapFee",
             o.coupon->>'code' AS "couponCode",
             coalesce((o.coupon->>'calculatedDiscount')::numeric, 0) AS "couponDiscount",
             o."prepaidDiscount", o.amount, o."paymentMethod",
             o."paymentStatus"::text AS "paymentStatus", o."orderStatus"::text AS "orderStatus",
             o."courierName", o."trackingNumber"
      FROM "Order" o JOIN "User" u ON u.id = o."userId"
      WHERE ${filters} AND ${after}
      ORDER BY o."createdAt", o.id LIMIT ${size}`
  );
  return mapBatches(rows, (r): CsvValue[] => [
    r.invoiceId, r.at, r.name, r.email, r.phone, r.city, r.state, r.pincode, r.items,
    money(r.subTotal), money(r.shipping), money(r.codFee), money(r.giftWrapFee), r.couponCode, money(r.couponDiscount), money(r.prepaidDiscount),
    money(r.amount), r.paymentMethod, paidLabel(r.paymentStatus), humanize(r.orderStatus), r.courierName, r.trackingNumber,
  ]);
}

// ---------------------------------------------------------------------------
// GST
// ---------------------------------------------------------------------------
export const GST_CSV_HEADER = ["Invoice no", "Date", "State", "Place of supply code", "GST rate %", "Taxable value", "CGST", "SGST", "IGST", "Unassigned GST", "Total"];

interface GstOrderRow extends Keyed {
  invoiceId: number;
  amount: Prisma.Decimal;
  gstPercent: Prisma.Decimal | null;
  state: string | null;
  day: string;
}

async function gstContext(month?: string) {
  const setting = await prisma.generalSetting.findFirst({ select: { gstin: true, legalName: true, timeZone: true } });
  const tz = setting?.timeZone || "Asia/Kolkata";
  const gstin = blankToNull(setting?.gstin);
  const sellerCode = gstin ? gstin.slice(0, 2) : null;
  return {
    tz,
    month: month ?? storeMonth(tz),
    gstin,
    legalName: setting?.legalName ?? null,
    sellerCode,
  };
}

/** Sale orders placed in the store-zone month, oldest first. */
function gstOrders(month: string, tz: string) {
  const first = `${month}-01`;
  return batches<GstOrderRow>(
    (after, size) => prisma.$queryRaw<GstOrderRow[]>`
      SELECT o."createdAt" AS "_at", o.id AS "_id", o."invoiceId", o.amount, o."gstPercent",
             o."orderAddress"->>'state' AS state, to_char(${localAt(tz)}, 'YYYY-MM-DD') AS day
      FROM "Order" o
      WHERE o."createdAt" >= ${utcStartOfDay(first, tz)}
        AND o."createdAt" < ((${first}::date + interval '1 month') AT TIME ZONE ${tz}) AT TIME ZONE 'UTC'
        AND ${sale} AND ${after}
      ORDER BY o."createdAt", o.id LIMIT ${size}`
  );
}

// The report deliberately does not fall back to today's settings rate: an order without a saved rate was sold untaxed.
const splitOrder = (r: GstOrderRow, sellerCode: string) => gstSplit(num(r.amount), num(r.gstPercent), sellerCode, r.state);

type Paise = Omit<GstTotals, "orders"> & { orders: number };
const zeroTotals = (): Paise => ({ orders: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, unassigned: 0, total: 0 });
function add(t: Paise, s: GstSplit) {
  t.orders++;
  t.taxable += s.taxable;
  t.cgst += s.cgst;
  t.sgst += s.sgst;
  t.igst += s.igst;
  t.unassigned += s.unassigned;
  t.total += s.total;
}
const rupees = (t: Paise): GstTotals => ({
  orders: t.orders,
  taxable: t.taxable / 100,
  cgst: t.cgst / 100,
  sgst: t.sgst / 100,
  igst: t.igst / 100,
  unassigned: t.unassigned / 100,
  total: t.total / 100,
});

export async function gstReport(month?: string): Promise<GstReport> {
  const ctx = await gstContext(month);
  const report: GstReport = {
    month: ctx.month,
    timeZone: ctx.tz,
    configured: !!ctx.gstin,
    seller: { gstin: ctx.gstin, legalName: ctx.legalName, stateCode: ctx.sellerCode, state: ctx.sellerCode ? GST_STATE_NAMES[ctx.sellerCode] ?? null : null },
    totals: rupees(zeroTotals()),
    byRate: [],
    byPlace: [],
    untaxedOrders: 0,
    unknownPlaceOrders: 0,
  };
  if (!ctx.gstin || !ctx.sellerCode) return report;

  const totals = zeroTotals();
  const byRate = new Map<string, Paise & { rate: number }>();
  const byPlace = new Map<string, Paise & { code: string | null }>();
  for await (const rows of gstOrders(ctx.month, ctx.tz)) {
    for (const r of rows) {
      const s = splitOrder(r, ctx.sellerCode);
      add(totals, s);
      const rateKey = String(s.rate);
      if (!byRate.has(rateKey)) byRate.set(rateKey, { ...zeroTotals(), rate: s.rate });
      add(byRate.get(rateKey)!, s);
      const placeKey = s.placeCode ?? "unknown";
      if (!byPlace.has(placeKey)) byPlace.set(placeKey, { ...zeroTotals(), code: s.placeCode });
      add(byPlace.get(placeKey)!, s);
      if (s.rate === 0) report.untaxedOrders++;
      if (s.placeCode === null) report.unknownPlaceOrders++;
    }
  }

  report.totals = rupees(totals);
  report.byRate = [...byRate.entries()]
    .map(([id, t]): GstRateRow => ({ id, rate: t.rate, ...rupees(t) }))
    .sort((a, b) => b.rate - a.rate);
  report.byPlace = [...byPlace.values()]
    .map(
      (t): GstPlaceRow => ({
        id: t.code ?? "unknown",
        stateCode: t.code,
        state: t.code ? GST_STATE_NAMES[t.code] ?? "Not recognised" : "Not recognised",
        supply: t.code === null ? "unknown" : t.code === ctx.sellerCode ? "intra" : "inter",
        ...rupees(t),
      })
    )
    .sort((a, b) => (a.stateCode === null ? 1 : 0) - (b.stateCode === null ? 1 : 0) || b.total - a.total);
  return report;
}

/** One CSV row per sale order of the month, or null when the store has no GSTIN. */
export async function gstCsvRows(month?: string): Promise<{ month: string; rows: AsyncGenerator<CsvValue[][]> } | null> {
  const ctx = await gstContext(month);
  if (!ctx.gstin || !ctx.sellerCode) return null;
  const sellerCode = ctx.sellerCode;
  return {
    month: ctx.month,
    rows: mapBatches(gstOrders(ctx.month, ctx.tz), (r): CsvValue[] => {
      const s = splitOrder(r, sellerCode);
      return [r.invoiceId, r.day, r.state, s.placeCode, s.rate, s.taxable / 100, s.cgst / 100, s.sgst / 100, s.igst / 100, s.unassigned / 100, s.total / 100];
    }),
  };
}

// ---------------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------------
export const CUSTOMERS_CSV_HEADER = ["Rank", "Customer name", "Email", "Phone", "Orders", "Spend", "Average order value", "Last order date"];

interface TopRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  orders: bigint;
  spend: Prisma.Decimal;
  last_at: Date;
  last_day: string;
}

/** Rolling window (the last N days up to now), like the dashboard's top lists. */
const windowStart = (range: CustomerReportRange) => (range === "all" ? new Date(0) : new Date(Date.now() - Number(range) * DAY_MS));

function topCustomers(since: Date, tz: string, limit: number) {
  return prisma.$queryRaw<TopRow[]>`
    SELECT o."userId" AS id, u.name, u.email, u.phone, COUNT(*) AS orders, SUM(o.amount) AS spend, MAX(o."createdAt") AS last_at,
           to_char((MAX(o."createdAt") AT TIME ZONE 'UTC') AT TIME ZONE ${tz}, 'YYYY-MM-DD') AS last_day
    FROM "Order" o JOIN "User" u ON u.id = o."userId"
    WHERE o."createdAt" >= ${since} AND ${sale}
    GROUP BY o."userId", u.name, u.email, u.phone
    ORDER BY spend DESC, orders DESC, o."userId" LIMIT ${limit}`;
}

/**
 * New: first sale ever falls in the window. Repeat: an active customer with 2+ sales ever (can overlap with new).
 * With "all" every active customer is new.
 */
export async function customerReport(range: CustomerReportRange, limit = REPORT_TOP_CUSTOMERS): Promise<CustomerReport> {
  const tz = await storeTimeZone();
  const since = windowStart(range);
  const [[summary], top, byState] = await Promise.all([
    prisma.$queryRaw<{ active: bigint; new_customers: bigint; repeat_customers: bigint; orders: Prisma.Decimal | bigint; spend: Prisma.Decimal }[]>`
      WITH per_user AS (
        SELECT o."userId", COUNT(*) AS lifetime, MIN(o."createdAt") AS first_at,
               COUNT(*) FILTER (WHERE o."createdAt" >= ${since}) AS win_orders,
               SUM(o.amount) FILTER (WHERE o."createdAt" >= ${since}) AS win_spend
        FROM "Order" o WHERE ${sale} GROUP BY o."userId")
      SELECT COUNT(*) FILTER (WHERE win_orders > 0) AS active,
             COUNT(*) FILTER (WHERE win_orders > 0 AND first_at >= ${since}) AS new_customers,
             COUNT(*) FILTER (WHERE win_orders > 0 AND lifetime >= 2) AS repeat_customers,
             COALESCE(SUM(win_orders), 0) AS orders, COALESCE(SUM(win_spend), 0) AS spend
      FROM per_user`,
    topCustomers(since, tz, limit),
    prisma.$queryRaw<{ id: string; state: string; orders: bigint; customers: bigint; spend: Prisma.Decimal }[]>`
      SELECT lower(trim(o."orderAddress"->>'state')) AS id, MIN(trim(o."orderAddress"->>'state')) AS state,
             COUNT(*) AS orders, COUNT(DISTINCT o."userId") AS customers, SUM(o.amount) AS spend
      FROM "Order" o
      WHERE o."createdAt" >= ${since} AND ${sale} AND coalesce(trim(o."orderAddress"->>'state'), '') <> ''
      GROUP BY 1
      ORDER BY orders DESC, spend DESC LIMIT ${REPORT_TOP_STATES}`,
  ]);
  const active = num(summary?.active);
  const fresh = num(summary?.new_customers);
  return {
    range,
    since: range === "all" ? null : since.toISOString(),
    summary: {
      activeCustomers: active,
      newCustomers: fresh,
      returningCustomers: active - fresh,
      repeatCustomers: num(summary?.repeat_customers),
      orders: num(summary?.orders),
      spend: money(summary?.spend),
    },
    top: top.map((r) => ({ id: r.id, name: r.name, email: r.email, orders: num(r.orders), spend: money(r.spend), lastOrderAt: r.last_at.toISOString() })),
    byState: byState.map((r) => ({ id: r.id, state: r.state, orders: num(r.orders), customers: num(r.customers), spend: money(r.spend) })),
  };
}

export async function customersCsvRows(range: CustomerReportRange, limit: number): Promise<AsyncGenerator<CsvValue[][]>> {
  const tz = await storeTimeZone();
  const rows = await topCustomers(windowStart(range), tz, limit);
  return (async function* () {
    yield rows.map((r, i): CsvValue[] => {
      const orders = num(r.orders);
      const spend = money(r.spend);
      return [i + 1, r.name, r.email, r.phone, orders, spend, orders ? money(spend / orders) : 0, r.last_day];
    });
  })();
}

// ---------------------------------------------------------------------------
// Cash on delivery
// ---------------------------------------------------------------------------
const UNRECONCILED = { paymentMethod: "COD", orderStatus: "DELIVERED", paymentStatus: "UNPAID" } as const;
const unreconciledSql = Prisma.sql`o."paymentMethod" = 'COD' AND o."orderStatus" = 'DELIVERED' AND o."paymentStatus" = 'UNPAID'`;
const cancelled = Prisma.sql`COUNT(*) FILTER (WHERE o."orderStatus" = 'CANCELED')`;

/**
 * Cancellation figures cover cash on delivery only: a failed online payment is not a parcel to chase.
 * There is no delivered-at column, so "oldest" is the earliest placed date.
 */
export async function codReport(days: number): Promise<CodReport> {
  const since = new Date(Date.now() - days * DAY_MS);
  const inWindow = Prisma.sql`o."paymentMethod" = 'COD' AND o."createdAt" >= ${since}`;
  const [[open], [win], byState, byPincode] = await Promise.all([
    prisma.$queryRaw<{ orders: bigint; amount: Prisma.Decimal | null; oldest: Date | null }[]>`
      SELECT COUNT(*) AS orders, SUM(o.amount) AS amount, MIN(o."createdAt") AS oldest FROM "Order" o WHERE ${unreconciledSql}`,
    prisma.$queryRaw<{ orders: bigint; cancelled: bigint }[]>`
      SELECT COUNT(*) AS orders, ${cancelled} AS cancelled FROM "Order" o WHERE ${inWindow}`,
    prisma.$queryRaw<{ id: string; state: string; orders: bigint; cancelled: bigint }[]>`
      SELECT lower(trim(o."orderAddress"->>'state')) AS id, MIN(trim(o."orderAddress"->>'state')) AS state,
             COUNT(*) AS orders, ${cancelled} AS cancelled
      FROM "Order" o
      WHERE ${inWindow} AND coalesce(trim(o."orderAddress"->>'state'), '') <> ''
      GROUP BY 1
      HAVING COUNT(*) >= ${CANCELLATION_MIN_ORDERS} AND ${cancelled} > 0
      ORDER BY cancelled DESC, ${cancelled}::float / COUNT(*) DESC, orders DESC LIMIT ${REPORT_TOP_CANCELLATIONS}`,
    prisma.$queryRaw<{ id: string; city: string | null; state: string | null; orders: bigint; cancelled: bigint }[]>`
      SELECT trim(o."orderAddress"->>'zipCode') AS id,
             MIN(nullif(trim(o."orderAddress"->>'city'), '')) AS city, MIN(nullif(trim(o."orderAddress"->>'state'), '')) AS state,
             COUNT(*) AS orders, ${cancelled} AS cancelled
      FROM "Order" o
      WHERE ${inWindow} AND coalesce(trim(o."orderAddress"->>'zipCode'), '') <> ''
      GROUP BY 1
      HAVING COUNT(*) >= ${CANCELLATION_MIN_ORDERS} AND ${cancelled} > 0
      ORDER BY cancelled DESC, ${cancelled}::float / COUNT(*) DESC, orders DESC LIMIT ${REPORT_TOP_CANCELLATIONS}`,
  ]);
  const winOrders = num(win?.orders);
  const winCancelled = num(win?.cancelled);
  return {
    days,
    unreconciled: { orders: num(open?.orders), amount: money(open?.amount), oldestAt: open?.oldest ? open.oldest.toISOString() : null },
    window: { orders: winOrders, cancelled: winCancelled, rate: ratio(winCancelled, winOrders) },
    byState: byState.map((r): CancellationByState => {
      const [orders, c] = [num(r.orders), num(r.cancelled)];
      return { id: r.id, state: r.state, orders, cancelled: c, rate: ratio(c, orders) };
    }),
    byPincode: byPincode.map((r): CancellationByPincode => {
      const [orders, c] = [num(r.orders), num(r.cancelled)];
      return { id: r.id, pincode: r.id, city: r.city, state: r.state, orders, cancelled: c, rate: ratio(c, orders) };
    }),
  };
}

type Address = { name?: string; phone?: string; city?: string; state?: string; zipCode?: string } | null;

/** Delivered COD orders not yet marked paid, oldest first, 25 a page (the page is clamped like the other admin lists). */
export async function codUnreconciled(page: number) {
  const total = await prisma.order.count({ where: UNRECONCILED });
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const rows = await prisma.order.findMany({
    where: UNRECONCILED,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    skip: (current - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    select: {
      id: true,
      invoiceId: true,
      createdAt: true,
      amount: true,
      orderAddress: true,
      courierName: true,
      trackingNumber: true,
      user: { select: { name: true } },
    },
  });
  const data = rows.map((r): CodUnreconciledRow => {
    const a = r.orderAddress as Address;
    return {
      id: r.id,
      invoiceId: r.invoiceId,
      createdAt: r.createdAt.toISOString(),
      customerName: blankToNull(a?.name) ?? r.user.name,
      phone: blankToNull(a?.phone),
      city: blankToNull(a?.city),
      state: blankToNull(a?.state),
      pincode: blankToNull(a?.zipCode),
      amount: money(r.amount),
      courierName: r.courierName,
      trackingNumber: r.trackingNumber,
    };
  });
  return { data, pagination: { page: current, limit: PAGE_SIZE, total, totalPages } };
}

export const COD_CSV_HEADER = ["Invoice no", "Order date", "Customer name", "Phone", "City", "State", "Pincode", "Amount", "Courier", "Tracking no", "Days since order"];

interface CodCsvRow extends Keyed {
  invoiceId: number;
  at: string;
  name: string;
  phone: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  amount: Prisma.Decimal;
  courierName: string | null;
  trackingNumber: string | null;
  age: number;
}

export async function codUnreconciledCsvRows(): Promise<{ day: string; rows: AsyncGenerator<CsvValue[][]> }> {
  const tz = await storeTimeZone();
  const rows = batches<CodCsvRow>(
    (after, size) => prisma.$queryRaw<CodCsvRow[]>`
      SELECT o."createdAt" AS "_at", o.id AS "_id", o."invoiceId",
             to_char(${localAt(tz)}, 'YYYY-MM-DD HH24:MI') AS at,
             coalesce(nullif(trim(o."orderAddress"->>'name'), ''), u.name) AS name,
             o."orderAddress"->>'phone' AS phone, o."orderAddress"->>'city' AS city,
             o."orderAddress"->>'state' AS state, o."orderAddress"->>'zipCode' AS pincode,
             o.amount, o."courierName", o."trackingNumber",
             ((now() AT TIME ZONE ${tz})::date - (${localAt(tz)})::date) AS age
      FROM "Order" o JOIN "User" u ON u.id = o."userId"
      WHERE ${unreconciledSql} AND ${after}
      ORDER BY o."createdAt", o.id LIMIT ${size}`
  );
  return {
    day: storeToday(tz),
    rows: mapBatches(rows, (r): CsvValue[] => [
      r.invoiceId, r.at, r.name, r.phone, r.city, r.state, r.pincode, money(r.amount), r.courierName, r.trackingNumber, num(r.age),
    ]),
  };
}
