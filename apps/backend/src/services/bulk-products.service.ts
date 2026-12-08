import { createHash } from "crypto";
import { prisma, Prisma, PrismaClient } from "@ecommerce/database";
import {
  BULK_PRODUCTS_MAX_BYTES,
  BULK_PRODUCTS_MAX_ERRORS_LISTED,
  BULK_PRODUCTS_MAX_ROWS,
  type AuditChanges,
  type BulkProductChange,
  type BulkProductField,
  type BulkProductsPreview,
  type BulkRowError,
  type BulkValue,
} from "@ecommerce/shared-types";
import { parseCsv, type CsvValue } from "../utils/csv";
import { AppError } from "../utils/errors";
import type { AuditEntry } from "./audit.service";
import { storeTimeZone } from "./dashboard.service";

type Db = Prisma.TransactionClient | PrismaClient;

export const PRODUCTS_CSV_HEADER = ["SKU", "Name", "Price", "Offer price", "Stock", "Status", "Note"];

const COLUMN_LABEL: Record<BulkProductField | "sku", string> = {
  sku: "SKU",
  name: "Name",
  price: "Price",
  offerPrice: "Offer price",
  qty: "Stock",
  status: "Status",
};
const FIELD_LABEL: Record<BulkProductField, string> = { name: "Name", price: "Price", offerPrice: "Offer price", qty: "Stock", status: "Status" };
const REQUIRED_COLUMNS = ["sku", "name", "price", "offerPrice", "qty", "status"] as const;
/** Header text, lowercased without spaces, "_" and "-" -> column. "note" and unknown columns are ignored. */
const HEADER_MAP: Record<string, BulkProductField | "sku"> = {
  sku: "sku",
  name: "name",
  price: "price",
  offerprice: "offerPrice",
  stock: "qty",
  qty: "qty",
  status: "status",
};

/** What a decoder puts in place of bytes that were not UTF-8. */
const REPLACEMENT_CHAR = String.fromCharCode(0xfffd);
const CELL_MAX = 1000;
const PRICE_MAX = 10_000_000;
const QTY_MAX = 1_000_000;
const LOCK_CHUNK = 1000;
const WRITE_CHUNK = 500;
const EXPORT_BATCH = 500;

const STATUS_WORDS: Record<string, boolean> = { yes: true, active: true, true: true, "1": true, no: false, hidden: false, false: false, "0": false };

const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
const money = (d: Prisma.Decimal) => Number(d.toFixed(2));
const stripBom = (s: string) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);

/** Product fields the CSV can change, as numbers / booleans. */
interface Editable {
  name: string;
  price: number;
  offerPrice: number | null;
  qty: number;
  status: boolean;
}
export interface BulkUpdate {
  id: string;
  sku: string;
  name: string;
  data: Partial<Editable>;
  /** Every editable column after the update (unchanged ones keep their current value). */
  next: Editable;
  changes: BulkProductChange["changes"];
}

interface Matched {
  id: string;
  sku: string;
  name: string;
  price: Prisma.Decimal;
  offerPrice: Prisma.Decimal | null;
  qty: number;
  status: boolean;
  optionName: string | null; // set when the stock follows this option's values
  flashSaleMax: Prisma.Decimal | null;
}

// ---------------------------------------------------------------------------
// File
// ---------------------------------------------------------------------------
interface ParsedFile {
  columns: Partial<Record<BulkProductField | "sku", number>>;
  rows: string[][]; // data records, header excluded; row number = index + 2
}

function readFile(csv: string): ParsedFile {
  if (Buffer.byteLength(csv, "utf8") > BULK_PRODUCTS_MAX_BYTES) throw AppError.badRequest("The file must be 2 MB or smaller");
  if (csv.includes(REPLACEMENT_CHAR)) throw AppError.badRequest("The file is not UTF-8. In Excel use Save As → CSV UTF-8 (Comma delimited).");

  const records = parseCsv(csv);
  const header = records[0];
  if (!header) throw AppError.badRequest("The file has no product rows");
  if (header.length === 1 && header[0].includes(";")) throw AppError.badRequest("Save the file as comma-separated CSV");

  const columns: ParsedFile["columns"] = {};
  header.forEach((h, i) => {
    const field = HEADER_MAP[h.toLowerCase().replace(/[\s_-]/g, "")];
    if (field && columns[field] === undefined) columns[field] = i;
  });
  const missing = REQUIRED_COLUMNS.filter((c) => columns[c] === undefined);
  if (missing.length) {
    throw AppError.badRequest(
      `The file needs these columns: ${REQUIRED_COLUMNS.map((c) => COLUMN_LABEL[c]).join(", ")} (missing: ${missing.map((c) => COLUMN_LABEL[c]).join(", ")})`
    );
  }

  const rows = records.slice(1);
  if (!rows.length) throw AppError.badRequest("The file has no product rows");
  if (rows.length > BULK_PRODUCTS_MAX_ROWS) throw AppError.badRequest("The file has more than 5,000 rows. Split it into smaller files.");
  return { columns, rows };
}

