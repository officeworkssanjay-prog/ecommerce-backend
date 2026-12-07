import { z } from "zod";
import { emptyToUndefined, isoDay } from "./common";
import { OrderStatusEnum } from "./order";

// ---------- bulk order status ----------
export const BULK_ORDER_MAX = 100;
export const BulkOrderStatusSchema = z
  .object({
    ids: z
      .array(z.string().uuid("Invalid order"), { required_error: "Select at least one order" })
      .transform((ids) => [...new Set(ids)])
      .pipe(
        z
          .array(z.string())
          .min(1, "Select at least one order")
          .max(BULK_ORDER_MAX, `Update at most ${BULK_ORDER_MAX} orders at a time`)
      ),
    orderStatus: OrderStatusEnum.optional(),
    paymentStatus: z.literal("PAID", { errorMap: () => ({ message: "Orders can only be marked as paid" }) }).optional(),
  })
  .refine((o) => o.orderStatus !== undefined || o.paymentStatus !== undefined, {
    message: "Choose an order status or a payment status",
    path: ["orderStatus"],
  });
export type BulkOrderStatusInput = z.infer<typeof BulkOrderStatusSchema>;

// ---------- bulk product CSV ----------
export const BULK_PRODUCTS_MAX_BYTES = 2 * 1024 * 1024; // UTF-8 bytes of the CSV text
export const BULK_PRODUCTS_MAX_ROWS = 5000; // data rows, header excluded
export const BULK_PRODUCTS_MAX_ERRORS_LISTED = 500; // errorCount still counts all of them
export const BULK_PRODUCT_FIELDS = ["name", "price", "offerPrice", "qty", "status"] as const;
export type BulkProductField = (typeof BULK_PRODUCT_FIELDS)[number];
export const BulkProductsPreviewSchema = z.object({
  // Characters, not bytes: the service re-checks the UTF-8 size.
  csv: z.string({ required_error: "Choose a CSV file" }).min(1, "The file is empty").max(BULK_PRODUCTS_MAX_BYTES, "The file must be 2 MB or smaller"),
});
export const BulkProductsApplySchema = BulkProductsPreviewSchema.extend({
  token: z.string({ required_error: "Preview the file first" }).regex(/^[a-f0-9]{64}$/, "Preview the file first"),
});
export type BulkProductsPreviewInput = z.infer<typeof BulkProductsPreviewSchema>;
export type BulkProductsApplyInput = z.infer<typeof BulkProductsApplySchema>;

// ---------- new-order polling ----------
export const NEW_ORDERS_LATEST = 5;
export const NEW_ORDERS_MAX_LOOKBACK_DAYS = 7;
export const NewOrdersQuerySchema = z.object({
  since: z.preprocess(emptyToUndefined, z.coerce.date({ errorMap: () => ({ message: "Invalid time" }) }).optional()),
});

// ---------- activity log ----------
export const AUDIT_ENTITY_TYPES = [
  "order", "product", "category", "subcategory", "childcategory", "brand", "coupon", "slider",
  "shipping_rule", "pincode", "menu_item", "blog_category", "blog", "blog_comment", "review",
  "message", "advertisement", "flash_sale", "user", "settings", "content", "footer",
] as const;
export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number];
export const ActivityQuerySchema = z
  .object({
    entityType: z.preprocess(emptyToUndefined, z.enum(AUDIT_ENTITY_TYPES).optional()),
    actorId: z.preprocess(emptyToUndefined, z.string().uuid("Invalid user").optional()),
    q: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
    from: z.preprocess(emptyToUndefined, isoDay("From").optional()),
    to: z.preprocess(emptyToUndefined, isoDay("To").optional()),
    page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(100_000).default(1)),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: "The From date must be on or before the To date", path: ["to"] });
export type ActivityQuery = z.infer<typeof ActivityQuerySchema>;

// ---------- response shapes (inside { success: true, data }) ----------
export interface BulkOrderFailure { id: string; invoiceId: number | null; reason: string }
export interface BulkOrderStatusResult { updated: number; unchanged: number; failed: BulkOrderFailure[] }

export type BulkValue = string | number | boolean | null;
export interface BulkProductChange {
  row: number; // spreadsheet row number (header = row 1)
  productId: string;
  sku: string;
  name: string; // current name in the database
  changes: { field: BulkProductField; from: BulkValue; to: BulkValue }[];
}
export interface BulkRowError { row: number; sku: string | null; field: BulkProductField | "sku" | null; message: string }
export interface BulkProductsPreview {
  token: string; // pass back to /apply unchanged
  totalRows: number; // data rows read (blank lines skipped)
  changed: BulkProductChange[];
  unchangedCount: number;
  errors: BulkRowError[]; // at most BULK_PRODUCTS_MAX_ERRORS_LISTED
  errorCount: number;
}
export interface BulkProductsApplyResult { updated: number }

export interface NewOrderSummary { id: string; invoiceId: number; amount: number; customer: string; createdAt: string }
export interface NewOrdersResponse { count: number; latest: NewOrderSummary[]; serverTime: string }

export type AuditChanges = Record<string, { from: unknown; to: unknown }>;
export interface ActivityRow {
  id: string;
  createdAt: string;
  actorId: string | null;
  actorName: string;
  action: string;
  entityType: AuditEntityType;
  entityId: string | null;
  summary: string;
  changes: AuditChanges | null;
  /** Search term for linking: order -> invoice no., product -> SKU (else name), user -> email; null if gone or not applicable. */
  ref: string | null;
}
export interface ActivityActor { id: string; name: string }
