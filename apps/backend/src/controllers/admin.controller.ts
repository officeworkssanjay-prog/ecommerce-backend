import { Request, Response } from "express";
import bcrypt from "bcrypt";
import { prisma, Prisma, OrderStatus, Role } from "@ecommerce/database";
import type { AuditChanges, AuditEntityType, ProductVariantInput } from "@ecommerce/shared-types";
import { mergeStoreContent } from "@ecommerce/shared-types";
import { env } from "../config/env";
import { audit, diffFields, SECRET_MASK } from "../services/audit.service";
import { applyOrderStatus, orderStatusAuditEntry } from "../services/order-status";
import { dashboardSales, dashboardSummary, dashboardTop, LOW_STOCK_AT } from "../services/dashboard.service";
import { syncProductStock } from "../services/pricing.service";
import { autoShipIfEnabled } from "../services/shipment.service";
import { AppError, asyncHandler, isForeignKeyError } from "../utils/errors";
import { uniqueSlug } from "../utils/slug";

const MAX_ROWS = 500;
export const PAGE_SIZE = 25;

/** One page of an admin list when `page` is asked for, otherwise the newest rows. */
export async function listRows(res: Response, page: number | undefined, count: () => Promise<number>, find: (range: { skip: number; take: number }) => Promise<unknown[]>) {
  if (!page) return res.json({ success: true, data: await find({ skip: 0, take: MAX_ROWS }) });
  const total = await count();
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(page, totalPages); // the last page may have become empty
  const data = await find({ skip: (current - 1) * PAGE_SIZE, take: PAGE_SIZE });
  return res.json({ success: true, data, pagination: { page: current, limit: PAGE_SIZE, total, totalPages } });
}
const contains = (q: string) => ({ contains: q, mode: "insensitive" as const });
const reply = (res: Response, message: string, data?: unknown, status = 200) =>
  res.status(status).json({ success: true, message, ...(data !== undefined && { data }) });

/** Shows only the last 4 characters of a stored secret. */
const mask = (secret?: string | null) => (secret ? `••••${secret.slice(-4)}` : "");
/** A blank value or one echoed back in masked form means "keep the stored secret". */
const keepsStoredSecret = (value?: string) => !value || value.startsWith("••");

// ---------------------------------------------------------------------------
// Generic CRUD for the simple admin resources
// ---------------------------------------------------------------------------
interface CrudOptions {
  /** Used in messages: "Category" -> "Category created". */
  label: string;
  model: () => any;
  /** Findmany args for the list endpoint. */
  list: Record<string, unknown>;
  /** Field to derive a unique slug from on create (name / title). */
  slugFrom?: "name" | "title";
  /** Foreign keys that must point at an existing record when provided. */
  parents?: { field: string; model: () => any; label: string }[];
  /** Cross-field rules / transformations. `existing` is set on update. */
  prepare?: (data: any, existing?: any) => any | Promise<any>;
  /** Writes the row and its child rows (default: a plain create / update). `id` is set on update. */
  save?: (data: any, id?: string) => Promise<unknown>;
  /** Every write lands in the activity log; `name` picks the row's display name. */
  audit: { entityType: AuditEntityType; name: (row: any) => string };
  /** Loads the row before an update (default: a plain findUnique). */
  findExisting?: (id: string) => Promise<any>;
  /** What an update changed (default: the sent fields that differ from the stored row). */
  changes?: (existing: any, body: any) => AuditChanges | null;
}

function crud(opts: CrudOptions) {
  const checkParents = async (data: Record<string, unknown>) => {
    for (const p of opts.parents ?? []) {
      const id = data[p.field];
      if (id === undefined || id === null) continue;
      const found = await p.model().findUnique({ where: { id }, select: { id: true } });
      if (!found) throw AppError.badRequest(`${p.label} not found`, { [p.field]: [`${p.label} not found`] });
    }
  };

  return {
    list: asyncHandler(async (_req, res) => {
      const rows = await opts.model().findMany({ take: MAX_ROWS, ...opts.list });
      return res.json({ success: true, data: rows });
    }),

    create: asyncHandler(async (req, res) => {
      let data = { ...req.body };
      await checkParents(data);
      if (opts.slugFrom) {
        data.slug = await uniqueSlug(data[opts.slugFrom], async (s) => Boolean(await opts.model().findUnique({ where: { slug: s }, select: { id: true } })));
      }
      if (opts.prepare) data = await opts.prepare(data);
      const created: any = await (opts.save ? opts.save(data) : opts.model().create({ data }));
      await audit(req, { action: `${opts.audit.entityType}.create`, entityType: opts.audit.entityType, entityId: created.id, summary: `${opts.label} "${opts.audit.name(created)}" created` });
      return reply(res, `${opts.label} created`, created, 201);
    }),

    update: asyncHandler(async (req, res) => {
      const { id } = req.params;
      const existing = await (opts.findExisting ? opts.findExisting(id) : opts.model().findUnique({ where: { id } }));
      if (!existing) throw AppError.notFound(`${opts.label} not found`);
      let data = { ...req.body }; // slugs stay stable on rename so existing links keep working
      await checkParents(data);
      if (opts.prepare) data = await opts.prepare(data, existing);
      const updated: any = await (opts.save ? opts.save(data, id) : opts.model().update({ where: { id }, data }));
      const changes = opts.changes ? opts.changes(existing, req.body) : diffFields(existing, req.body);
      if (changes) {
        await audit(req, {
          action: `${opts.audit.entityType}.update`,
          entityType: opts.audit.entityType,
          entityId: id,
          summary: `${opts.label} "${opts.audit.name(updated ?? existing)}" updated`,
          changes,
        });
      }
      return reply(res, `${opts.label} updated`, updated);
    }),

    remove: asyncHandler(async (req, res) => {
      const existing = await opts.model().findUnique({ where: { id: req.params.id } });
      if (!existing) throw AppError.notFound(`${opts.label} not found`);
      try {
        await opts.model().delete({ where: { id: req.params.id } });
      } catch (err) {
        if (isForeignKeyError(err)) {
          throw AppError.conflict(`${opts.label} is in use and cannot be deleted. Disable it instead.`);
        }
        throw err;
      }
      await audit(req, { action: `${opts.audit.entityType}.delete`, entityType: opts.audit.entityType, entityId: req.params.id, summary: `${opts.label} "${opts.audit.name(existing)}" deleted` });
      return reply(res, `${opts.label} deleted`);
    }),
  };
}

