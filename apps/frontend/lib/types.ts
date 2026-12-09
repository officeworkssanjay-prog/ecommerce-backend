import type { CourierOption, ShipmentEventRow, ShipmentProblem, ShipmentStatus, ShippingProvider, StoreContent } from "@ecommerce/shared-types";
/** Shapes returned by the API (money is always a plain number). Extend as pages need more fields. */

export type Role = "USER" | "ADMIN";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  avatar?: string | null;
  role: Role;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

// ---------- Catalogue ----------
export interface ChildCategory { id: string; subCategoryId: string; name: string; slug: string; status: boolean }
export interface SubCategory { id: string; categoryId: string; name: string; slug: string; status: boolean; childCategories?: ChildCategory[] }
export interface Category {
  id: string;
  name: string;
  slug: string;
  icon?: string | null;
  eyebrow?: string | null;
  heading?: string | null;
  tagline?: string | null;
  banner?: string | null;
  status: boolean;
  subCategories?: SubCategory[];
  _count?: { subCategories?: number; products?: number };
}
export interface Brand { id: string; name: string; slug: string; logo?: string | null; isFeatured: boolean; status: boolean }

export interface VariantItem { id: string; name: string; price: number; isDefault: boolean; status: boolean; /** Pieces of this value; null = only the product's stock counts. */ stock?: number | null }
export interface Variant { id: string; name: string; status: boolean; items: VariantItem[] }

export type ProductType = "NEW_ARRIVAL" | "FEATURED_PRODUCT" | "TOP_PRODUCT" | "BEST_PRODUCT";

export interface Product {
  id: string;
  name: string;
  slug: string;
  sku?: string | null;
  thumbImage: string;
  qty: number;
  price: number;
  offerPrice?: number | null;
  offerStartDate?: string | null;
  offerEndDate?: string | null;
  shortDescription?: string | null;
  longDescription?: string | null;
  videoLink?: string | null;
  productType?: ProductType | null;
  status: boolean;
  seoTitle?: string | null;
  seoDescription?: string | null;
  categoryId: string;
  subCategoryId?: string | null;
  childCategoryId?: string | null;
  brandId?: string | null;
  category?: { name: string; slug?: string };
  brand?: { name: string; slug?: string } | null;
  variants?: Variant[];
  imageGallery?: { id: string; image: string }[];
  reviews?: Review[];
  /** Parcel size of one piece; empty = the store's default box. */
  weightGrams?: number | null;
  lengthCm?: number | string | null;
  breadthCm?: number | string | null;
  heightCm?: number | string | null;
  createdAt: string;
}

export interface Review {
  id: string;
  productId: string;
  rating: number;
  review: string;
  status: boolean;
  createdAt: string;
  user?: { name: string; avatar?: string | null };
  product?: { id?: string; name: string; slug: string; thumbImage?: string };
}

export interface Slider { id: string; banner: string; type?: string | null; title?: string | null; subtitle?: string | null; startingPrice?: number | null; btnUrl?: string | null; btnText?: string | null; secondBtnText?: string | null; secondBtnUrl?: string | null; serial: number; status: boolean }

export interface FlashSale {
  id: string;
  endDate: string;
  showAtHome: boolean;
  products: { id: string; salePrice?: number | null; showAtHome: boolean; status: boolean; product: Product }[];
}

// ---------- Cart & orders ----------
export interface Address {
  id: string;
  name: string;
  email: string;
  phone: string;
  country: string;
  state: string;
  city: string;
  zipCode: string;
  address: string;
  addressType: "home" | "office" | string;
  isDefault: boolean;
}

export interface ShippingRule { id: string; name: string; type: string; minCost: number; cost: number; status: boolean }

export interface PricedItem {
  productId: string;
  name: string;
  slug: string;
  image: string;
  qty: number;
  unitPrice: number;
  variantTotal: number;
  lineTotal: number;
  variants: Record<string, { id: string; name: string; price: number }>;
}

