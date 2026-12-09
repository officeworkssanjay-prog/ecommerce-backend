import type { Request } from "express";
import { prisma, Prisma } from "@ecommerce/database";
import type { AuditChanges, AuditEntityType } from "@ecommerce/shared-types";

export interface AuditEntry {
  action: string;
  entityType: AuditEntityType;
  entityId?: string | null;
  summary: string;
  changes?: AuditChanges | null;
}

const SUMMARY_MAX = 300;
const TEXT_MAX = 200;
const CHUNK = 1000;
export const SECRET_MASK = "••••";
const SECRET_KEY = /pass(word)?|secret|token|api[-_]?key|private/i;
const DROPPED_KEYS = new Set(["updatedAt", "createdAt", "id"]);

/** JSON with object keys sorted, so two equal objects always give the same text (jsonb reorders keys). */
function stableStringify(v: unknown): string {
  return JSON.stringify(v, (_k, value) =>
    value && typeof value === "object" && !Array.isArray(value) && !(value instanceof Date)
      ? Object.fromEntries(Object.keys(value).sort().map((k) => [k, (value as Record<string, unknown>)[k]]))
      : value
  );
}

/** Decimal -> number, Date -> ISO text, objects and arrays -> JSON text; undefined -> null. */
function normalise(v: unknown): string | number | boolean | null {
  if (v === undefined || v === null) return null;
  if (Prisma.Decimal.isDecimal(v)) return Number((v as Prisma.Decimal).toFixed(2));
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") return stableStringify(v);
  if (typeof v === "bigint") return Number(v);
  return v as string | number | boolean;
}

const forDisplay = (v: unknown) => {
  const n = normalise(v);
  return typeof n === "string" && n.length > TEXT_MAX ? `(text, ${n.length} characters)` : n;
};

/** Blank or echoed back in masked form means the stored secret was kept. */
const keepsSecret = (v: unknown) => v === undefined || v === null || v === "" || (typeof v === "string" && v.startsWith("••"));

export function diffFields(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown>,
  fields: string[] = Object.keys(after)
): AuditChanges | null {
  const out: AuditChanges = {};
  for (const f of fields) {
    if (after[f] === undefined) continue; // not sent = not changed
    const from = normalise(before?.[f]);
    const to = normalise(after[f]);
    if (from !== to) out[f] = { from: before?.[f] ?? null, to: after[f] };
  }
  return Object.keys(out).length ? out : null;
}

/** Applied to every entry: no secrets, no huge blobs, only JSON-friendly scalars. */
function sanitiseChanges(changes: AuditChanges | null | undefined): AuditChanges | null {
  if (!changes) return null;
  const out: AuditChanges = {};
  for (const [key, { from, to }] of Object.entries(changes)) {
    if (DROPPED_KEYS.has(key)) continue;
    if (SECRET_KEY.test(key)) {
      // Already masked by the handler means it knows a new secret was saved.
      const changed = (from === SECRET_MASK && to === SECRET_MASK) || (!keepsSecret(to) && normalise(from) !== normalise(to));
      if (changed) out[key] = { from: SECRET_MASK, to: SECRET_MASK };
      continue;
    }
    out[key] = { from: forDisplay(from), to: forDisplay(to) };
  }
  return Object.keys(out).length ? out : null;
}

/** Never throws: an audit failure is logged and the admin request still succeeds. */
/** Who did it: a request (signed-in admin), or null for the system (courier updates, scheduled jobs). */
export type AuditActor = { user?: Request["user"]; ip?: string | null } | null;

export async function audit(req: AuditActor, entries: AuditEntry | AuditEntry[]): Promise<void> {
  try {
    const list = Array.isArray(entries) ? entries : [entries];
    if (!list.length) return;
    const base = { actorId: req?.user?.id ?? null, actorName: req?.user?.name ?? "System", ip: req?.ip ?? null };
    const rows: Prisma.AuditLogCreateManyInput[] = list.map((e) => {
      const changes = sanitiseChanges(e.changes);
      return {
        ...base,
        action: e.action,
        entityType: e.entityType,
        entityId: e.entityId ?? null,
        summary: e.summary.length > SUMMARY_MAX ? `${e.summary.slice(0, SUMMARY_MAX - 1)}…` : e.summary,
        ...(changes && { changes: changes as Prisma.InputJsonObject }),
      };
    });
    for (let i = 0; i < rows.length; i += CHUNK) {
      await prisma.auditLog.createMany({ data: rows.slice(i, i + CHUNK) });
    }
  } catch (err) {
    console.error("Audit log write failed", err);
  }
}