/** Settings with a secret: the secret itself is never diffed, only noted (masked) when a new one was saved. */
async function auditSecretSetting(
  req: Request,
  key: "email" | "pusher",
  summary: string,
  existing: Record<string, unknown> | null,
  sent: Record<string, unknown>,
  secretField: string,
  secretSaved: boolean
) {
  const changes: AuditChanges = { ...(diffFields(existing, sent) ?? {}) };
  delete changes[secretField];
  if (secretSaved) changes[secretField] = { from: SECRET_MASK, to: SECRET_MASK };
  if (Object.keys(changes).length) await audit(req, { action: `settings.${key}`, entityType: "settings", entityId: key, summary, changes });
}

const fieldError = (field: string, message: string) => AppError.badRequest(message, { [field]: [message] });

function assertSalePrice(salePrice: number | null | undefined, price: Prisma.Decimal) {
  if (salePrice != null && salePrice >= Number(price)) throw fieldError("salePrice", `Sale price must be lower than the regular price (${Number(price)})`);
}

const sliders = crud({
  label: "Slider",
  model: () => prisma.slider,
  list: { orderBy: { serial: "asc" } },
  audit: { entityType: "slider", name: (r) => r.title ?? String(r.serial) },
});

const categories = crud({
  label: "Category",
  model: () => prisma.category,
  audit: { entityType: "category", name: (r) => r.name },
  slugFrom: "name",
  list: { include: { _count: { select: { subCategories: true, products: true } } }, orderBy: { name: "asc" } },
});

const subCategories = crud({
  label: "SubCategory",
  model: () => prisma.subCategory,
  audit: { entityType: "subcategory", name: (r) => r.name },
  slugFrom: "name",
  parents: [{ field: "categoryId", model: () => prisma.category, label: "Category" }],
  list: {
    include: { category: { select: { name: true } }, _count: { select: { childCategories: true, products: true } } },
    orderBy: { name: "asc" },
  },
});

const childCategories = crud({
  label: "ChildCategory",
  model: () => prisma.childCategory,
  audit: { entityType: "childcategory", name: (r) => r.name },
  slugFrom: "name",
  parents: [{ field: "subCategoryId", model: () => prisma.subCategory, label: "Sub-category" }],
  list: {
    include: { subCategory: { select: { name: true, category: { select: { name: true } } } }, _count: { select: { products: true } } },
    orderBy: { name: "asc" },
  },
});

const brands = crud({
  label: "Brand",
  model: () => prisma.brand,
  audit: { entityType: "brand", name: (r) => r.name },
  slugFrom: "name",
  list: { include: { _count: { select: { products: true } } }, orderBy: { name: "asc" } },
});

const coupons = crud({
  label: "Coupon",
  model: () => prisma.coupon,
  audit: { entityType: "coupon", name: (r) => r.code },
  list: { orderBy: { createdAt: "desc" } },
  prepare: (data, existing) => {
    const merged = { ...existing, ...data };
    if (new Date(merged.endDate) < new Date(merged.startDate)) throw fieldError("endDate", "End date must be after the start date");
    if (merged.discountType === "PERCENT" && Number(merged.discount) > 100) throw fieldError("discount", "A percentage discount cannot exceed 100");
    if (existing && data.quantity !== undefined && data.quantity < existing.totalUsed) {
      throw fieldError("quantity", `Quantity cannot be lower than the ${existing.totalUsed} already redeemed`);
    }
    return data;
  },
});

/** Menus are two levels deep: header item > dropdown link, footer column > link. */
const menuItems = crud({
  label: "Menu item",
  model: () => prisma.menuItem,
  audit: { entityType: "menu_item", name: (r) => r.label },
  list: { orderBy: [{ location: "asc" }, { serial: "asc" }, { createdAt: "asc" }] },
  prepare: async (data, existing) => {
    const m = { ...existing, ...data };
    if (m.parentId) {
      if (m.parentId === existing?.id) throw fieldError("parentId", "An item cannot be placed under itself");
      const parent = await prisma.menuItem.findUnique({ where: { id: m.parentId }, select: { location: true, parentId: true } });
      if (!parent || parent.location !== m.location) throw fieldError("parentId", "Choose an item from the same menu");
      if (parent.parentId) throw fieldError("parentId", "Menus can only be two levels deep");
      if (existing && (await prisma.menuItem.count({ where: { parentId: existing.id } })) > 0) {
        throw fieldError("parentId", "Move or delete the links under this item first");
      }
    }
    const isColumn = m.location === "FOOTER" && !m.parentId;
    if (!isColumn && !m.url) throw fieldError("url", "Link is required");
    return isColumn ? { ...data, url: null } : data;
  },
});

const pincodes = crud({
  label: "Pincode",
  model: () => prisma.serviceablePincode,
  list: { orderBy: { pincode: "asc" } },
  audit: { entityType: "pincode", name: (r) => r.pincode },
});
const shippingRules = crud({
  label: "Shipping rule",
  model: () => prisma.shippingRule,
  list: { orderBy: { createdAt: "desc" } },
  audit: { entityType: "shipping_rule", name: (r) => r.name },
});

const blogCategories = crud({
  label: "Blog category",
  model: () => prisma.blogCategory,
  audit: { entityType: "blog_category", name: (r) => r.name },
  slugFrom: "name",
  list: { include: { _count: { select: { blogs: true } } }, orderBy: { name: "asc" } },
});

