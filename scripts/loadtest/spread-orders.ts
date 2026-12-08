/**
 * Makes load-test orders look like 90 days of trading, so dashboard charts and comparisons have something to show:
 * - spreads the orders of loadtest users over the last 90 days (more recent days a little busier)
 * - orders older than 10 days: mostly DELIVERED and PAID (COD collected), some SHIPPED / OUT_FOR_DELIVERY
 * - orders 3-10 days old: a mix of READY_TO_SHIP, DROPPED_OFF, SHIPPED
 * - the newest stay PENDING
 * No order is cancelled here, because cancelling must put stock back (that is the app's job).
 * Refuses to run unless DATABASE_URL points at a database whose name contains "loadtest".
 */
import { PrismaClient } from "@prisma/client";

const dbName = (process.env.DATABASE_URL || "").split("/").pop()?.split("?")[0] || "";
if (!dbName.includes("loadtest")) {
  console.error(`Refusing to run: database "${dbName}" is not a loadtest database.`);
  process.exit(1);
}
const prisma = new PrismaClient();

async function main() {
  // Day 0 = today. Weight recent days higher: age = 90 * r^1.4 skews towards today.
  const updated = await prisma.$executeRaw`
    UPDATE "Order" o
    SET "createdAt" = now() - (power(random(), 1.4) * interval '90 days'),
        "updatedAt" = now()
    FROM "User" u
    WHERE u.id = o."userId" AND u.email LIKE 'loadtest+%'`;
  await prisma.$executeRaw`
    UPDATE "OrderProduct" op SET "createdAt" = o."createdAt"
    FROM "Order" o WHERE o.id = op."orderId" AND op."createdAt" <> o."createdAt"`;

  const delivered = await prisma.$executeRaw`
    UPDATE "Order" o SET
      "orderStatus" = (CASE WHEN r < 0.88 THEN 'DELIVERED' WHEN r < 0.95 THEN 'SHIPPED' ELSE 'OUT_FOR_DELIVERY' END)::"OrderStatus",
      "paymentStatus" = (CASE WHEN r < 0.88 THEN 'PAID' ELSE 'UNPAID' END)::"PaymentStatus"
    FROM (SELECT o2.id, random() AS r FROM "Order" o2 JOIN "User" u ON u.id = o2."userId"
          WHERE u.email LIKE 'loadtest+%' AND o2."orderStatus" = 'PENDING' AND o2."createdAt" < now() - interval '10 days') x
    WHERE x.id = o.id`;
  const moving = await prisma.$executeRaw`
    UPDATE "Order" o SET
      "orderStatus" = (CASE WHEN r < 0.35 THEN 'PROCESSED_AND_READY_TO_SHIP' WHEN r < 0.6 THEN 'DROPPED_OFF' ELSE 'SHIPPED' END)::"OrderStatus"
    FROM (SELECT o2.id, random() AS r FROM "Order" o2 JOIN "User" u ON u.id = o2."userId"
          WHERE u.email LIKE 'loadtest+%' AND o2."orderStatus" = 'PENDING'
            AND o2."createdAt" < now() - interval '3 days' AND o2."createdAt" >= now() - interval '10 days') x
    WHERE x.id = o.id`;

  const byStatus = await prisma.order.groupBy({ by: ["orderStatus"], _count: { _all: true } });
  console.log(`Spread ${updated} orders over 90 days; ${delivered} moved to delivered/shipped, ${moving} to in-progress.`);
  console.table(byStatus.map((s) => ({ status: s.orderStatus, orders: s._count._all })));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