export interface PricingResult {
  items: PricedItem[];
  subTotal: number;
  discount: number;
  shippingCost: number;
  finalPayable: number;
  coupon: { code: string; discountType: "PERCENT" | "AMOUNT"; discount: number } | null;
  couponError: string | null;
  shippingRule: { id: string; name: string; type: string; cost: number } | null;
  onlinePaymentAvailable: boolean;
  codAvailable: boolean;
  prepaidDiscount: number;
  codFee: number;
  giftWrap: boolean;
  giftWrapFee: number;
}

export interface PincodeCheck {
  configured: boolean;
  serviceable: boolean;
  deliveryDays: number | null;
  codAvailable: boolean;
  city: string | null;
  state: string | null;
}

export interface Pincode { id: string; pincode: string; city?: string | null; state?: string | null; deliveryDays: number; codAvailable: boolean; status: boolean }

export interface StockAlert { id: string; email: string; createdAt: string; notifiedAt: string | null; product: { name: string; slug: string; qty: number } }

export interface CheckoutResult {
  orderId: string;
  invoiceId: number;
  paymentMethod: "COD" | "RAZORPAY";
  gateway: { keyId: string; orderId: string; amount: number; currency: string } | null;
}

export type OrderStatus =
  | "PENDING"
  | "PROCESSED_AND_READY_TO_SHIP"
  | "DROPPED_OFF"
  | "SHIPPED"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELED";

export interface OrderLine { id: string; productId: string; productName: string; unitPrice: number; qty: number; variantTotal: number; variants?: Record<string, { id: string; name: string; price: number }> | null }

export interface Order {
  id: string;
  invoiceId: number;
  subTotal: number;
  amount: number;
  currencyName: string;
  currencyIcon: string;
  productQty: number;
  paymentMethod: string;
  paymentStatus: "UNPAID" | "PAID";
  orderStatus: OrderStatus;
  orderAddress: Omit<Address, "id" | "isDefault">;
  shippingMethod: { name: string; cost: number; type?: string };
  prepaidDiscount?: number;
  codFee?: number;
  giftWrap?: boolean;
  giftWrapFee?: number;
  coupon?: { code: string; discount: number; calculatedDiscount: number; discountType: "PERCENT" | "AMOUNT" } | null;
  orderProducts: OrderLine[];
  transaction?: { transactionId: string } | null;
  gstPercent?: number | null;
  courierName?: string | null;
  trackingNumber?: string | null;
  /** Admin list: the parcel booked through Shiprocket, if any. */
  shipments?: { id: string; status: ShipmentStatus; awb: string | null; labelUrl: string | null; lastError: string | null }[];
  /** Buyer views: where the parcel is. */
  shipment?: PublicShipment | null;
  user?: { name: string; email: string };
  createdAt: string;
  updatedAt: string;
}

// ---------- Labels & bills ----------
export interface Seller { siteName: string; legalName?: string | null; contactEmail?: string | null; contactPhone?: string | null; contactAddress?: string | null; gstin?: string | null; gstPercent: number; hsnCode?: string | null }
export interface PrintOrder extends Order { orderProducts: (OrderLine & { product?: { sku?: string | null } | null })[] }
export interface PrintData { seller: Seller | null; orders: PrintOrder[] }

// ---------- Store content ----------
export interface StoreInfo {
  siteName: string;
  content: StoreContent;
  contact: { email: string | null; phone: string | null; mapUrl: string | null; instagramUrl: string | null };
  shipping: { rules: { name: string; type: string; minCost: number; cost: number }[]; freeFrom: number | null };
}

