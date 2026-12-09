import { z } from "zod";
import { emptyToUndefined, isoDay } from "./common";

// ---------- vocabulary ----------
export const SHIPPING_PROVIDERS = ["MANUAL", "SHIPROCKET"] as const;
export type ShippingProvider = (typeof SHIPPING_PROVIDERS)[number];

export const SHIPMENT_STATUSES = [
  "NEW",
  "AWB_ASSIGNED",
  "PICKUP_SCHEDULED",
  "IN_TRANSIT",
  "OUT_FOR_DELIVERY",
  "UNDELIVERED",
  "RTO_INITIATED",
  "RTO_DELIVERED",
  "DELIVERED",
  "CANCELED",
  "LOST",
] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

/** Words shown to admins and buyers for each shipment status. */
export const SHIPMENT_STATUS_LABELS: Record<ShipmentStatus, string> = {
  NEW: "Booking started",
  AWB_ASSIGNED: "Courier assigned",
  PICKUP_SCHEDULED: "Pickup scheduled",
  IN_TRANSIT: "In transit",
  OUT_FOR_DELIVERY: "Out for delivery",
  UNDELIVERED: "Delivery attempt failed",
  RTO_INITIATED: "Returning to store",
  RTO_DELIVERED: "Returned to store",
  DELIVERED: "Delivered",
  CANCELED: "Cancelled",
  LOST: "Lost or damaged",
};

/** A parcel can still be cancelled at the courier only before it is picked up. */
export const SHIPMENT_CANCELLABLE: readonly ShipmentStatus[] = ["NEW", "AWB_ASSIGNED", "PICKUP_SCHEDULED"];

// ---------- limits ----------
export const BULK_SHIP_MAX = 20;
export const PARCEL_MAX_GRAMS = 30_000;
export const PARCEL_MAX_CM = 150;

const grams = (label: string) =>
  z.coerce
    .number({ invalid_type_error: `${label} must be a number` })
    .int(`${label} must be whole grams`)
    .min(1, `${label} must be at least 1 g`)
    .max(PARCEL_MAX_GRAMS, `${label} must be at most ${PARCEL_MAX_GRAMS / 1000} kg`);
const cm = (label: string) =>
  z.coerce
    .number({ invalid_type_error: `${label} must be a number` })
    .min(0.5, `${label} must be at least 0.5 cm`)
    .max(PARCEL_MAX_CM, `${label} must be at most ${PARCEL_MAX_CM} cm`)
    .transform((v) => Math.round(v * 10) / 10);
const blankToNull = (v: unknown) => (v === "" || v === undefined ? null : v);
const optionalGrams = (label: string) => z.preprocess(blankToNull, grams(label).nullable());
const optionalCm = (label: string) => z.preprocess(blankToNull, cm(label).nullable());

/** Product form: parcel size of one piece. All optional; empty = the store's default box. */
export const productParcelShape = {
  weightGrams: optionalGrams("Weight").optional(),
  lengthCm: optionalCm("Length").optional(),
  breadthCm: optionalCm("Breadth").optional(),
  heightCm: optionalCm("Height").optional(),
};

// ---------- settings ----------
export const UpdateShippingSettingSchema = z
  .object({
    provider: z.enum(SHIPPING_PROVIDERS, { errorMap: () => ({ message: "Choose manual or Shiprocket" }) }),
    pickupLocation: z.preprocess(blankToNull, z.string().trim().min(2, "Enter the pickup location name").max(60, "Must be at most 60 characters").nullable()),
    pickupPincode: z.preprocess(blankToNull, z.string().trim().regex(/^[1-9][0-9]{5}$/, "Enter a valid 6-digit pincode").nullable()),
    defaultWeightGrams: grams("Weight per piece"),
    packagingWeightGrams: z.coerce.number({ invalid_type_error: "Packaging weight must be a number" }).int().min(0, "Cannot be negative").max(5000, "At most 5 kg"),
    defaultLengthCm: cm("Length"),
    defaultBreadthCm: cm("Breadth"),
    defaultHeightCm: cm("Height"),
    autoShipOnReady: z.boolean({ invalid_type_error: "Must be true or false" }),
    checkServiceability: z.boolean({ invalid_type_error: "Must be true or false" }),
  })
  .superRefine((s, ctx) => {
    if (s.provider !== "SHIPROCKET") return;
    if (!s.pickupLocation) ctx.addIssue({ code: "custom", path: ["pickupLocation"], message: "Enter the pickup location name exactly as saved in Shiprocket" });
    if (!s.pickupPincode) ctx.addIssue({ code: "custom", path: ["pickupPincode"], message: "Enter the pincode of the pickup address" });
  });
