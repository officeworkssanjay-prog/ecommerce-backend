import { prisma, Prisma, OrderStatus, Role } from "@ecommerce/database";
import { shippingProblemCount } from "./shipment.service";

/** Products with this many pieces or fewer (but more than 0) count as low on stock. */
export const LOW_STOCK_AT = 5;
/** A PENDING order older than this needs attention. */
export const STALE_PENDING_HOURS = 48;

/** The store's time zone, so "today" starts at the shop's midnight rather than the server's. */
export async function storeTimeZone(): Promise<string> {
  const setting = await prisma.generalSetting.findFirst({ select: { timeZone: true } });
  return setting?.timeZone || "Asia/Kolkata";
}

/** createdAt is stored as UTC without a zone; this turns it into the shop's local time. */
const localTime = (tz: string) => Prisma.sql`(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz})`;
const localNow = (tz: string) => Prisma.sql`(now() AT TIME ZONE ${tz})`;

const num = (v: unknown) => Number(v ?? 0);

/**
 * An order counts as a sale when it is not cancelled and is either cash on delivery or already paid;
 * an online order whose payment never went through is not a sale.
 */
export const isSale = (o = Prisma.sql`"Order"`) =>
  Prisma.sql`(${o}."orderStatus" <> 'CANCELED' AND (${o}."paymentMethod" = 'COD' OR ${o}."paymentStatus" = 'PAID'))`;

interface PeriodRow {
  [key: string]: unknown;
}

export interface Period {
  orders: number;
  value: number;
  /** Same stretch of time one period earlier, for the up/down arrow. */
  previousOrders: number;
  previousValue: number;
}

/**
 * Headline numbers, comparisons and the counts behind the "needs attention" box.
 * Order value and the today/week/month figures count sales only (see isSale: not cancelled, and COD or paid).
 * Collected is every paid order; COD due is unpaid, not cancelled cash on delivery.
 */
export async function dashboardSummary() {
  const tz = await storeTimeZone();
  // Local time is worked out once per order (subquery), then every figure filters on it.
  // Today vs yesterday up to the same time; last 7 days vs the 7 before; this month so far vs the same days last month.
  const [money] = await prisma.$queryRaw<PeriodRow[]>`
    SELECT
      SUM(amount) FILTER (WHERE live)                                         AS order_value,
      SUM(amount) FILTER (WHERE paid)                                         AS collected,
      SUM(amount) FILTER (WHERE NOT canceled AND cod AND NOT paid)            AS cod_due,
      COUNT(*)    FILTER (WHERE NOT canceled AND cod AND NOT paid)            AS cod_due_orders,

      COUNT(*)    FILTER (WHERE live AND t >= date_trunc('day', n))           AS today_orders,
      SUM(amount) FILTER (WHERE live AND t >= date_trunc('day', n))           AS today_value,
      COUNT(*)    FILTER (WHERE live AND t >= date_trunc('day', n) - interval '1 day' AND t < n - interval '1 day') AS yesterday_orders,
      SUM(amount) FILTER (WHERE live AND t >= date_trunc('day', n) - interval '1 day' AND t < n - interval '1 day') AS yesterday_value,

      COUNT(*)    FILTER (WHERE live AND t >= n - interval '7 days')          AS week_orders,
      SUM(amount) FILTER (WHERE live AND t >= n - interval '7 days')          AS week_value,
      COUNT(*)    FILTER (WHERE live AND t >= n - interval '14 days' AND t < n - interval '7 days') AS prev_week_orders,
      SUM(amount) FILTER (WHERE live AND t >= n - interval '14 days' AND t < n - interval '7 days') AS prev_week_value,

      COUNT(*)    FILTER (WHERE live AND t >= date_trunc('month', n))         AS month_orders,
      SUM(amount) FILTER (WHERE live AND t >= date_trunc('month', n))         AS month_value,
      COUNT(*)    FILTER (WHERE live AND t >= date_trunc('month', n) - interval '1 month' AND t < n - interval '1 month') AS prev_month_orders,
      SUM(amount) FILTER (WHERE live AND t >= date_trunc('month', n) - interval '1 month' AND t < n - interval '1 month') AS prev_month_value
    FROM (
      SELECT amount,
             ${isSale()}                 AS live,
             "orderStatus" = 'CANCELED'  AS canceled,
             "paymentStatus" = 'PAID'    AS paid,
             "paymentMethod" = 'COD'     AS cod,
             ${localTime(tz)}            AS t
      FROM "Order"
    ) o CROSS JOIN (SELECT ${localNow(tz)} AS n) clock`;

  const period = (cur: string, prev: string): Period => ({
    orders: num(money[`${cur}_orders`]),
    value: num(money[`${cur}_value`]),
    previousOrders: num(money[`${prev}_orders`]),
    previousValue: num(money[`${prev}_value`]),
  });

  const staleBefore = new Date(Date.now() - STALE_PENDING_HOURS * 60 * 60 * 1000);
  const [totalUsers, totalProducts, totalOrders, statusRows, outOfStock, lowStock, stalePending, unreadMessages, unseenChats, pendingReviews, pendingComments, stockAlerts, shippingProblems] =
    await Promise.all([
      prisma.user.count({ where: { role: Role.USER } }),
      prisma.product.count({ where: { status: true } }),
      prisma.order.count(),
      prisma.order.groupBy({ by: ["orderStatus"], _count: { _all: true } }),
      prisma.product.count({ where: { status: true, qty: { lte: 0 } } }),
      prisma.product.count({ where: { status: true, qty: { gt: 0, lte: LOW_STOCK_AT } } }),
      prisma.order.count({ where: { orderStatus: OrderStatus.PENDING, createdAt: { lt: staleBefore } } }),
      prisma.contactMessage.count({ where: { isRead: false } }),
      prisma.chat.count({ where: { seen: false, receiver: { role: Role.ADMIN }, sender: { role: Role.USER } } }),
      prisma.productReview.count({ where: { status: false } }),
      prisma.blogComment.count({ where: { status: false } }),
      prisma.stockAlert.count({ where: { notifiedAt: null } }),
      shippingProblemCount(),
    ]);

  const statusCounts = Object.fromEntries(Object.values(OrderStatus).map((s) => [s, 0])) as Record<OrderStatus, number>;
  for (const row of statusRows) statusCounts[row.orderStatus] = row._count._all;

  return {
    // Kept for older screens.
    totalUsers,
    totalProducts,
    totalOrders,
    pendingOrders: statusCounts.PENDING,
    totalRevenue: num(money.collected),

    orderValue: num(money.order_value),
    collected: num(money.collected),
    codDue: num(money.cod_due),
    codDueOrders: num(money.cod_due_orders),
    periods: {
      today: period("today", "yesterday"),
      week: period("week", "prev_week"),
      month: period("month", "prev_month"),
    },
    statusCounts,
    attention: {
      outOfStock,
      lowStock,
      lowStockAt: LOW_STOCK_AT,
      stalePending,
      stalePendingHours: STALE_PENDING_HOURS,
      unreadMessages,
      unseenChats,
      pendingReviews,
      pendingComments,
      stockAlerts,
      shippingProblems,
    },
    timeZone: tz,
  };
}