// ---------- Content ----------
export interface BlogCategory { id: string; name: string; slug: string; status: boolean; _count?: { blogs: number } }
export interface Blog {
  id: string;
  title: string;
  slug: string;
  categoryId?: string;
  image: string;
  description: string;
  seoTitle?: string | null;
  seoDescription?: string | null;
  status: boolean;
  createdAt: string;
  category?: { id?: string; name: string; slug?: string };
  comments?: { id: string; comment: string; createdAt: string; user: { name: string; avatar?: string | null } }[];
  _count?: { comments: number };
}

export interface ChatPartner { id: string; name: string; avatar?: string | null; role: Role }
export interface ChatMessage { id: string; senderId: string; receiverId: string; message: string; seen: boolean; createdAt: string; sender?: { id: string; name: string; avatar?: string | null } }
export interface Conversation { partner: ChatPartner; lastMessage: { id: string; message: string; senderId: string; seen: boolean; createdAt: string }; unseenCount: number }

// ---------- Admin: marketing, content & settings ----------
export interface Coupon {
  id: string;
  name: string;
  code: string;
  quantity: number;
  maxUse: number;
  totalUsed: number;
  startDate: string;
  endDate: string;
  discountType: "PERCENT" | "AMOUNT";
  discount: number;
  status: boolean;
}
export interface Advertisement { id: string; key: string; value: { banner?: string | null; url?: string | null; status?: boolean } }
export type MenuLocation = "HEADER" | "FOOTER";
/** A menu link as the storefront sees it (active items only). */
export interface NavLink {
  id: string;
  label: string;
  url: string | null;
  highlight: boolean;
  children?: NavLink[];
}
export interface FooterSetting {
  brandName: string;
  tagline?: string | null;
  newsletterTitle?: string | null;
  newsletterText?: string | null;
  instagramUrl?: string | null;
  facebookUrl?: string | null;
  youtubeUrl?: string | null;
  copyright?: string | null;
  paymentMethods: string[];
}
export interface Navigation {
  header: NavLink[];
  footer: { columns: NavLink[]; settings: FooterSetting | null };
}
/** A menu link as the admin edits it. */
export interface MenuItem {
  id: string;
  location: MenuLocation;
  parentId: string | null;
  label: string;
  url: string | null;
  highlight: boolean;
  serial: number;
  status: boolean;
}
export interface AdminBlogComment {
  id: string;
  comment: string;
  status: boolean;
  createdAt: string;
  blog?: { title: string; slug: string };
  user?: { name: string; email: string };
}
export interface Subscriber { id: string; email: string; isVerified: boolean; createdAt: string }
export interface AdminSettings {
  general: { siteName: string; contactEmail?: string | null; contactPhone?: string | null; contactAddress?: string | null; mapUrl?: string | null; currencyName: string; currencyIcon: string; timeZone: string; prepaidDiscountPercent?: number; codFee?: number; giftWrapFee?: number; legalName?: string | null; gstin?: string | null; gstPercent?: number; hsnCode?: string | null } | null;
  email: { email: string; host: string; username: string; password: string; hasPassword: boolean; port: number; encryption: string } | null;
  pusher: { appId: string; key: string; secret: string; hasSecret: boolean; cluster: string } | null;
  paymentGateways: {
    razorpay: { status: boolean; countryName?: string | null; currencyName: string; currencyRate: number } | null;
    razorpayKeysConfigured: boolean;
    cod: { status: boolean } | null;
  };
}

// ---------- Admin tools (mirror of packages/shared-types/src/admin-tools.ts) ----------
export interface BulkOrderFailure { id: string; invoiceId: number | null; reason: string }
export interface BulkOrderStatusResult { updated: number; unchanged: number; failed: BulkOrderFailure[] }

