import { prisma, Prisma } from "@ecommerce/database";
import type { ActivityActor, ActivityQuery, ActivityRow, AuditChanges, AuditEntityType } from "@ecommerce/shared-types";
import { storeTimeZone } from "./dashboard.service";

const ACTORS_MAX = 200;

/** Store-zone calendar days -> [start, end) instants; a missing side has no bound. */
async function dayBounds(from?: string, to?: string): Promise<{ gte?: Date; lt?: Date } | undefined> {
  if (!from && !to) return undefined;
  const tz = await storeTimeZone();
  const [b] = await prisma.$queryRaw<{ start: Date | null; end: Date | null }[]>`
    SELECT ((${from ?? null}::date)::timestamp AT TIME ZONE ${tz}) AS start,
           ((${to ?? null}::date + 1)::timestamp AT TIME ZONE ${tz}) AS "end"`;
  return { ...(b.start && { gte: b.start }), ...(b.end && { lt: b.end }) };
}

export async function activityWhere(q: ActivityQuery): Promise<Prisma.AuditLogWhereInput> {
  const createdAt = await dayBounds(q.from, q.to);
  return {
    ...(q.entityType && { entityType: q.entityType }),
    ...(q.actorId && { actorId: q.actorId }),
    ...(q.q && {
      OR: [
        { summary: { contains: q.q, mode: "insensitive" as const } },
        { actorName: { contains: q.q, mode: "insensitive" as const } },
        { entityId: q.q },
      ],
    }),
    ...(createdAt && { createdAt }),
  };
}

type LogRow = Prisma.AuditLogGetPayload<object>;

/** A search term the admin pages understand, for the rows that can link to one record. */
async function refs(rows: LogRow[]): Promise<Map<string, string>> {
  const idsOf = (type: string) => [...new Set(rows.filter((r) => r.entityType === type && r.entityId).map((r) => r.entityId!))];
  const [orders, products, users] = await Promise.all([
    idsOf("order").length ? prisma.order.findMany({ where: { id: { in: idsOf("order") } }, select: { id: true, invoiceId: true } }) : [],
    idsOf("product").length ? prisma.product.findMany({ where: { id: { in: idsOf("product") } }, select: { id: true, sku: true, name: true } }) : [],
    idsOf("user").length ? prisma.user.findMany({ where: { id: { in: idsOf("user") } }, select: { id: true, email: true } }) : [],
  ]);
  return new Map([
    ...orders.map((o) => [`order:${o.id}`, String(o.invoiceId)] as const),
    ...products.map((p) => [`product:${p.id}`, p.sku ?? p.name] as const),
    ...users.map((u) => [`user:${u.id}`, u.email] as const),
  ]);
}

export async function activityRows(rows: LogRow[]): Promise<ActivityRow[]> {
  const ref = await refs(rows);
  return rows.map((r) => ({
    id: r.id,
    createdAt: r.createdAt.toISOString(),
    actorId: r.actorId,
    actorName: r.actorName,
    action: r.action,
    entityType: r.entityType as AuditEntityType,
    entityId: r.entityId,
    summary: r.summary,
    changes: (r.changes as AuditChanges | null) ?? null,
    ref: r.entityId ? (ref.get(`${r.entityType}:${r.entityId}`) ?? null) : null,
  }));
}

/** Everyone who has an entry, with the name from their latest one. */
export async function activityActors(): Promise<ActivityActor[]> {
  const rows = await prisma.$queryRaw<ActivityActor[]>`
    SELECT DISTINCT ON ("actorId") "actorId" AS id, "actorName" AS name
    FROM "AuditLog" WHERE "actorId" IS NOT NULL
    ORDER BY "actorId", "createdAt" DESC
    LIMIT ${ACTORS_MAX}`;
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}