const skusOf = (file: ParsedFile) => [...new Set(file.rows.map((r) => (r[file.columns.sku!] ?? "").trim()).filter(Boolean))];

// ---------------------------------------------------------------------------
// Products the file refers to
// ---------------------------------------------------------------------------
async function loadMatched(db: Db, skus: string[]): Promise<Map<string, Matched>> {
  if (!skus.length) return new Map();
  const products = await db.product.findMany({
    where: { sku: { in: skus } },
    select: { id: true, sku: true, name: true, price: true, offerPrice: true, qty: true, status: true },
  });
  const ids = products.map((p) => p.id);
  const [optionItems, flash] = await Promise.all([
    // Same rule as syncProductStock: counted, visible values under a visible option.
    db.productVariantItem.findMany({
      where: { stock: { not: null }, status: true, variant: { status: true, productId: { in: ids } } },
      select: { variant: { select: { productId: true, name: true, createdAt: true } } },
      orderBy: [{ variant: { createdAt: "asc" } }],
    }),
    db.flashSaleProduct.groupBy({ by: ["productId"], where: { productId: { in: ids }, salePrice: { not: null } }, _max: { salePrice: true } }),
  ]);
  const optionOf = new Map<string, string>();
  for (const { variant } of optionItems) if (!optionOf.has(variant.productId)) optionOf.set(variant.productId, variant.name);
  const flashOf = new Map(flash.map((f) => [f.productId, f._max.salePrice]));

  return new Map(
    products.map((p) => [
      p.sku!,
      { ...p, sku: p.sku!, optionName: optionOf.get(p.id) ?? null, flashSaleMax: flashOf.get(p.id) ?? null },
    ])
  );
}