const blogs = crud({
  label: "Blog post",
  model: () => prisma.blog,
  audit: { entityType: "blog", name: (r) => r.title },
  slugFrom: "title",
  parents: [{ field: "categoryId", model: () => prisma.blogCategory, label: "Blog category" }],
  list: { include: { category: { select: { name: true } }, _count: { select: { comments: true } } }, orderBy: { createdAt: "desc" } },
});

/** Catalogue consistency: category > sub-category > child category must form one chain, offers must be sane. */
async function prepareProduct(data: any, existing?: any) {
  const m = { ...existing, ...data };

  for (const [field, model, label] of [
    ["categoryId", prisma.category, "Category"],
    ["subCategoryId", prisma.subCategory, "Sub-category"],
    ["childCategoryId", prisma.childCategory, "Child category"],
    ["brandId", prisma.brand, "Brand"],
  ] as const) {
    if (data[field] && !(await (model as any).findUnique({ where: { id: data[field] }, select: { id: true } }))) {
      throw fieldError(field, `${label} not found`);
    }
  }
  if (m.subCategoryId) {
    const sub = await prisma.subCategory.findUnique({ where: { id: m.subCategoryId }, select: { categoryId: true } });
    if (sub && sub.categoryId !== m.categoryId) throw fieldError("subCategoryId", "This sub-category does not belong to the selected category");
  }
  if (m.childCategoryId) {
    if (!m.subCategoryId) throw fieldError("childCategoryId", "Select a sub-category before a child category");
    const child = await prisma.childCategory.findUnique({ where: { id: m.childCategoryId }, select: { subCategoryId: true } });
    if (child && child.subCategoryId !== m.subCategoryId) throw fieldError("childCategoryId", "This child category does not belong to the selected sub-category");
  }

  const price = Number(m.price);
  if (m.offerPrice !== null && m.offerPrice !== undefined && Number(m.offerPrice) > price) {
    throw fieldError("offerPrice", "Offer price cannot be higher than the regular price");
  }
  if (m.offerStartDate && m.offerEndDate && new Date(m.offerEndDate) < new Date(m.offerStartDate)) {
    throw fieldError("offerEndDate", "Offer end date must be after the start date");
  }
  return data;
}

/** Photos and options have no position column: they are listed oldest first, so new rows get increasing timestamps. */
const productRows = {
  imageGallery: { select: { id: true, image: true }, orderBy: { createdAt: "asc" } },
  variants: { include: { items: { orderBy: [{ createdAt: "asc" }, { name: "asc" }] } }, orderBy: [{ createdAt: "asc" }, { name: "asc" }] },
} satisfies Prisma.ProductInclude;

const increasingTimes = () => {
  let next = Date.now();
  return () => new Date(next++);
};

/** Replaces the extra photos, unless nothing changed. */
async function saveGallery(tx: Prisma.TransactionClient, productId: string, gallery: string[]) {
  const images = [...new Set(gallery)];
  const current = await tx.productImageGallery.findMany({ where: { productId }, ...productRows.imageGallery });
  if (current.length === images.length && current.every((row, i) => row.image === images[i])) return;

  const createdAt = increasingTimes();
  await tx.productImageGallery.deleteMany({ where: { productId } });
  await tx.productImageGallery.createMany({ data: images.map((image) => ({ productId, image, createdAt: createdAt() })) });
}

/** Every group gets exactly one default, and it must be a value shoppers can see (when there is one). */
function withDefault<T extends { isDefault: boolean; visible: boolean }>(items: T[]): T[] {
  const pick = items.find((i) => i.isDefault && i.visible) ?? items.find((i) => i.visible) ?? items.find((i) => i.isDefault) ?? items[0];
  return items.map((i) => ({ ...i, isDefault: i === pick }));
}

/** Takes the row with this id off the list, so one id cannot be used twice. */
function claimRow<T>(rows: Map<string, T>, id: string | undefined, field: string): T | undefined {
  if (!id) return undefined;
  const row = rows.get(id);
  if (!row) throw fieldError(field, "This option is no longer part of the product. Reload the page and try again");
  rows.delete(id);
  return row;
}

/** Stock can be counted for one option only (sizes or colours, not their combinations), and then for each of its values. */
function assertOptionStock(groups: { visible: boolean; stock: number | null }[][]) {
  const counted = groups.flatMap((items, g) => (items.some((i) => i.stock !== null) ? [g] : []));
  if (counted.length > 1) throw fieldError(`variants.${counted[1]}.items.0.stock`, "Stock can be counted for one option only");
  for (const g of counted) {
    const missing = groups[g].findIndex((i) => i.visible && i.stock === null);
    if (missing >= 0) throw fieldError(`variants.${g}.items.${missing}.stock`, "Enter the stock of every value, or leave all empty");
  }
}

/**
 * Makes the option groups match the submitted list. Rows sent with an id keep it (carts refer to value ids)
 * and their status; rows left out are deleted.
 */