/** One row per day for the last `days` days (today included), with days without sales as zero. Only sales count (see isSale). */
export async function dashboardSales(days: number) {
  const tz = await storeTimeZone();
  const t = localTime(tz);
  const now = localNow(tz);
  // A day of slack on the UTC filter so the index can be used whatever the zone offset.
  const since = new Date(Date.now() - (days + 1) * 24 * 60 * 60 * 1000);
  const rows = await prisma.$queryRaw<{ day: Date; orders: bigint; value: Prisma.Decimal | null }[]>`
    WITH days AS (
      SELECT generate_series(date_trunc('day', ${now}) - (${days - 1} * interval '1 day'), date_trunc('day', ${now}), interval '1 day')::date AS day
    ), o AS (
      SELECT ${t}::date AS day, amount FROM "Order"
      WHERE "createdAt" >= ${since} AND ${isSale()}
    )
    SELECT days.day, COUNT(o.amount) AS orders, SUM(o.amount) AS value
    FROM days LEFT JOIN o ON o.day = days.day
    GROUP BY days.day ORDER BY days.day`;
  return rows.map((r) => ({ date: r.day.toISOString().slice(0, 10), orders: num(r.orders), value: num(r.value) }));
}

/**
 * Best sellers, best categories and the cities ordering most over the last `days` days.
 * Only sales count (see isSale): cancelled orders and unpaid online orders are left out.
 */
export async function dashboardTop(days: number, limit = 5) {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const [products, categories, cities] = await Promise.all([
    prisma.$queryRaw<{ productId: string; name: string; slug: string | null; units: bigint; value: Prisma.Decimal }[]>`
      SELECT op."productId", MAX(op."productName") AS name, MAX(p.slug) AS slug,
             SUM(op.qty) AS units, SUM((op."unitPrice" + op."variantTotal") * op.qty) AS value
      FROM "OrderProduct" op
      JOIN "Order" o ON o.id = op."orderId"
      LEFT JOIN "Product" p ON p.id = op."productId"
      WHERE o."createdAt" >= ${since} AND ${isSale(Prisma.sql`o`)}
      GROUP BY op."productId" ORDER BY units DESC, value DESC LIMIT ${limit}`,
    prisma.$queryRaw<{ name: string; units: bigint; value: Prisma.Decimal }[]>`
      SELECT c.name, SUM(op.qty) AS units, SUM((op."unitPrice" + op."variantTotal") * op.qty) AS value
      FROM "OrderProduct" op
      JOIN "Order" o ON o.id = op."orderId"
      JOIN "Product" p ON p.id = op."productId"
      JOIN "Category" c ON c.id = p."categoryId"
      WHERE o."createdAt" >= ${since} AND ${isSale(Prisma.sql`o`)}
      GROUP BY c.id, c.name ORDER BY value DESC LIMIT ${limit}`,
    prisma.$queryRaw<{ city: string; orders: bigint; value: Prisma.Decimal }[]>`
      SELECT initcap(lower(trim("orderAddress"->>'city'))) AS city, COUNT(*) AS orders, SUM(amount) AS value
      FROM "Order"
      WHERE "createdAt" >= ${since} AND ${isSale()} AND coalesce(trim("orderAddress"->>'city'), '') <> ''
      GROUP BY 1 ORDER BY orders DESC, value DESC LIMIT ${limit}`,
  ]);
  return {
    days,
    products: products.map((r) => ({ productId: r.productId, name: r.name, slug: r.slug, units: num(r.units), value: num(r.value) })),
    categories: categories.map((r) => ({ name: r.name, units: num(r.units), value: num(r.value) })),
    cities: cities.map((r) => ({ city: r.city, orders: num(r.orders), value: num(r.value) })),
  };
}