/** Changes whenever anything the plan depends on changes, for every product in the file (unchanged rows too). */
function stateToken(csv: string, matched: Iterable<Matched>): string {
  const state = [...matched]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((p) => [p.id, p.name, p.price.toFixed(2), p.offerPrice?.toFixed(2) ?? null, p.qty, p.status, p.optionName !== null, p.flashSaleMax?.toFixed(2) ?? null]);
  return sha256(`${sha256(stripBom(csv))}|${JSON.stringify(state)}`);
}

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------
type MoneyResult = { value: number } | { error: string };
function parseMoney(raw: string, label: string): MoneyResult {
  const v = raw.replace(/[\s,]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return { error: `${label} must be a number like 1299.50` };
  const n = Number(v);
  if (n <= 0) return { error: `${label} must be greater than 0` };
  if (n > PRICE_MAX) return { error: `${label} is too large` };
  return { value: n };
}

export async function planBulkUpdate(db: Db, csv: string): Promise<{ preview: BulkProductsPreview; updates: BulkUpdate[] }> {
  const file = readFile(csv);
  const matched = await loadMatched(db, skusOf(file));
  const { columns } = file;

  const errors: BulkRowError[] = [];
  const updates: BulkUpdate[] = [];
  const changed: BulkProductChange[] = [];
  let errorCount = 0;
  let unchangedCount = 0;
  const firstRowOf = new Map<string, number>();

  file.rows.forEach((cells, index) => {
    const row = index + 2;
    const cell = (f: BulkProductField | "sku") => (cells[columns[f]!] ?? "").trim();
    const sku = cell("sku");
    const rowErrors: BulkRowError[] = [];
    const fail = (field: BulkRowError["field"], message: string) => rowErrors.push({ row, sku: sku || null, field, message });

    const tooLong = REQUIRED_COLUMNS.find((f) => (cells[columns[f]!] ?? "").length > CELL_MAX);
    if (tooLong) {
      fail(tooLong, "Value is too long");
    } else {
      // ---- sku
      let product: Matched | undefined;
      if (!sku) fail("sku", "SKU is required");
      else if (firstRowOf.has(sku)) fail("sku", `SKU also on row ${firstRowOf.get(sku)}`);
      else {
        firstRowOf.set(sku, row);
        product = matched.get(sku);
        if (!product) fail("sku", "Unknown SKU");
      }

      // ---- formats
      const name = cell("name");
      if (name.length < 2 || name.length > 120) fail("name", "Name must be 2–120 characters");

      const price = parseMoney(cell("price"), "Price");
      if ("error" in price) fail("price", price.error);

      const offerRaw = cell("offerPrice");
      const offer: MoneyResult | { value: null } = offerRaw === "" ? { value: null } : parseMoney(offerRaw, "Offer price");
      if ("error" in offer) fail("offerPrice", offer.error);
      else if (offer.value !== null && "value" in price && offer.value >= price.value) {
        fail("offerPrice", `Offer price must be lower than the price (${price.value})`);
      }

      const qtyRaw = cell("qty").replace(/[\s,]/g, "");
      let qty: number | null = null; // null = keep the current stock
      if (!(qtyRaw === "" && product?.optionName)) {
        if (!/^-?\d+$/.test(qtyRaw)) fail("qty", "Stock must be a whole number");
        else if (Number(qtyRaw) < 0) fail("qty", "Stock cannot be negative");
        else if (Number(qtyRaw) > QTY_MAX) fail("qty", "Stock is too large");
        else qty = Number(qtyRaw);
      }

      const statusWord = STATUS_WORDS[cell("status").toLowerCase()];
      if (statusWord === undefined) fail("status", "Status must be Yes or No");

      // ---- against the stored product
      if (product) {
        const newPrice = "value" in price ? price.value : null;
        if (qty !== null && product.optionName && qty !== product.qty) {
          fail("qty", `Stock follows the "${product.optionName}" option. Change it in the product form.`);
        }
        if (newPrice !== null && product.flashSaleMax && newPrice !== money(product.price) && newPrice <= money(product.flashSaleMax)) {
          fail("price", `Flash sale price ${money(product.flashSaleMax)} must stay below the price`);
        }
      }

      if (!rowErrors.length && product) {
        const current: Editable = {
          name: product.name.trim(),
          price: money(product.price),
          offerPrice: product.offerPrice ? money(product.offerPrice) : null,
          qty: product.qty,
          status: product.status,
        };
        const wanted: Editable = {
          name,
          price: (price as { value: number }).value,
          offerPrice: (offer as { value: number | null }).value,
          qty: qty ?? product.qty,
          status: statusWord!,
        };
        const changes: BulkProductChange["changes"] = [];
        const data: Partial<Editable> = {};
        for (const field of ["name", "price", "offerPrice", "qty", "status"] as const) {
          if (current[field] === wanted[field]) continue;
          changes.push({ field, from: current[field] as BulkValue, to: wanted[field] as BulkValue });
          (data as Record<string, unknown>)[field] = wanted[field];
        }
        if (changes.length) {
          const next: Editable = { ...current, name: product.name, ...data };
          changed.push({ row, productId: product.id, sku, name: product.name, changes });
          updates.push({ id: product.id, sku, name: product.name, data, next, changes });
        } else {
          unchangedCount++;
        }
      }
    }

    errorCount += rowErrors.length;
    for (const e of rowErrors) if (errors.length < BULK_PRODUCTS_MAX_ERRORS_LISTED) errors.push(e);
  });

  return {
    preview: { token: stateToken(csv, matched.values()), totalRows: file.rows.length, changed, unchangedCount, errors, errorCount },
    updates,
  };
}

// ---------------------------------------------------------------------------
// Apply
// ---------------------------------------------------------------------------
async function writeUpdates(tx: Prisma.TransactionClient, updates: BulkUpdate[]) {
  for (let i = 0; i < updates.length; i += WRITE_CHUNK) {
    const values = updates
      .slice(i, i + WRITE_CHUNK)
      .map(
        ({ id, next }) =>
          Prisma.sql`(${id}, ${next.name}, ${next.price}::numeric(12,2), ${next.offerPrice}::numeric(12,2), ${next.qty}::int, ${next.status}::boolean)`
      );
    await tx.$executeRaw`
      UPDATE "Product" AS p
      SET "name" = v.name, "price" = v.price, "offerPrice" = v.offer, "qty" = v.qty, "status" = v.status, "updatedAt" = NOW()
      FROM (VALUES ${Prisma.join(values)}) AS v(id, name, price, offer, qty, status)
      WHERE p."id" = v.id`;
  }
}

/** All or nothing: the rows are locked, re-planned and compared with the preview before anything is written. */
export async function applyBulkUpdate(csv: string, token: string): Promise<BulkUpdate[]> {
  return prisma.$transaction(
    async (tx) => {
      const skus = skusOf(readFile(csv));
      if (skus.length) {
        // Locked in id order (one global order, so two imports cannot deadlock each other).
        const found = await tx.product.findMany({ where: { sku: { in: skus } }, select: { id: true }, orderBy: { id: "asc" } });
        const ids = found.map((p) => p.id);
        for (let i = 0; i < ids.length; i += LOCK_CHUNK) {
          await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" IN (${Prisma.join(ids.slice(i, i + LOCK_CHUNK))}) ORDER BY "id" FOR UPDATE`;
        }
      }
      const { preview, updates } = await planBulkUpdate(tx, csv);
      if (preview.errorCount > 0) throw AppError.badRequest("Fix the errors in the file and preview it again");
      if (preview.token !== token) throw AppError.conflict("Products changed since the preview (orders, edits or stock). Preview the file again.");
      if (!updates.length) throw AppError.badRequest("Nothing to update");
      await writeUpdates(tx, updates);
      return updates;
    },
    { timeout: 60_000, maxWait: 10_000 }
  );
}

export function bulkAuditEntries(updates: BulkUpdate[]): AuditEntry[] {
  return [
    { action: "product.bulk_update", entityType: "product", entityId: null, summary: `Bulk CSV update: ${updates.length} products changed` },
    ...updates.map((u): AuditEntry => ({
      action: "product.update",
      entityType: "product",
      entityId: u.id,
      summary: `Product "${u.name}" (${u.sku}) updated by CSV`,
      changes: Object.fromEntries(u.changes.map((c) => [c.field, { from: c.from, to: c.to }])) as AuditChanges,
    })),
  ];
}

// ---------------------------------------------------------------------------
// Download
// ---------------------------------------------------------------------------
interface ExportRow {
  id: string;
  sku: string;
  name: string;
  price: Prisma.Decimal;
  offerPrice: Prisma.Decimal | null;
  qty: number;
  status: boolean;
  optionName: string | null;
}

async function* exportBatches(): AsyncGenerator<CsvValue[][]> {
  let after = Prisma.sql`TRUE`;
  for (;;) {
    const rows = await prisma.$queryRaw<ExportRow[]>`
      SELECT p.id, p.sku, p.name, p.price, p."offerPrice", p.qty, p.status,
             (SELECT v.name FROM "ProductVariant" v
              WHERE v."productId" = p.id AND v.status
                AND EXISTS (SELECT 1 FROM "ProductVariantItem" i WHERE i."productVariantId" = v.id AND i.status AND i.stock IS NOT NULL)
              ORDER BY v."createdAt" LIMIT 1) AS "optionName"
      FROM "Product" p
      WHERE p.sku IS NOT NULL AND ${after}
      ORDER BY p.sku, p.id
      LIMIT ${EXPORT_BATCH}`;
    if (rows.length) {
      yield rows.map((r): CsvValue[] => [
        r.sku,
        r.name,
        money(r.price),
        r.offerPrice ? money(r.offerPrice) : null,
        r.qty,
        r.status,
        r.optionName ? `Stock follows the "${r.optionName}" option. Change it in the product form.` : null,
      ]);
    }
    if (rows.length < EXPORT_BATCH) return;
    const last = rows[rows.length - 1];
    after = Prisma.sql`(p.sku, p.id) > (${last.sku}, ${last.id})`;
  }
}

export async function productsCsv(): Promise<{ filename: string; rows: AsyncGenerator<CsvValue[][]> }> {
  const tz = await storeTimeZone();
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return { filename: `products-${day}.csv`, rows: exportBatches() };
}
