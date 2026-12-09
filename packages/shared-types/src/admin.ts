import { z } from "zod";
import { ImageUrlSchema, PhoneSchema, RoleEnum } from "./auth";
import { emptyToUndefined } from "./common";
import { OrderStatusEnum, PaymentStatusEnum } from "./order";
import { ProductTypeEnum } from "./product";
import { productParcelShape } from "./shipping";

// ---------- building blocks ----------
const name = (label = "Name", max = 120) =>
  z.string({ required_error: `${label} is required` }).trim().min(2, `${label} must be at least 2 characters`).max(max, `${label} must be at most ${max} characters`);
const optionalText = (max: number) => z.string().trim().max(max, `Must be at most ${max} characters`).nullish();
const requiredImage = z.string({ required_error: "Image is required" }).trim().min(1, "Image is required").pipe(ImageUrlSchema);
const optionalImage = ImageUrlSchema.nullish();
const money = (label: string) => z.coerce.number({ invalid_type_error: `${label} must be a number` }).min(0, `${label} cannot be negative`).max(10_000_000, `${label} is too large`);
const uuid = (label: string) => z.string({ required_error: `${label} is required` }).uuid(`Select a valid ${label.toLowerCase()}`);
const nullableUuid = (label: string) => z.preprocess((v) => (v === "" ? null : v), z.string().uuid(`Select a valid ${label.toLowerCase()}`).nullish());
const bool = z.boolean({ invalid_type_error: "Must be true or false" });
const nullableDate = z.preprocess((v) => (v === "" ? null : v), z.coerce.date({ invalid_type_error: "Invalid date" }).nullish());
const link = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === "" || /^\/(?!\/)\S*$/.test(v) || /^https?:\/\/\S+$/i.test(v), "Enter a site path (e.g. /products) or a full URL");

/** `schema.partial()` for update endpoints, requiring at least one field. */
export const atLeastOne = <T extends z.ZodRawShape>(shape: z.ZodObject<T>) =>
  shape.partial().refine((o) => Object.values(o).some((v) => v !== undefined), { message: "Provide at least one field to update" });

// ---------- dashboard ----------
/** How many days a dashboard chart or ranking covers. */
export const DASHBOARD_RANGES = [7, 30, 90] as const;
export const DashboardRangeQuerySchema = z.object({
  days: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number()
      .refine((n) => (DASHBOARD_RANGES as readonly number[]).includes(n), "Choose 7, 30 or 90 days")
      .default(30)
  ),
});

// ---------- orders & users ----------
/** Optional paging and search for admin lists. Without `page` the newest rows are returned unpaged. */
const listQuery = {
  q: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(100_000).optional()),
};
export const AdminListQuerySchema = z.object(listQuery);

/** Admin product list; `stock` narrows it to the products the dashboard flags as sold out or running low. */
export const AdminProductsQuerySchema = z.object({
  ...listQuery,
  stock: z.preprocess(emptyToUndefined, z.enum(["out", "low"]).optional()),
});

export const AdminOrdersQuerySchema = z.object({
  ...listQuery,
  status: z.preprocess(emptyToUndefined, OrderStatusEnum.optional()),
});

export const UpdateOrderStatusSchema = z
  .object({ orderStatus: OrderStatusEnum.optional(), paymentStatus: PaymentStatusEnum.optional() })
  .refine((o) => o.orderStatus !== undefined || o.paymentStatus !== undefined, { message: "Provide an order status or a payment status" });

/** Orders to print in one go, e.g. ?ids=<uuid>,<uuid> */
export const PrintOrdersQuerySchema = z.object({
  ids: z
    .string({ required_error: "Select at least one order" })
    .transform((v) => [...new Set(v.split(",").map((s) => s.trim()).filter(Boolean))])
    .pipe(z.array(uuid("Order")).min(1, "Select at least one order").max(50, "Print at most 50 orders at a time")),
});

const blankToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
export const UpdateShipmentSchema = z.object({
  courierName: z.preprocess(blankToNull, z.string().trim().max(60, "Must be at most 60 characters").nullable()),
  // Letters, digits and dashes only, so the number always prints as a scannable barcode.
  trackingNumber: z.preprocess(
    blankToNull,
    z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{4,30}$/, "Use 4 to 30 letters, digits or dashes").nullable()
  ),
});

export const AdminUsersQuerySchema = z.object({
  ...listQuery,
  role: z.preprocess(emptyToUndefined, RoleEnum.optional()),
  status: z.preprocess(emptyToUndefined, z.enum(["true", "false"]).optional()),
});

export const UpdateUserStatusSchema = z.object({ status: bool });

export const CreateUserSchema = z.object({
  name: name("Name", 80),
  email: z.string({ required_error: "Email is required" }).trim().toLowerCase().email("Invalid email address").max(254),
  password: z
    .string({ required_error: "Password is required" })
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password must be at most 72 characters")
    .regex(/[A-Za-z]/, "Password must contain at least one letter")
    .regex(/[0-9]/, "Password must contain at least one number"),
  role: RoleEnum.default("USER"),
  phone: PhoneSchema.optional(),
});

// ---------- catalogue ----------
const sliderShape = z.object({
  banner: requiredImage,
  type: optionalText(80),
  title: optionalText(150),
  subtitle: optionalText(200),
  startingPrice: z.preprocess((v) => (v === "" ? null : v), money("Starting price").nullish()),
  btnUrl: link.nullish(),
  btnText: optionalText(30),
  secondBtnText: optionalText(30),
  secondBtnUrl: link.nullish(),
  serial: z.coerce.number().int().min(0).max(1000).default(1),
  status: bool.default(true),
});
export const CreateSliderSchema = sliderShape;
export const UpdateSliderSchema = atLeastOne(sliderShape);

const categoryShape = z.object({
  name: name("Category name", 80),
  icon: optionalImage,
  eyebrow: optionalText(60),
  heading: optionalText(100),
  tagline: optionalText(200),
  banner: optionalImage,
  status: bool.default(true),
});
export const CreateCategorySchema = categoryShape;
export const UpdateCategorySchema = atLeastOne(categoryShape);

const subCategoryShape = z.object({ categoryId: uuid("Category"), name: name("Sub-category name", 80), status: bool.default(true) });
export const CreateSubCategorySchema = subCategoryShape;
export const UpdateSubCategorySchema = atLeastOne(subCategoryShape);

const childCategoryShape = z.object({ subCategoryId: uuid("Sub-category"), name: name("Child category name", 80), status: bool.default(true) });
export const CreateChildCategorySchema = childCategoryShape;
export const UpdateChildCategorySchema = atLeastOne(childCategoryShape);

const brandShape = z.object({ name: name("Brand name", 80), logo: optionalImage, isFeatured: bool.default(false), status: bool.default(true) });
export const CreateBrandSchema = brandShape;
export const UpdateBrandSchema = atLeastOne(brandShape);

const uniqueNames = (rows: { name: string }[]) => new Set(rows.map((r) => r.name.toLowerCase())).size === rows.length;
const optionName = (label: string) => z.string({ required_error: `${label} is required` }).trim().min(1, `${label} is required`).max(40, `${label} must be at most 40 characters`);

