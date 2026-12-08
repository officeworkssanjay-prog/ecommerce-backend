import { prisma } from "@ecommerce/database";
import {
  NEW_ORDERS_LATEST,
  NEW_ORDERS_MAX_LOOKBACK_DAYS,
  type ActivityQuery,
  type BulkOrderFailure,
  type BulkOrderStatusInput,
  type BulkOrderStatusResult,
  type BulkProductsApplyInput,
  type BulkProductsPreviewInput,
  type NewOrdersResponse,
} from "@ecommerce/shared-types";
import { activityActors, activityRows, activityWhere } from "../services/activity.service";
import { audit, type AuditEntry } from "../services/audit.service";
import { applyBulkUpdate, bulkAuditEntries, planBulkUpdate, productsCsv, PRODUCTS_CSV_HEADER } from "../services/bulk-products.service";
import { applyOrderStatus, orderStatusAuditEntry } from "../services/order-status";
import { streamCsv } from "../utils/csv";
import { AppError, asyncHandler } from "../utils/errors";
import { listRows } from "./admin.controller";

const DAY_MS = 24 * 60 * 60 * 1000;
// createdAt is set when checkout starts, so an order can commit after a later poll; the window edge lags behind.
const POLL_LAG_MS = 30_000;

export class AdminToolsController {
  // ----- Bulk order status -----
  static bulkOrderStatus = asyncHandler(async (req, res) => {
    const { ids, orderStatus, paymentStatus } = req.body as BulkOrderStatusInput;
    const known = await prisma.order.findMany({ where: { id: { in: ids } }, select: { id: true, invoiceId: true } });
    const invoiceOf = new Map(known.map((o) => [o.id, o.invoiceId]));

    const result: BulkOrderStatusResult = { updated: 0, unchanged: 0, failed: [] };
    const entries: AuditEntry[] = [];
    // One at a time: each order is its own transaction, and parallel restocks would contend for the same product rows.
    for (const id of ids) {
      try {
        const r = await applyOrderStatus(id, { orderStatus, paymentStatus });
        if (r.changed) {
          result.updated++;
          entries.push(orderStatusAuditEntry(r, " (bulk update)"));
        } else {
          result.unchanged++;
        }
      } catch (err) {
        let reason = "Could not update this order. Try again.";
        if (err instanceof AppError) reason = err.message;
        else console.error("Bulk order status failed", id, err);
        const failure: BulkOrderFailure = { id, invoiceId: invoiceOf.get(id) ?? null, reason };
        result.failed.push(failure);
      }
    }
    await audit(req, entries);
    return res.json({ success: true, message: `Updated ${result.updated} of ${ids.length} orders`, data: result });
  });

  // ----- New-order polling -----
  static newOrdersCount = asyncHandler(async (req, res) => {
    const { since } = req.query as { since?: Date };
    const now = Date.now();
    const serverTime = new Date(now - POLL_LAG_MS);
    res.set("Cache-Control", "no-store");
    if (!since) {
      const data: NewOrdersResponse = { count: 0, latest: [], serverTime: serverTime.toISOString() };
      return res.json({ success: true, data });
    }

    const lower = new Date(Math.max(since.getTime(), now - NEW_ORDERS_MAX_LOOKBACK_DAYS * DAY_MS));
    const where = { createdAt: { gt: lower, lte: serverTime } };
    const [count, latest] = await Promise.all([
      prisma.order.count({ where }),
      prisma.order.findMany({
        where,
        take: NEW_ORDERS_LATEST,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        select: { id: true, invoiceId: true, amount: true, createdAt: true, orderAddress: true, user: { select: { name: true } } },
      }),
    ]);
    const data: NewOrdersResponse = {
      count,
      latest: latest.map((o) => {
        const addressName = (o.orderAddress as { name?: unknown } | null)?.name;
        return {
          id: o.id,
          invoiceId: o.invoiceId,
          amount: Number(o.amount),
          customer: (typeof addressName === "string" && addressName.trim()) || o.user.name,
          createdAt: o.createdAt.toISOString(),
        };
      }),
      serverTime: serverTime.toISOString(),
    };
    return res.json({ success: true, data });
  });

  // ----- Bulk product CSV -----
  static exportProductsCsv = asyncHandler(async (_req, res) => {
    const { filename, rows } = await productsCsv();
    await streamCsv(res, filename, PRODUCTS_CSV_HEADER, rows);
  });

  static previewBulkProducts = asyncHandler(async (req, res) => {
    const { csv } = req.body as BulkProductsPreviewInput;
    const { preview } = await planBulkUpdate(prisma, csv);
    return res.json({ success: true, data: preview });
  });

  static applyBulkProducts = asyncHandler(async (req, res) => {
    const { csv, token } = req.body as BulkProductsApplyInput;
    const updates = await applyBulkUpdate(csv, token);
    await audit(req, bulkAuditEntries(updates));
    return res.json({ success: true, message: `Updated ${updates.length} products`, data: { updated: updates.length } });
  });

  // ----- Activity log -----
  static getActivity = asyncHandler(async (req, res) => {
    const q = req.query as unknown as ActivityQuery;
    const where = await activityWhere(q);
    return listRows(
      res,
      q.page,
      () => prisma.auditLog.count({ where }),
      async (range) => activityRows(await prisma.auditLog.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "asc" }], ...range }))
    );
  });

  static getActivityActors = asyncHandler(async (_req, res) => {
    return res.json({ success: true, data: await activityActors() });
  });
}