export type BulkProductField = "name" | "price" | "offerPrice" | "qty" | "status";
export type BulkValue = string | number | boolean | null;
export interface BulkProductChange {
  /** Spreadsheet row number (header = row 1). */
  row: number;
  productId: string;
  sku: string;
  /** Current name in the store. */
  name: string;
  changes: { field: BulkProductField; from: BulkValue; to: BulkValue }[];
}
export interface BulkRowError { row: number; sku: string | null; field: BulkProductField | "sku" | null; message: string }
export interface BulkProductsPreview {
  /** Pass back to /apply unchanged. */
  token: string;
  totalRows: number;
  changed: BulkProductChange[];
  unchangedCount: number;
  errors: BulkRowError[];
  errorCount: number;
}
export interface BulkProductsApplyResult { updated: number }

export interface NewOrderSummary { id: string; invoiceId: number; amount: number; customer: string; createdAt: string }
export interface NewOrdersResponse { count: number; latest: NewOrderSummary[]; serverTime: string }

export type AuditEntityType =
  | "order" | "product" | "category" | "subcategory" | "childcategory" | "brand" | "coupon" | "slider"
  | "shipping_rule" | "pincode" | "menu_item" | "blog_category" | "blog" | "blog_comment" | "review"
  | "message" | "advertisement" | "flash_sale" | "user" | "settings" | "content" | "footer";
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
  /** Search term for linking: order -> invoice no., product -> SKU (else name), user -> email; null if gone. */
  ref: string | null;
}
export interface ActivityActor { id: string; name: string }

// ---------- Courier shipments (Shiprocket) ----------
export type { CourierOption, ShipmentEventRow, ShipmentProblem, ShipmentStatus, ShippingProvider };

export interface PublicShipment {
  status: ShipmentStatus;
  statusLabel: string;
  courierName: string | null;
  awb: string;
  trackUrl: string | null;
  etd: string | null;
  deliveredAt: string | null;
  events: ShipmentEventRow[];
}

export interface AdminShipment {
  id: string;
  orderId: string;
  active: boolean;
  attempt: number;
  awb: string | null;
  courierId: number | null;
  courierName: string | null;
  status: ShipmentStatus;
  statusLabel: string;
  providerStatus: string | null;
  weightGrams: number;
  lengthCm: number;
  breadthCm: number;
  heightCm: number;
  shippingCharge: number | null;
  labelUrl: string | null;
  manifestUrl: string | null;
  trackUrl: string | null;
  pickupScheduledAt: string | null;
  etd: string | null;
  deliveredAt: string | null;
  returnedAt: string | null;
  ndrReason: string | null;
  ndrAttempts: number;
  ndrAction: string | null;
  ndrActionAt: string | null;
  codRemittedAt: string | null;
  codRemittedAmount: number | null;
  resolvedAt: string | null;
  lastError: string | null;
  lastEventAt: string | null;
  lastSyncedAt: string | null;
  createdAt: string;
  problem: ShipmentProblem | null;
  events?: ShipmentEventRow[];
}

export interface ShipmentListRow extends AdminShipment {
  order: { id: string; invoiceId: number; paymentMethod: string; paymentStatus: "PAID" | "UNPAID"; orderStatus: OrderStatus; amount: number; customer: string; phone: string; pincode: string };
}

export interface ShippingSettings {
  provider: ShippingProvider;
  pickupLocation: string | null;
  pickupPincode: string | null;
  defaultWeightGrams: number;
  packagingWeightGrams: number;
  defaultLengthCm: number | string;
  defaultBreadthCm: number | string;
  defaultHeightCm: number | string;
  autoShipOnReady: boolean;
  checkServiceability: boolean;
  shiprocketConfigured: boolean;
  webhookConfigured: boolean;
  cronConfigured: boolean;
}

export interface CodPending {
  count: number;
  amount: number;
  rows: { id: string; awb: string | null; courierName: string | null; deliveredAt: string | null; order: { id: string; invoiceId: number; amount: number } }[];
}

export interface ShippingCostReport {
  from: string;
  to: string;
  shipments: number;
  cost: number;
  priced: number;
  charged: number;
  returned: number;
  byCourier: { courier: string; shipments: number; cost: number; priced: number; charged: number; returned: number }[];
}