/** An option group of a product, e.g. Size > 2.4, 2.6. Rows with an id are kept (carts refer to option ids). */
export const ProductVariantInputSchema = z.object({
  id: z.string().uuid().optional(),
  name: optionName("Option name"),
  items: z
    .array(
      z.object({
        id: z.string().uuid().optional(),
        name: optionName("Value"),
        price: money("Extra price").default(0),
        isDefault: bool.default(false),
        // Left out = unchanged, empty = not counted separately
        stock: z.preprocess((v) => (v === "" ? null : v), z.coerce.number({ invalid_type_error: "Stock must be a number" }).int("Must be a whole number").min(0, "Cannot be negative").max(1_000_000).nullish()),
      })
    )
    .min(1, "Add at least one value")
    .max(30, "At most 30 values")
    .refine(uniqueNames, "Values must be different from each other")
    .refine((rows) => rows.filter((r) => r.isDefault).length <= 1, "Only one value can be the default"),
});
export type ProductVariantInput = z.infer<typeof ProductVariantInputSchema>;

const productShape = z.object({
  name: name("Product name", 150),
  categoryId: uuid("Category"),
  subCategoryId: nullableUuid("Sub-category"),
  childCategoryId: nullableUuid("Child category"),
  brandId: nullableUuid("Brand"),
  thumbImage: requiredImage,
  qty: z.coerce.number({ invalid_type_error: "Stock must be a number" }).int("Stock must be a whole number").min(0, "Stock cannot be negative").max(1_000_000),
  price: money("Price").refine((v) => v > 0, "Price must be greater than 0"),
  offerPrice: z.preprocess((v) => (v === "" ? null : v), money("Offer price").nullish()),
  offerStartDate: nullableDate,
  offerEndDate: nullableDate,
  shortDescription: optionalText(500),
  longDescription: optionalText(10000),
  videoLink: z.preprocess((v) => (v === "" ? null : v), z.string().trim().url("Enter a valid video URL").max(500).nullish()),
  sku: z.preprocess((v) => (v === "" ? null : v), z.string().trim().min(2).max(40).nullish()),
  productType: z.preprocess((v) => (v === "" ? null : v), ProductTypeEnum.nullish()),
  seoTitle: optionalText(70),
  seoDescription: optionalText(300),
  status: bool.default(true),
  ...productParcelShape,
  // Extra photos and option groups. Left out = unchanged; [] = remove all.
  gallery: z.array(requiredImage).max(8, "At most 8 extra photos").optional(),
  variants: z.array(ProductVariantInputSchema).max(5, "At most 5 option groups").refine(uniqueNames, "Option names must be different from each other").optional(),
});
export const CreateProductAdminSchema = productShape;
export const UpdateProductAdminSchema = atLeastOne(productShape);

export const ReviewStatusSchema = z.object({ status: bool });

// ---------- marketing ----------
export const UpdateFlashSaleSchema = z.object({
  endDate: z.coerce.date({ required_error: "End date is required", invalid_type_error: "Invalid end date" }).optional(),
  showAtHome: bool.optional(),
});
const salePrice = z.preprocess((v) => (v === "" ? null : v), money("Sale price").refine((v) => v > 0, "Sale price must be greater than 0").nullish());
export const AddFlashSaleProductSchema = z.object({
  flashSaleId: uuid("Flash sale"),
  productId: uuid("Product"),
  salePrice,
  showAtHome: bool.default(false),
});
export const UpdateFlashSaleProductSchema = z.object({ salePrice, showAtHome: bool.optional() });

const couponShape = z.object({
  name: name("Coupon name", 80),
  code: z
    .string({ required_error: "Coupon code is required" })
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{3,30}$/, "Code must be 3-30 letters, numbers, - or _"),
  quantity: z.coerce.number().int("Must be a whole number").min(1, "Quantity must be at least 1").max(1_000_000),
  maxUse: z.coerce.number().int("Must be a whole number").min(1, "Max use must be at least 1").max(1_000_000).default(1),
  startDate: z.coerce.date({ required_error: "Start date is required", invalid_type_error: "Invalid start date" }),
  endDate: z.coerce.date({ required_error: "End date is required", invalid_type_error: "Invalid end date" }),
  discountType: z.enum(["PERCENT", "AMOUNT"], { required_error: "Discount type is required" }),
  discount: z.coerce.number({ invalid_type_error: "Discount must be a number" }).gt(0, "Discount must be greater than 0").max(10_000_000),
  status: bool.default(true),
});
export const CreateCouponSchema = couponShape
  .refine((c) => c.endDate >= c.startDate, { message: "End date must be after the start date", path: ["endDate"] })
  .refine((c) => c.discountType !== "PERCENT" || c.discount <= 100, { message: "A percentage discount cannot exceed 100", path: ["discount"] });
