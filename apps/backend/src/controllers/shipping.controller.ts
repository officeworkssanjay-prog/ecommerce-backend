import crypto from "crypto";
import type { Request } from "express";
import type { CreateShipmentInput, NdrActionInput, UpdateShippingSettingInput } from "@ecommerce/shared-types";
import { env } from "../config/env";
import {
  adminShipment,
  bulkCreateShipments,
  cancelShipment,
  codPendingRemittance,
  createShipment,
  handleWebhook,
  importCodRemittance,
  listCouriers,
  listShipments,
  requestNdrAction,
  resolveShipment,
  shipmentManifest,
  shipmentsForOrder,
  shippingCostReport,
  shippingSettingsView,
  syncDueShipments,
  syncShipment,
  updateShippingSettings,
} from "../services/shipment.service";
import { AppError, asyncHandler } from "../utils/errors";

const ok = (data: unknown, message?: string) => ({ success: true, ...(message && { message }), data });

/** Constant-time comparison, so the secret cannot be guessed one character at a time. */
function sameSecret(sent: string | undefined, expected: string): boolean {
  if (!expected || !sent) return false;
  const a = crypto.createHash("sha256").update(sent).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export class ShippingController {
  // ----- Settings -----
  static getSettings = asyncHandler(async (_req, res) => res.json(ok(await shippingSettingsView())));

  static updateSettings = asyncHandler(async (req, res) => {
    await updateShippingSettings(req, req.body as UpdateShippingSettingInput);
    return res.json(ok(await shippingSettingsView(), "Shipping settings saved"));
  });

  // ----- One order -----
  static orderShipments = asyncHandler(async (req, res) => res.json(ok(await shipmentsForOrder(req.params.id))));

  static couriers = asyncHandler(async (req, res) => {
    const { weightGrams } = req.query as { weightGrams?: number };
    return res.json(ok(await listCouriers(req.params.id, weightGrams)));
  });

  static createShipment = asyncHandler(async (req, res) => {
    const { shipment, warnings } = await createShipment(req.params.id, req.body as CreateShipmentInput, req);
    const message = warnings.length ? `Parcel booked (AWB ${shipment.awb}), but: ${warnings.join(" ")}` : `Parcel booked with ${shipment.courierName ?? "the courier"} (AWB ${shipment.awb})`;
    return res.status(201).json({ ...ok(adminShipment(shipment), message), warnings });
  });

  static bulkCreate = asyncHandler(async (req, res) => {
    const { ids } = req.body as { ids: string[] };
    const result = await bulkCreateShipments(ids, req);
    return res.json(ok(result, `Booked ${result.shipped} of ${ids.length} parcels`));
  });

  // ----- One shipment -----
  static cancel = asyncHandler(async (req, res) => {
    await cancelShipment(req.params.id, req);
    return res.json({ success: true, message: "Parcel cancelled. The order can be booked again." });
  });

  static sync = asyncHandler(async (req, res) => {
    const moved = await syncShipment(req.params.id);
    return res.json({ success: true, message: moved ? "Tracking updated: the parcel has moved" : "Tracking checked: no new status" });
  });

  static manifest = asyncHandler(async (req, res) => res.json(ok(adminShipment(await shipmentManifest(req.params.id)))));

  static ndr = asyncHandler(async (req, res) => {
    const body = req.body as NdrActionInput;
    const updated = await requestNdrAction(req.params.id, body, req);
    return res.json(ok(adminShipment(updated), body.action === "re-attempt" ? "The courier was asked to deliver again" : "The courier was asked to return the parcel"));
  });

  static resolve = asyncHandler(async (req, res) => {
    const updated = await resolveShipment(req.params.id, Boolean((req.body as { cancelOrder?: boolean }).cancelOrder), req);
    return res.json(ok(adminShipment(updated), "Marked as handled"));
  });

  // ----- Lists and reports -----
  static list = asyncHandler(async (req, res) => {
    const { view, q, page } = req.query as unknown as { view: "problems" | "active" | "all"; q?: string; page: number };
    const { data, pagination } = await listShipments(view, q, page);
    return res.json({ success: true, data, pagination });
  });

  static syncDue = asyncHandler(async (_req, res) => {
    const r = await syncDueShipments(20);
    return res.json(ok(r, `Checked ${r.checked} parcel(s): ${r.moved} moved${r.failed ? `, ${r.failed} could not be checked` : ""}`));
  });

  static importCod = asyncHandler(async (req, res) => {
    const r = await importCodRemittance((req.body as { csv: string }).csv, req);
    return res.json(ok(r, `${r.matched} parcel(s) marked as paid out`));
  });

  static codPending = asyncHandler(async (_req, res) => res.json(ok(await codPendingRemittance())));

  static cost = asyncHandler(async (req, res) => {
    const { from, to } = req.query as { from: string; to: string };
    return res.json(ok(await shippingCostReport(from, to)));
  });

  // ----- Called by Shiprocket and the scheduler -----
  /** Shiprocket's tracking webhook. Always answers quickly with 200 once the token matches. */
  static webhook = asyncHandler(async (req: Request, res) => {
    if (!env.SHIPROCKET_WEBHOOK_TOKEN) throw new AppError(503, "Webhook is not set up");
    if (!sameSecret(req.get("x-api-key") ?? undefined, env.SHIPROCKET_WEBHOOK_TOKEN)) throw AppError.unauthorized("Invalid webhook token");
    try {
      const r = await handleWebhook((req.body ?? {}) as Record<string, unknown>);
      return res.json({ success: true, handled: r.handled });
    } catch (err) {
      // Logged and acknowledged: a retry storm would not fix it, and the scheduled sync catches up.
      console.error("Shiprocket webhook failed", err);
      return res.json({ success: true, handled: false });
    }
  });

  /** Vercel Cron: "Authorization: Bearer <CRON_SECRET>". */
  static cronSync = asyncHandler(async (req, res) => {
    if (!env.CRON_SECRET) throw new AppError(503, "Scheduled jobs are not set up");
    const auth = req.get("authorization") ?? "";
    if (!sameSecret(auth.startsWith("Bearer ") ? auth.slice(7) : undefined, env.CRON_SECRET)) throw AppError.unauthorized("Invalid cron secret");
    return res.json(ok(await syncDueShipments(40)));
  });
}