export type UpdateShippingSettingInput = z.infer<typeof UpdateShippingSettingSchema>;

// ---------- booking ----------
export const CreateShipmentSchema = z.object({
  /** Empty = Shiprocket's recommended courier. */
  courierId: z.preprocess(blankToNull, z.coerce.number().int().positive("Choose a courier").nullable()).optional(),
  weightGrams: grams("Weight").optional(),
  lengthCm: cm("Length").optional(),
  breadthCm: cm("Breadth").optional(),
  heightCm: cm("Height").optional(),
});
export type CreateShipmentInput = z.infer<typeof CreateShipmentSchema>;

export const BulkCreateShipmentsSchema = z.object({
  ids: z
    .array(z.string().uuid("Invalid order"), { required_error: "Select at least one order" })
    .transform((ids) => [...new Set(ids)])
    .pipe(z.array(z.string()).min(1, "Select at least one order").max(BULK_SHIP_MAX, `Ship at most ${BULK_SHIP_MAX} orders at a time`)),
});

export const NdrActionSchema = z.object({
  action: z.enum(["re-attempt", "return"], { errorMap: () => ({ message: "Choose re-attempt or return" }) }),
  comment: z.preprocess(blankToNull, z.string().trim().max(200, "Must be at most 200 characters").nullable()).optional(),
});
export type NdrActionInput = z.infer<typeof NdrActionSchema>;

export const ResolveShipmentSchema = z.object({
  /** Also cancel the order (stock goes back). Allowed for parcels that were lost or returned. */
  cancelOrder: z.boolean().default(false),
});

export const CourierQuerySchema = z.object({
  weightGrams: z.preprocess(emptyToUndefined, grams("Weight").optional()),
});

export const SHIPMENT_VIEWS = ["problems", "active", "all"] as const;
export const ShipmentsQuerySchema = z.object({
  view: z.preprocess(emptyToUndefined, z.enum(SHIPMENT_VIEWS).default("problems")),
  q: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(100_000).default(1)),
});

export const COD_REMITTANCE_MAX_BYTES = 2 * 1024 * 1024;
export const CodRemittanceImportSchema = z.object({
  csv: z.string({ required_error: "Choose a CSV file" }).min(1, "The file is empty").max(COD_REMITTANCE_MAX_BYTES, "The file must be 2 MB or smaller"),
});

export const ShippingCostQuerySchema = z
  .object({ from: isoDay("From"), to: isoDay("To") })
  .refine((q) => q.from <= q.to, { message: "The From date must be on or before the To date", path: ["to"] });

// ---------- response shapes ----------
export interface CourierOption {
  courierId: number;
  name: string;
  rate: number;
  codCharge: number | null;
  estimatedDays: number | null;
  etd: string | null;
  rating: number | null;
  cod: boolean;
  recommended: boolean;
}

export interface ShipmentEventRow {
  id: string;
  status: ShipmentStatus | null;
  label: string;
  activity: string | null;
  location: string | null;
  occurredAt: string;
}

export type ShipmentProblem = "UNDELIVERED" | "RETURNING" | "RETURNED" | "LOST" | "BOOKING_FAILED" | "PICKUP_DELAYED" | "STALLED";

export interface BulkShipFailure { id: string; invoiceId: number | null; reason: string }
export interface BulkShipResult { shipped: number; warnings: { id: string; invoiceId: number | null; message: string }[]; failed: BulkShipFailure[] }

export interface CodRemittanceResult {
  rows: number;
  matched: number;
  alreadyRemitted: number;
  notFound: string[];
  notCod: string[];
  notDelivered: string[];
}