export const UpdateCouponSchema = atLeastOne(couponShape);

const shippingShape = z.object({
  name: name("Shipping name", 80),
  type: z.enum(["flat_cost", "min_cost"], { errorMap: () => ({ message: "Choose flat cost or minimum order cost" }) }).default("flat_cost"),
  minCost: money("Minimum order cost").default(0),
  cost: money("Shipping cost"),
  status: bool.default(true),
});
export const CreateShippingRuleSchema = shippingShape;
export const UpdateShippingRuleSchema = atLeastOne(shippingShape);

const pincodeShape = z.object({
  pincode: z.string({ required_error: "Pincode is required" }).trim().regex(/^[1-9][0-9]{5}$/, "Enter a valid 6-digit pincode"),
  city: optionalText(60),
  state: optionalText(60),
  deliveryDays: z.coerce.number().int("Whole days only").min(0).max(60).default(5),
  codAvailable: bool.default(true),
  status: bool.default(true),
});
export const CreatePincodeSchema = pincodeShape;
export const UpdatePincodeSchema = atLeastOne(pincodeShape);

export const UpdateAdvertisementSchema = z.object({
  key: z.string({ required_error: "Key is required" }).trim().regex(/^[a-z0-9_]{3,60}$/, "Key may only contain lowercase letters, numbers and _"),
  value: z
    .object({ banner: optionalImage, url: link.nullish(), status: bool.optional() })
    .passthrough(),
});

// ---------- storefront menus ----------
export const MenuLocationEnum = z.enum(["HEADER", "FOOTER"], { errorMap: () => ({ message: "Choose the header or the footer" }) });

const menuItemShape = z.object({
  location: MenuLocationEnum,
  parentId: nullableUuid("Parent"),
  label: z.string({ required_error: "Label is required" }).trim().min(1, "Label is required").max(40, "Label must be at most 40 characters"),
  url: z.preprocess((v) => (v === "" ? null : v), link.nullish()),
  highlight: bool.default(false),
  serial: z.coerce.number({ invalid_type_error: "Order must be a number" }).int("Order must be a whole number").min(0, "Order cannot be negative").max(1000).default(1),
  status: bool.default(true),
});
export const CreateMenuItemSchema = menuItemShape;
/** An item never moves between the header and the footer. */
export const UpdateMenuItemSchema = atLeastOne(menuItemShape.omit({ location: true }));

