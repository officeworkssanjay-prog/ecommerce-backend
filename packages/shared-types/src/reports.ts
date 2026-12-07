import { z } from "zod";
import { emptyToUndefined } from "./common";
import { OrderStatusEnum, PaymentMethodEnum } from "./order";

export const ORDERS_EXPORT_MAX_DAYS = 366;
export const CUSTOMER_REPORT_RANGES = ["30", "90", "365", "all"] as const;
export type CustomerReportRange = (typeof CUSTOMER_REPORT_RANGES)[number];
export const COD_REPORT_RANGES = [30, 90] as const;
export const REPORT_TOP_CUSTOMERS = 20;
export const REPORT_TOP_CUSTOMERS_CSV = 1000;
export const REPORT_TOP_STATES = 15;
export const REPORT_TOP_CANCELLATIONS = 15;
export const CANCELLATION_MIN_ORDERS = 5;

const isoDay = (label: string) =>
  z
    .string({ required_error: `${label} date is required` })
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, `${label} date must look like 2026-11-30`)
    .refine((v) => {
      const d = new Date(`${v}T00:00:00Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && v >= "2000-01-01" && v <= "2100-12-31";
    }, `${label} date is not a valid date`);
const dayNo = (v: string) => Date.parse(`${v}T00:00:00Z`) / 86_400_000;

/** Store-zone calendar days, both inclusive. */
export const ReportOrdersExportQuerySchema = z
  .object({
    from: isoDay("From"),
    to: isoDay("To"),
    status: z.preprocess(emptyToUndefined, OrderStatusEnum.optional()),
    paymentMethod: z.preprocess(emptyToUndefined, PaymentMethodEnum.optional()),
  })
  .refine((q) => q.from <= q.to, { message: "The From date must be on or before the To date", path: ["to"] })
  .refine((q) => dayNo(q.to) - dayNo(q.from) < ORDERS_EXPORT_MAX_DAYS, { message: `Export at most ${ORDERS_EXPORT_MAX_DAYS} days at a time`, path: ["to"] });
export type ReportOrdersExportQuery = z.infer<typeof ReportOrdersExportQuerySchema>;

/** Without `month` the current month in the store's time zone is used. */
export const ReportGstQuerySchema = z.object({
  month: z.preprocess(emptyToUndefined, z.string().trim().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, "Month must look like 2026-11").optional()),
});

export const ReportCustomersQuerySchema = z.object({
  range: z.preprocess(
    emptyToUndefined,
    z.enum(CUSTOMER_REPORT_RANGES, { errorMap: () => ({ message: "Choose 30, 90 or 365 days, or all time" }) }).default("90")
  ),
});

export const ReportCodQuerySchema = z.object({
  days: z.preprocess(
    emptyToUndefined,
    z.coerce.number().refine((n) => (COD_REPORT_RANGES as readonly number[]).includes(n), "Choose 30 or 90 days").default(30)
  ),
});

export const ReportCodUnreconciledQuerySchema = z.object({
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(100_000).default(1)),
});

// ---------- file names (backend Content-Disposition; frontend fallback) ----------
const slug = (v: string) => v.toLowerCase().replace(/_/g, "-");
export const reportFileName = {
  orders: (q: { from: string; to: string; status?: string; paymentMethod?: string }) =>
    `orders-${q.from}-to-${q.to}${q.status ? `-${slug(q.status)}` : ""}${q.paymentMethod ? `-${slug(q.paymentMethod)}` : ""}.csv`,
  gst: (month: string) => `gst-orders-${month}.csv`,
  customers: (range: CustomerReportRange) => (range === "all" ? "top-customers-all-time.csv" : `top-customers-${range}-days.csv`),
  codUnreconciled: (storeDay: string) => `cod-to-reconcile-${storeDay}.csv`,
};

// ---------- response shapes (inside { success: true, data }) ----------
export interface GstTotals { orders: number; taxable: number; cgst: number; sgst: number; igst: number; unassigned: number; total: number }
export interface GstRateRow extends GstTotals { id: string; rate: number }
export interface GstPlaceRow extends GstTotals { id: string; stateCode: string | null; state: string; supply: "intra" | "inter" | "unknown" }
export interface GstReport {
  month: string;              // "2026-11"
  timeZone: string;
  configured: boolean;        // false when the store has no GSTIN
  seller: { gstin: string | null; legalName: string | null; stateCode: string | null; state: string | null };
  totals: GstTotals;          // zeros when not configured
  byRate: GstRateRow[];       // rate desc
  byPlace: GstPlaceRow[];     // total desc, "unknown" last
  untaxedOrders: number;      // orders counted at 0% (no gstPercent saved, or 0)
  unknownPlaceOrders: number; // delivery state not recognised
}

export interface CustomerSummary { activeCustomers: number; newCustomers: number; returningCustomers: number; repeatCustomers: number; orders: number; spend: number }
export interface TopCustomer { id: string; name: string; email: string; orders: number; spend: number; lastOrderAt: string }
export interface StateSales { id: string; state: string; orders: number; customers: number; spend: number }
export interface CustomerReport { range: CustomerReportRange; since: string | null; summary: CustomerSummary; top: TopCustomer[]; byState: StateSales[] }

export interface CancellationByState { id: string; state: string; orders: number; cancelled: number; rate: number }
export interface CancellationByPincode { id: string; pincode: string; city: string | null; state: string | null; orders: number; cancelled: number; rate: number }
export interface CodReport {
  days: number;
  unreconciled: { orders: number; amount: number; oldestAt: string | null };
  window: { orders: number; cancelled: number; rate: number };
  byState: CancellationByState[];
  byPincode: CancellationByPincode[];
}
export interface CodUnreconciledRow {
  id: string; invoiceId: number; createdAt: string; customerName: string; phone: string | null;
  city: string | null; state: string | null; pincode: string | null; amount: number;
  courierName: string | null; trackingNumber: string | null;
}