async function saveVariants(tx: Prisma.TransactionClient, productId: string, variants: ProductVariantInput[]) {
  const current = await tx.productVariant.findMany({ where: { productId }, include: { items: true } });
  const groupsLeft = new Map(current.map((g) => [g.id, g]));

  const groups = variants.map(({ id, name, items }, g) => {
    const group = claimRow(groupsLeft, id, `variants.${g}.id`);
    const itemsLeft = new Map((group?.items ?? []).map((i) => [i.id, i]));
    const rows = items.map((item, i) => {
      const row = claimRow(itemsLeft, item.id, `variants.${g}.items.${i}.id`);
      return { row, name: item.name, price: item.price, isDefault: item.isDefault, visible: row?.status ?? true, stock: item.stock === undefined ? (row?.stock ?? null) : item.stock };
    });
    return { group, name, items: withDefault(rows), removed: [...itemsLeft.keys()] };
  });

  assertOptionStock(groups.map((g) => g.items));

  const createdAt = increasingTimes();
  await tx.productVariant.deleteMany({ where: { id: { in: [...groupsLeft.keys()] } } });
  for (const { group, name, items, removed } of groups) {
    const groupId = group?.id ?? (await tx.productVariant.create({ data: { productId, name, createdAt: createdAt() } })).id;
    if (group && group.name !== name) await tx.productVariant.update({ where: { id: groupId }, data: { name } });
    if (removed.length) await tx.productVariantItem.deleteMany({ where: { id: { in: removed } } });

    for (const { row, name, price, isDefault, stock } of items) {
      if (!row || (row.name === name && Number(row.price) === price && row.isDefault === isDefault && row.stock === stock)) continue;
      await tx.productVariantItem.update({ where: { id: row.id }, data: { name, price, isDefault, stock } });
    }
    const added = items.filter((i) => !i.row);
    if (added.length) {
      await tx.productVariantItem.createMany({
        data: added.map(({ name, price, isDefault, stock }) => ({ productVariantId: groupId, name, price, isDefault, stock, createdAt: createdAt() })),
      });
    }
  }
}