const socialUrl = (label: string) =>
  z.preprocess(
    (v) => (v === "" ? null : v),
    z.string().trim().url(`Enter a valid ${label} URL`).max(300).regex(/^https?:\/\//i, `Enter a valid ${label} URL`).nullish()
  );
export const UpdateFooterSettingSchema = z.object({
  brandName: name("Brand name", 60),
  tagline: optionalText(200),
  newsletterTitle: optionalText(80),
  newsletterText: optionalText(200),
  instagramUrl: socialUrl("Instagram"),
  facebookUrl: socialUrl("Facebook"),
  youtubeUrl: socialUrl("YouTube"),
  copyright: optionalText(100),
  /** A list, or one comma-separated string as typed in the admin form. */
  paymentMethods: z.preprocess(
    (v) => (typeof v === "string" ? v.split(",").map((s) => s.trim()).filter(Boolean) : v),
    z.array(z.string().trim().min(1).max(30, "Each name must be at most 30 characters")).max(12, "At most 12 payment methods")
  ),
});

// ---------- blog ----------
const blogCategoryShape = z.object({ name: name("Category name", 80), status: bool.default(true) });
export const CreateBlogCategorySchema = blogCategoryShape;
export const UpdateBlogCategorySchema = atLeastOne(blogCategoryShape);

const blogShape = z.object({
  categoryId: uuid("Category"),
  title: name("Title", 160),
  image: requiredImage,
  description: z.string({ required_error: "Content is required" }).trim().min(20, "Content must be at least 20 characters").max(50000),
  seoTitle: optionalText(70),
  seoDescription: optionalText(300),
  status: bool.default(true),
});
export const CreateBlogSchema = blogShape;
export const UpdateBlogSchema = atLeastOne(blogShape);

export const UpdateContactMessageSchema = z.object({ isRead: bool });

export const BroadcastMailSchema = z.object({
  subject: z.string({ required_error: "Subject is required" }).trim().min(3, "Subject is too short").max(150),
  message: z.string({ required_error: "Message is required" }).trim().min(10, "Message must be at least 10 characters").max(5000),
});

// ---------- settings ----------
const isTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};
export const UpdateGeneralSettingSchema = z.object({
  siteName: name("Site name", 100),
  contactEmail: z.preprocess((v) => (v === "" ? null : v), z.string().trim().toLowerCase().email("Invalid email address").max(254).nullish()),
  contactPhone: z.preprocess((v) => (v === "" ? null : v), PhoneSchema.nullish()),
  contactAddress: optionalText(300),
  mapUrl: optionalText(2000),
  currencyName: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a 3-letter currency code, e.g. INR"),
  currencyIcon: z.string().trim().min(1, "Currency symbol is required").max(5),
  timeZone: z.string().trim().refine(isTimeZone, "Unknown time zone"),
  prepaidDiscountPercent: z.coerce.number().min(0, "Cannot be negative").max(100, "Cannot exceed 100").default(0),
  codFee: money("COD fee").default(0),
  giftWrapFee: money("Gift wrap fee").default(0),
  legalName: z.preprocess(blankToNull, optionalText(120)),
  gstin: z.preprocess(
    blankToNull,
    z.string().trim().toUpperCase().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/, "Enter a valid 15-character GSTIN").nullish()
  ),
  gstPercent: z.coerce.number().min(0, "Cannot be negative").max(100, "Cannot exceed 100").optional(),
  hsnCode: z.preprocess(blankToNull, z.string().trim().regex(/^\d{4,8}$/, "Enter 4 to 8 digits").nullish()),
});

export const UpdateEmailSettingSchema = z.object({
  email: z.string().trim().toLowerCase().email("Invalid email address").max(254),
  host: z.string().trim().min(1, "Host is required").max(200),
  username: z.string().trim().min(1, "Username is required").max(200),
  password: z.string().max(200).optional(), // blank / masked = keep the stored password
  port: z.coerce.number().int().min(1).max(65535).default(587),
  encryption: z.enum(["tls", "ssl", "none"]).default("tls"),
});

export const UpdatePusherSettingSchema = z.object({
  appId: z.string().trim().min(1).max(100),
  key: z.string().trim().min(1).max(100),
  secret: z.string().max(200).optional(), // blank / masked = keep the stored secret
  cluster: z.string().trim().min(1).max(20).default("mt1"),
});

/** Online payments run through Razorpay (keys come from the server environment) plus cash on delivery. */
export const UpdatePaymentGatewaySchema = z.discriminatedUnion("gateway", [
  z.object({
    gateway: z.literal("RAZORPAY"),
    settings: z.object({
      status: bool.optional(),
      countryName: optionalText(60),
      currencyName: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a 3-letter currency code").optional(),
      currencyRate: z.coerce.number().gt(0, "Rate must be greater than 0").max(100000).optional(),
    }),
  }),
  z.object({ gateway: z.literal("COD"), settings: z.object({ status: bool }) }),
]);