/** Writes the product with its photos and options together. `gallery` / `variants` left out = unchanged. */
function saveProduct({ gallery, variants, ...data }: any, id?: string) {
  return prisma.$transaction(
    async (tx) => {
      // Locked first, so two saves of one product cannot interleave.
      if (id) await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ${id} FOR UPDATE`;
      const product = id ? await tx.product.update({ where: { id }, data }) : await tx.product.create({ data });
      if (gallery) await saveGallery(tx, product.id, gallery);
      if (variants) await saveVariants(tx, product.id, variants);
      await syncProductStock(tx, product.id);
      return tx.product.findUniqueOrThrow({ where: { id: product.id }, include: productRows });
    },
    { timeout: 20_000 }
  );
}

const productListInclude = { category: { select: { name: true } }, ...productRows };

type ProductWithRows = Prisma.ProductGetPayload<{ include: typeof productRows }>;

/** "Size (3), Colour (2)"; empty when the product has no options. */
const optionsText = (groups: { name: string; items: unknown[] }[]) => groups.map((g) => `${g.name} (${g.items.length})`).join(", ");
const photosText = (n: number) => `${n} ${n === 1 ? "photo" : "photos"}`;

function productChanges(existing: ProductWithRows, body: any): AuditChanges | null {
  const { gallery, variants, ...rest } = body as { gallery?: string[]; variants?: ProductVariantInput[] } & Record<string, unknown>;
  const changes: AuditChanges = diffFields(existing, rest) ?? {};
  if (gallery) {
    const before = existing.imageGallery.map((g) => g.image);
    const after = [...new Set(gallery)];
    if (before.length !== after.length || before.some((img, i) => img !== after[i])) {
      changes.gallery = { from: photosText(before.length), to: photosText(after.length) };
    }
  }
  if (variants) {
    const from = optionsText(existing.variants);
    const to = optionsText(variants);
    if (from !== to) changes.options = { from: from || "None", to: to || "None" };
  }
  return Object.keys(changes).length ? changes : null;
}

const products = crud({
  label: "Product",
  model: () => prisma.product,
  slugFrom: "name",
  list: { include: productListInclude, orderBy: { createdAt: "desc" } },
  prepare: prepareProduct,
  save: saveProduct,
  audit: { entityType: "product", name: (r) => r.name },
  findExisting: (id) => prisma.product.findUnique({ where: { id }, include: productRows }),
  changes: productChanges,
});

// ---------------------------------------------------------------------------
// Controller
// ---------------------------------------------------------------------------
export class AdminController {
  static getDashboard = asyncHandler(async (_req, res) => {
    return res.json({ success: true, data: await dashboardSummary() });
  });

  static getDashboardSales = asyncHandler(async (req, res) => {
    return res.json({ success: true, data: await dashboardSales(Number(req.query.days)) });
  });

  static getDashboardTop = asyncHandler(async (req, res) => {
    return res.json({ success: true, data: await dashboardTop(Number(req.query.days)) });
  });

  // ----- Orders -----
  static getOrders = asyncHandler(async (req, res) => {
    const { status, q, page } = req.query as { status?: OrderStatus; q?: string; page?: number };
    const invoiceId = /^#?\d{1,9}$/.test(q ?? "") ? Number(q!.replace("#", "")) : undefined;
    const where: Prisma.OrderWhereInput = {
      ...(status && { orderStatus: status }),
      ...(q && {
        OR: [
          ...(invoiceId !== undefined ? [{ invoiceId }] : []),
          { user: { OR: [{ name: contains(q) }, { email: contains(q) }] } },
          { orderAddress: { path: ["name"], string_contains: q } },
          { orderAddress: { path: ["phone"], string_contains: q } },
          { trackingNumber: contains(q) },
        ],
      }),
    };
    return listRows(
      res,
      page,
      () => prisma.order.count({ where }),
      (range) =>
        prisma.order.findMany({
          where,
          include: {
            user: { select: { name: true, email: true } },
            orderProducts: true,
            transaction: true,
            shipments: { where: { active: true }, select: { id: true, status: true, awb: true, labelUrl: true, lastError: true } },
          },
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          ...range,
        })
    );
  });

  static updateOrderStatus = asyncHandler(async (req, res) => {
    const result = await applyOrderStatus(req.params.id, req.body);
    if (result.changed) await audit(req, orderStatusAuditEntry(result));
    // "Book the parcel when an order is ready to ship" (shipping settings). A booking problem never undoes the status change.
    const shipping = result.changed && result.order.orderStatus === "PROCESSED_AND_READY_TO_SHIP" ? await autoShipIfEnabled(result.order.id, req) : null;
    return res.json({ success: true, message: "Order status updated successfully", data: result.order, ...(shipping && { shipping }) });
  });

  /** Everything a shipping label and a bill need: the orders (in the order requested) and the seller's details. */
  static getOrdersForPrint = asyncHandler(async (req, res) => {
    const { ids } = req.query as unknown as { ids: string[] };
    const [rows, seller] = await Promise.all([
      prisma.order.findMany({
        where: { id: { in: ids } },
        include: { transaction: { select: { transactionId: true } }, orderProducts: { include: { product: { select: { sku: true } } } } },
      }),
      prisma.generalSetting.findFirst({
        select: { siteName: true, legalName: true, contactEmail: true, contactPhone: true, contactAddress: true, gstin: true, gstPercent: true, hsnCode: true },
      }),
    ]);
    const byId = new Map(rows.map((o) => [o.id, o]));
    return res.json({ success: true, data: { seller, orders: ids.flatMap((i) => byId.get(i) ?? []) } });
  });

  static updateShipment = asyncHandler(async (req, res) => {
    const { courierName, trackingNumber } = req.body as { courierName: string | null; trackingNumber: string | null };
    const order = await prisma.order.findUnique({ where: { id: req.params.id }, select: { orderStatus: true, invoiceId: true, courierName: true, trackingNumber: true } });
    if (!order) throw AppError.notFound("Order not found");
    if (order.orderStatus === OrderStatus.CANCELED) throw AppError.conflict("This order was cancelled");
    const booked = await prisma.shipment.findFirst({ where: { orderId: req.params.id, active: true, awb: { not: null } }, select: { id: true } });
    if (booked) throw AppError.conflict("This parcel was booked through Shiprocket, so its courier and AWB are kept in step automatically");
    const updated = await prisma.order.update({ where: { id: req.params.id }, data: { courierName, trackingNumber } });
    const changes = diffFields(order, { courierName, trackingNumber });
    if (changes) {
      await audit(req, { action: "order.shipment", entityType: "order", entityId: updated.id, summary: `Order #${order.invoiceId}: courier details saved`, changes });
    }
    return reply(res, "Courier details saved", updated);
  });

  // ----- Users -----
  static getUsers = asyncHandler(async (req, res) => {
    const { role, status, q, page } = req.query as { role?: Role; status?: "true" | "false"; q?: string; page?: number };
    const where: Prisma.UserWhereInput = {
      ...(role && { role }),
      ...(status && { status: status === "true" }),
      ...(q && { OR: [{ name: contains(q) }, { email: contains(q) }, { phone: contains(q) }] }),
    };
    return listRows(
      res,
      page,
      () => prisma.user.count({ where }),
      (range) =>
        prisma.user.findMany({
          where,
          select: { id: true, name: true, email: true, phone: true, role: true, status: true, createdAt: true },
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          ...range,
        })
    );
  });

  static updateUserStatus = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { status } = req.body as { status: boolean };

    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) throw AppError.notFound("User not found");

    if (!status) {
      if (target.id === req.user!.id) throw AppError.badRequest("You cannot deactivate your own account");
      if (target.role === "ADMIN" && target.status) {
        const otherAdmins = await prisma.user.count({ where: { role: "ADMIN", status: true, id: { not: id } } });
        if (otherAdmins === 0) throw AppError.conflict("At least one active admin account is required");
      }
    }

    const user = await prisma.user.update({
      where: { id },
      data: { status },
      select: { id: true, name: true, email: true, role: true, status: true },
    });
    if (target.status !== status) {
      await audit(req, {
        action: status ? "user.enable" : "user.disable",
        entityType: "user",
        entityId: id,
        summary: `Account ${target.email} ${status ? "enabled" : "disabled"}`,
        changes: { status: { from: target.status, to: status } },
      });
    }
    return reply(res, "User status updated", user);
  });

  static createUser = asyncHandler(async (req, res) => {
    const { name, email, password, role, phone } = req.body as { name: string; email: string; password: string; role: Role; phone?: string };
    if (await prisma.user.findUnique({ where: { email } })) throw AppError.conflict("Email already exists");

    const user = await prisma.user.create({
      data: { name, email, phone, role, status: true, password: await bcrypt.hash(password, 10) },
      select: { id: true, name: true, email: true, role: true },
    });
    await audit(req, { action: "user.create", entityType: "user", entityId: user.id, summary: `Created ${user.role} account ${user.name} <${user.email}>` });
    return reply(res, "User created", user, 201);
  });

  // ----- Simple resources -----
  static getSliders = sliders.list;
  static createSlider = sliders.create;
  static updateSlider = sliders.update;
  static deleteSlider = sliders.remove;

  static getCategories = categories.list;
  static createCategory = categories.create;
  static updateCategory = categories.update;
  static deleteCategory = categories.remove;

  static getSubCategories = subCategories.list;
  static createSubCategory = subCategories.create;
  static updateSubCategory = subCategories.update;
  static deleteSubCategory = subCategories.remove;

  static getChildCategories = childCategories.list;
  static createChildCategory = childCategories.create;
  static updateChildCategory = childCategories.update;
  static deleteChildCategory = childCategories.remove;

  static getBrands = brands.list;
  static createBrand = brands.create;
  static updateBrand = brands.update;
  static deleteBrand = brands.remove;

  static getProducts = asyncHandler(async (req, res) => {
    const { q, page, stock } = req.query as { q?: string; page?: number; stock?: "out" | "low" };
    const where: Prisma.ProductWhereInput = q ? { OR: [{ name: contains(q) }, { sku: contains(q) }, { category: { name: contains(q) } }] } : {};
    // Same rules as the dashboard's sold-out / low-stock counts, so its links open the matching list.
    if (stock === "out") Object.assign(where, { status: true, qty: { lte: 0 } });
    if (stock === "low") Object.assign(where, { status: true, qty: { gt: 0, lte: LOW_STOCK_AT } });
    return listRows(
      res,
      page,
      () => prisma.product.count({ where }),
      (range) => prisma.product.findMany({ where, include: productListInclude, orderBy: [{ createdAt: "desc" }, { id: "asc" }], ...range })
    );
  });
  static createProduct = products.create;
  static updateProduct = products.update;
  static deleteProduct = products.remove;

  static getCoupons = coupons.list;
  static createCoupon = coupons.create;
  static updateCoupon = coupons.update;
  static deleteCoupon = coupons.remove;

  static getMenuItems = menuItems.list;
  static createMenuItem = menuItems.create;
  static updateMenuItem = menuItems.update;
  static deleteMenuItem = menuItems.remove;

  static getStoreContent = asyncHandler(async (_req, res) => {
    const row = await prisma.storeContent.findUnique({ where: { id: "main" } });
    return res.json({ success: true, data: mergeStoreContent(row?.data) });
  });

  static updateStoreContent = asyncHandler(async (req, res) => {
    const { prev, next: data } = await prisma.$transaction(async (tx) => {
      // Two admins saving different sections must not undo each other.
      await tx.$executeRaw`INSERT INTO "StoreContent" ("id", "data", "updatedAt") VALUES ('main', '{}', NOW()) ON CONFLICT ("id") DO NOTHING`;
      const [row] = await tx.$queryRaw<{ data: Prisma.JsonObject }[]>`SELECT "data" FROM "StoreContent" WHERE "id" = 'main' FOR UPDATE`;
      const next = { ...row.data, ...req.body };
      await tx.storeContent.update({ where: { id: "main" }, data: { data: next } });
      return { prev: row.data, next };
    });
    const changes = diffFields(prev, req.body);
    if (changes) {
      await audit(req, { action: "content.update", entityType: "content", entityId: "main", summary: `Store content updated: ${Object.keys(req.body).join(", ")}`, changes });
    }
    return reply(res, "Store content saved", mergeStoreContent(data));
  });

  static getFooterSetting = asyncHandler(async (_req, res) => {
    return res.json({ success: true, data: await prisma.footerSetting.findUnique({ where: { id: "main" } }) });
  });

  static updateFooterSetting = asyncHandler(async (req, res) => {
    const existing = await prisma.footerSetting.findUnique({ where: { id: "main" } });
    const saved = await prisma.footerSetting.upsert({ where: { id: "main" }, update: req.body, create: { ...req.body, id: "main" } });
    const changes = diffFields(existing, req.body);
    if (changes) await audit(req, { action: "footer.update", entityType: "footer", entityId: "main", summary: "Footer updated", changes });
    return reply(res, "Footer updated", saved);
  });

  static getPincodes = pincodes.list;
  static createPincode = pincodes.create;
  static updatePincode = pincodes.update;
  static deletePincode = pincodes.remove;

  static getStockAlerts = asyncHandler(async (_req, res) => {
    const rows = await prisma.stockAlert.findMany({
      take: MAX_ROWS,
      orderBy: { createdAt: "desc" },
      include: { product: { select: { name: true, slug: true, qty: true } } },
    });
    return res.json({ success: true, data: rows });
  });

  static getShippingRules = shippingRules.list;
  static createShippingRule = shippingRules.create;
  static updateShippingRule = shippingRules.update;
  static deleteShippingRule = shippingRules.remove;

  static getBlogCategories = blogCategories.list;
  static createBlogCategory = blogCategories.create;
  static updateBlogCategory = blogCategories.update;
  static deleteBlogCategory = blogCategories.remove;

  static getBlogs = blogs.list;
  static createBlog = blogs.create;
  static updateBlog = blogs.update;
  static deleteBlog = blogs.remove;

  // ----- Reviews -----
  static getReviews = asyncHandler(async (_req, res) => {
    const reviews = await prisma.productReview.findMany({
      include: { product: { select: { name: true, slug: true } }, user: { select: { name: true, email: true } } },
      orderBy: { createdAt: "desc" },
      take: MAX_ROWS,
    });
    return res.json({ success: true, data: reviews });
  });

  static updateReviewStatus = asyncHandler(async (req, res) => {
    const review = await prisma.productReview.update({
      where: { id: req.params.id },
      data: { status: req.body.status },
      include: { product: { select: { name: true } } },
    });
    const { product, ...row } = review;
    await audit(req, {
      action: review.status ? "review.approve" : "review.hide",
      entityType: "review",
      entityId: review.id,
      summary: `Review on "${product.name}" ${review.status ? "approved" : "hidden"}`,
    });
    return reply(res, "Review status updated", row);
  });

  // ----- Flash sale -----
  static getFlashSale = asyncHandler(async (_req, res) => {
    const flashSale = await prisma.flashSale.findFirst({
      include: { products: { include: { product: { select: { id: true, name: true, price: true, thumbImage: true, status: true } } }, orderBy: { createdAt: "asc" } } },
    });
    return res.json({ success: true, data: flashSale });
  });

  static updateFlashSale = asyncHandler(async (req, res) => {
    const { endDate, showAtHome } = req.body as { endDate?: Date; showAtHome?: boolean };
    const existing = await prisma.flashSale.findFirst();

    if (!existing && !endDate) throw fieldError("endDate", "End date is required");
    if (endDate && endDate.getTime() <= Date.now()) throw fieldError("endDate", "End date must be in the future");

    const flashSale = existing
      ? await prisma.flashSale.update({ where: { id: existing.id }, data: { endDate, showAtHome } })
      : await prisma.flashSale.create({ data: { endDate: endDate!, showAtHome: showAtHome ?? false } });
    const changes = diffFields(existing, { endDate, showAtHome });
    if (changes) await audit(req, { action: "flash_sale.update", entityType: "flash_sale", entityId: flashSale.id, summary: "Flash sale settings updated", changes });
    return reply(res, "Flash sale updated", flashSale);
  });

  static addFlashSaleProduct = asyncHandler(async (req, res) => {
    const { flashSaleId, productId, salePrice, showAtHome } = req.body as { flashSaleId: string; productId: string; salePrice?: number | null; showAtHome: boolean };
    if (!(await prisma.flashSale.findUnique({ where: { id: flashSaleId }, select: { id: true } }))) throw fieldError("flashSaleId", "Flash sale not found");
    const product = await prisma.product.findUnique({ where: { id: productId }, select: { price: true, name: true } });
    if (!product) throw fieldError("productId", "Product not found");
    assertSalePrice(salePrice, product.price);

    try {
      const item = await prisma.flashSaleProduct.create({ data: { flashSaleId, productId, salePrice, showAtHome, status: true } });
      await audit(req, {
        action: "flash_sale.product_add",
        entityType: "flash_sale",
        entityId: item.id,
        summary: `"${product.name}" added to flash sale`,
        changes: diffFields(null, { salePrice: salePrice ?? null, showAtHome }),
      });
      return reply(res, "Product added to flash sale", item, 201);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw AppError.conflict("This product is already in the flash sale");
      throw err;
    }
  });

  static updateFlashSaleProduct = asyncHandler(async (req, res) => {
    const { salePrice, showAtHome } = req.body as { salePrice?: number | null; showAtHome?: boolean };
    const item = await prisma.flashSaleProduct.findUnique({
      where: { id: req.params.id },
      select: { salePrice: true, showAtHome: true, product: { select: { price: true, name: true } } },
    });
    if (!item) throw AppError.notFound("This product is not in the flash sale");
    assertSalePrice(salePrice, item.product.price);
    const updated = await prisma.flashSaleProduct.update({ where: { id: req.params.id }, data: { salePrice, showAtHome } });
    const changes = diffFields(item, { salePrice, showAtHome });
    if (changes) {
      await audit(req, { action: "flash_sale.product_update", entityType: "flash_sale", entityId: updated.id, summary: `"${item.product.name}" updated in flash sale`, changes });
    }
    return reply(res, "Flash sale price saved", updated);
  });

  static removeFlashSaleProduct = asyncHandler(async (req, res) => {
    const item = await prisma.flashSaleProduct.findUnique({ where: { id: req.params.id }, select: { product: { select: { name: true } } } });
    if (!item) throw AppError.notFound("This product is not in the flash sale");
    await prisma.flashSaleProduct.delete({ where: { id: req.params.id } });
    await audit(req, { action: "flash_sale.product_remove", entityType: "flash_sale", entityId: req.params.id, summary: `"${item.product.name}" removed from flash sale` });
    return reply(res, "Product removed from flash sale");
  });

  // ----- Advertisements -----
  static getAdvertisements = asyncHandler(async (_req, res) => {
    return res.json({ success: true, data: await prisma.advertisement.findMany() });
  });

  static updateAdvertisement = asyncHandler(async (req, res) => {
    const { key, value } = req.body as { key: string; value: Prisma.InputJsonObject };
    const existing = await prisma.advertisement.findUnique({ where: { key } });
    const ad = await prisma.advertisement.upsert({ where: { key }, update: { value }, create: { key, value } });
    const changes = diffFields(existing?.value as Record<string, unknown> | undefined, value as Record<string, unknown>);
    if (changes) await audit(req, { action: "advertisement.update", entityType: "advertisement", entityId: key, summary: `Banner "${key}" updated`, changes });
    return reply(res, "Advertisement banner updated", ad);
  });

  // ----- Blog comments -----
  static getBlogComments = asyncHandler(async (_req, res) => {
    const comments = await prisma.blogComment.findMany({
      include: { blog: { select: { title: true, slug: true } }, user: { select: { name: true, email: true } } },
      orderBy: { createdAt: "desc" },
      take: MAX_ROWS,
    });
    return res.json({ success: true, data: comments });
  });

  static updateBlogCommentStatus = asyncHandler(async (req, res) => {
    const { blog, ...comment } = await prisma.blogComment.update({
      where: { id: req.params.id },
      data: { status: req.body.status },
      include: { blog: { select: { title: true } } },
    });
    await audit(req, {
      action: comment.status ? "blog_comment.approve" : "blog_comment.hide",
      entityType: "blog_comment",
      entityId: comment.id,
      summary: `Comment on "${blog.title}" ${comment.status ? "approved" : "hidden"}`,
    });
    return reply(res, "Comment status updated", comment);
  });

  static deleteBlogComment = asyncHandler(async (req, res) => {
    const { blog } = await prisma.blogComment.delete({ where: { id: req.params.id }, include: { blog: { select: { title: true } } } });
    await audit(req, { action: "blog_comment.delete", entityType: "blog_comment", entityId: req.params.id, summary: `Comment on "${blog.title}" deleted` });
    return reply(res, "Comment deleted");
  });

  // ----- Contact inbox -----
  static getContactMessages = asyncHandler(async (_req, res) => {
    const [messages, unread] = await Promise.all([
      prisma.contactMessage.findMany({ orderBy: { createdAt: "desc" }, take: MAX_ROWS }),
      prisma.contactMessage.count({ where: { isRead: false } }),
    ]);
    return res.json({ success: true, data: messages, unread });
  });

  static updateContactMessage = asyncHandler(async (req, res) => {
    const message = await prisma.contactMessage.update({ where: { id: req.params.id }, data: { isRead: req.body.isRead } });
    await audit(req, {
      action: message.isRead ? "message.read" : "message.unread",
      entityType: "message",
      entityId: message.id,
      summary: `Message from ${message.email} marked as ${message.isRead ? "read" : "unread"}`,
    });
    return reply(res, "Message updated", message);
  });

  static deleteContactMessage = asyncHandler(async (req, res) => {
    const message = await prisma.contactMessage.delete({ where: { id: req.params.id } });
    await audit(req, { action: "message.delete", entityType: "message", entityId: message.id, summary: `Message from ${message.email} deleted` });
    return reply(res, "Message deleted");
  });

  // ----- Newsletter -----
  static getSubscribers = asyncHandler(async (_req, res) => {
    const subscribers = await prisma.newsletterSubscriber.findMany({
      // The verification token is a secret link; never show it in the admin list
      select: { id: true, email: true, isVerified: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: MAX_ROWS,
    });
    return res.json({ success: true, data: subscribers });
  });

  static sendSubscribersMail = asyncHandler(async (_req, res) => {
    // No mail transport exists yet. Say so instead of pretending the message was queued.
    const recipients = await prisma.newsletterSubscriber.count({ where: { isVerified: true } });
    return res.status(501).json({
      success: false,
      message: `Email sending is not configured yet, so nothing was sent (${recipients} verified subscriber(s) would receive it).`,
    });
  });

  // ----- Settings (secrets are never returned) -----
  static getSettings = asyncHandler(async (_req, res) => {
    const [general, email, pusher, razorpay, cod] = await Promise.all([
      prisma.generalSetting.findFirst(),
      prisma.emailSetting.findFirst(),
      prisma.pusherSetting.findFirst(),
      prisma.razorpaySetting.findFirst(),
      prisma.codSetting.findFirst(),
    ]);

    return res.json({
      success: true,
      data: {
        general,
        email: email && { ...email, password: mask(email.password), hasPassword: Boolean(email.password) },
        pusher: pusher && { ...pusher, secret: mask(pusher.secret), hasSecret: Boolean(pusher.secret) },
        paymentGateways: {
          razorpay: razorpay && {
            id: razorpay.id,
            status: razorpay.status,
            countryName: razorpay.countryName,
            currencyName: razorpay.currencyName,
            currencyRate: razorpay.currencyRate,
          },
          // Razorpay API keys live in the server environment, not in the database.
          razorpayKeysConfigured: env.razorpayEnabled,
          cod,
        },
      },
    });
  });

  static updateGeneralSetting = asyncHandler(async (req, res) => {
    const existing = await prisma.generalSetting.findFirst();
    const updated = existing
      ? await prisma.generalSetting.update({ where: { id: existing.id }, data: req.body })
      : await prisma.generalSetting.create({ data: req.body });
    const changes = diffFields(existing, req.body);
    if (changes) await audit(req, { action: "settings.general", entityType: "settings", entityId: "general", summary: "General settings updated", changes });
    return reply(res, "General settings updated", updated);
  });

  static updateEmailSetting = asyncHandler(async (req, res) => {
    const { password, ...rest } = req.body as { password?: string } & Record<string, unknown>;
    const existing = await prisma.emailSetting.findFirst();
    if (!existing && keepsStoredSecret(password)) throw fieldError("password", "Password is required");

    const data = { ...rest, ...(keepsStoredSecret(password) ? {} : { password }) } as Prisma.EmailSettingUncheckedCreateInput;
    const saved = existing
      ? await prisma.emailSetting.update({ where: { id: existing.id }, data })
      : await prisma.emailSetting.create({ data });
    await auditSecretSetting(req, "email", "Email settings updated", existing, rest, "password", !keepsStoredSecret(password));
    return reply(res, "Email settings updated", { ...saved, password: mask(saved.password), hasPassword: true });
  });

  static updatePusherSetting = asyncHandler(async (req, res) => {
    const { secret, ...rest } = req.body as { secret?: string } & Record<string, unknown>;
    const existing = await prisma.pusherSetting.findFirst();
    if (!existing && keepsStoredSecret(secret)) throw fieldError("secret", "Secret is required");

    const data = { ...rest, ...(keepsStoredSecret(secret) ? {} : { secret }) } as Prisma.PusherSettingUncheckedCreateInput;
    const saved = existing
      ? await prisma.pusherSetting.update({ where: { id: existing.id }, data })
      : await prisma.pusherSetting.create({ data });
    await auditSecretSetting(req, "pusher", "Pusher settings updated", existing, rest, "secret", !keepsStoredSecret(secret));
    return reply(res, "Pusher settings updated", { ...saved, secret: mask(saved.secret), hasSecret: true });
  });

  static updatePaymentGatewaySettings = asyncHandler(async (req, res) => {
    const body = req.body as
      | { gateway: "RAZORPAY"; settings: Prisma.RazorpaySettingUpdateInput }
      | { gateway: "COD"; settings: { status: boolean } };

    if (body.gateway === "COD") {
      const existing = await prisma.codSetting.findFirst();
      const updated = existing
        ? await prisma.codSetting.update({ where: { id: existing.id }, data: body.settings })
        : await prisma.codSetting.create({ data: body.settings });
      const changes = diffFields(existing, body.settings);
      if (changes) await audit(req, { action: "settings.payment", entityType: "settings", entityId: "cod", summary: "COD settings updated", changes });
      return reply(res, "COD settings updated", updated);
    }

    const existing = await prisma.razorpaySetting.findFirst();
    const saved = existing
      ? await prisma.razorpaySetting.update({ where: { id: existing.id }, data: body.settings })
      : await prisma.razorpaySetting.create({
          // Key columns are mandatory in the schema but unused: real keys come from the environment.
          data: { ...(body.settings as Prisma.RazorpaySettingUncheckedCreateInput), razorpayKey: "managed-by-environment", razorpaySecretKey: "managed-by-environment" },
        });
    const changes = diffFields(existing, body.settings as Record<string, unknown>);
    if (changes) await audit(req, { action: "settings.payment", entityType: "settings", entityId: "razorpay", summary: "RAZORPAY settings updated", changes });
    return reply(res, "RAZORPAY settings updated", {
      id: saved.id,
      status: saved.status,
      countryName: saved.countryName,
      currencyName: saved.currencyName,
      currencyRate: saved.currencyRate,
    });
  });
}
