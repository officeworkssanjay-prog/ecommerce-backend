import { RequestHandler, Router } from "express";
import { ZodTypeAny } from "zod";
import {
  AddFlashSaleProductSchema,
  AdminProductsQuerySchema,
  DashboardRangeQuerySchema,
  UpdateFlashSaleProductSchema,
  AdminOrdersQuerySchema,
  AdminUsersQuerySchema,
  BroadcastMailSchema,
  CreateBlogCategorySchema,
  CreateBlogSchema,
  CreateBrandSchema,
  CreateCategorySchema,
  CreateChildCategorySchema,
  CreateCouponSchema,
  CreateProductAdminSchema,
  CreateShippingRuleSchema,
  CreateMenuItemSchema,
  CreatePincodeSchema,
  UpdatePincodeSchema,
  CreateSliderSchema,
  CreateSubCategorySchema,
  CreateUserSchema,
  IdParamSchema,
  ReviewStatusSchema,
  UpdateAdvertisementSchema,
  UpdateBlogCategorySchema,
  UpdateBlogSchema,
  UpdateBrandSchema,
  UpdateContactMessageSchema,
  UpdateCategorySchema,
  UpdateChildCategorySchema,
  UpdateCouponSchema,
  UpdateEmailSettingSchema,
  UpdateFlashSaleSchema,
  UpdateFooterSettingSchema,
  UpdateGeneralSettingSchema,
  UpdateMenuItemSchema,
  UpdateOrderStatusSchema,
  UpdateStoreContentSchema,
  PrintOrdersQuerySchema,
  UpdateShipmentSchema,
  UpdatePaymentGatewaySchema,
  UpdateProductAdminSchema,
  UpdatePusherSettingSchema,
  UpdateShippingRuleSchema,
  UpdateSliderSchema,
  UpdateSubCategorySchema,
  UpdateUserStatusSchema,
} from "@ecommerce/shared-types";
import { ActivityQuerySchema, BulkOrderStatusSchema, BulkProductsApplySchema, BulkProductsPreviewSchema, NewOrdersQuerySchema } from "@ecommerce/shared-types";
import {
  BulkCreateShipmentsSchema,
  CodRemittanceImportSchema,
  CourierQuerySchema,
  CreateShipmentSchema,
  NdrActionSchema,
  ResolveShipmentSchema,
  ShipmentsQuerySchema,
  ShippingCostQuerySchema,
  UpdateShippingSettingSchema,
} from "@ecommerce/shared-types";
import { ReportCodQuerySchema, ReportCodUnreconciledQuerySchema, ReportCustomersQuerySchema, ReportGstQuerySchema, ReportOrdersExportQuerySchema } from "@ecommerce/shared-types";
import { AdminController as C } from "../controllers/admin.controller";
import { ReportsController as R } from "../controllers/reports.controller";
import { AdminToolsController as T } from "../controllers/admin-tools.controller";
import { ShippingController as S } from "../controllers/shipping.controller";
import { AuthController } from "../controllers/auth.controller";
import { authenticate } from "../middlewares/auth.middleware";
import { requireRole } from "../middlewares/role.middleware";
import { validate } from "../middlewares/validate";
import { asyncHandler } from "../utils/errors";

const router = Router();

// Protect all routes: Must be authenticated and have ADMIN role
router.use(authenticate, requireRole("ADMIN"));

const id = { params: IdParamSchema };

/** list / create / update / delete for one resource, each write validated. */
function resource(
  path: string,
  h: { list: RequestHandler; create: RequestHandler; update: RequestHandler; remove: RequestHandler },
  create: ZodTypeAny,
  update: ZodTypeAny
) {
  router.get(path, h.list);
  router.post(path, validate({ body: create }), h.create);
  router.put(`${path}/:id`, validate({ ...id, body: update }), h.update);
  router.delete(`${path}/:id`, validate(id), h.remove);
}

// 1. Dashboard & Analytics
router.get("/dashboard", C.getDashboard);
router.get("/dashboard/sales", validate({ query: DashboardRangeQuerySchema }), C.getDashboardSales);
router.get("/dashboard/top", validate({ query: DashboardRangeQuerySchema }), C.getDashboardTop);

// 1b. Reports
router.get("/reports/orders.csv", validate({ query: ReportOrdersExportQuerySchema }), R.exportOrders);
router.get("/reports/gst", validate({ query: ReportGstQuerySchema }), R.getGst);
router.get("/reports/gst.csv", validate({ query: ReportGstQuerySchema }), R.exportGst);
router.get("/reports/customers", validate({ query: ReportCustomersQuerySchema }), R.getCustomers);
router.get("/reports/customers.csv", validate({ query: ReportCustomersQuerySchema }), R.exportCustomers);
router.get("/reports/cod", validate({ query: ReportCodQuerySchema }), R.getCod);
router.get("/reports/cod/unreconciled", validate({ query: ReportCodUnreconciledQuerySchema }), R.getCodUnreconciled);
router.get("/reports/cod/unreconciled.csv", R.exportCodUnreconciled);

// 1c. Activity log
router.get("/activity", validate({ query: ActivityQuerySchema }), T.getActivity);
router.get("/activity/actors", T.getActivityActors);

// 2. User & Customer Management
router.get("/users", validate({ query: AdminUsersQuerySchema }), C.getUsers);
router.post("/users", validate({ body: CreateUserSchema }), C.createUser);
router.put("/users/:id/status", validate({ ...id, body: UpdateUserStatusSchema }), C.updateUserStatus);
router.post("/users/:id/reset-link", validate(id), asyncHandler(AuthController.createResetLink));

// 3. Hero Sliders
resource("/sliders", { list: C.getSliders, create: C.createSlider, update: C.updateSlider, remove: C.deleteSlider }, CreateSliderSchema, UpdateSliderSchema);

// 4. Category hierarchy
resource("/categories", { list: C.getCategories, create: C.createCategory, update: C.updateCategory, remove: C.deleteCategory }, CreateCategorySchema, UpdateCategorySchema);
resource("/sub-categories", { list: C.getSubCategories, create: C.createSubCategory, update: C.updateSubCategory, remove: C.deleteSubCategory }, CreateSubCategorySchema, UpdateSubCategorySchema);
resource("/child-categories", { list: C.getChildCategories, create: C.createChildCategory, update: C.updateChildCategory, remove: C.deleteChildCategory }, CreateChildCategorySchema, UpdateChildCategorySchema);

// 5. Brands
resource("/brands", { list: C.getBrands, create: C.createBrand, update: C.updateBrand, remove: C.deleteBrand }, CreateBrandSchema, UpdateBrandSchema);

// 6. Products
router.get("/products/bulk.csv", T.exportProductsCsv);
router.post("/products/bulk/preview", validate({ body: BulkProductsPreviewSchema }), T.previewBulkProducts);
router.post("/products/bulk/apply", validate({ body: BulkProductsApplySchema }), T.applyBulkProducts);
// Registered first, so the list accepts search and paging.
router.get("/products", validate({ query: AdminProductsQuerySchema }), C.getProducts);
resource("/products", { list: C.getProducts, create: C.createProduct, update: C.updateProduct, remove: C.deleteProduct }, CreateProductAdminSchema, UpdateProductAdminSchema);

// 7. Product reviews moderation
router.get("/reviews", C.getReviews);
router.put("/reviews/:id/status", validate({ ...id, body: ReviewStatusSchema }), C.updateReviewStatus);

// 8. Orders & logistics pipeline
router.get("/orders/new-count", validate({ query: NewOrdersQuerySchema }), T.newOrdersCount);
router.post("/orders/bulk-status", validate({ body: BulkOrderStatusSchema }), T.bulkOrderStatus);
router.get("/orders", validate({ query: AdminOrdersQuerySchema }), C.getOrders);
router.get("/orders/print", validate({ query: PrintOrdersQuerySchema }), C.getOrdersForPrint);
router.put("/orders/:id/shipment", validate({ ...id, body: UpdateShipmentSchema }), C.updateShipment);
router.put("/orders/:id/status", validate({ ...id, body: UpdateOrderStatusSchema }), C.updateOrderStatus);

// 8b. Courier booking (Shiprocket)
router.get("/shipping/settings", S.getSettings);
router.put("/shipping/settings", validate({ body: UpdateShippingSettingSchema }), S.updateSettings);
router.get("/orders/:id/shipments", validate(id), S.orderShipments);
router.get("/orders/:id/couriers", validate({ ...id, query: CourierQuerySchema }), S.couriers);
router.post("/orders/:id/shipments", validate({ ...id, body: CreateShipmentSchema }), S.createShipment);
router.get("/shipments", validate({ query: ShipmentsQuerySchema }), S.list);
router.post("/shipments/bulk", validate({ body: BulkCreateShipmentsSchema }), S.bulkCreate);
router.post("/shipments/sync-due", S.syncDue);
router.get("/shipments/cod-pending", S.codPending);
router.post("/shipments/cod-remittance", validate({ body: CodRemittanceImportSchema }), S.importCod);
router.post("/shipments/:id/cancel", validate(id), S.cancel);
router.post("/shipments/:id/sync", validate(id), S.sync);
router.post("/shipments/:id/manifest", validate(id), S.manifest);
router.post("/shipments/:id/ndr", validate({ ...id, body: NdrActionSchema }), S.ndr);
router.post("/shipments/:id/resolve", validate({ ...id, body: ResolveShipmentSchema }), S.resolve);
router.get("/reports/shipping-cost", validate({ query: ShippingCostQuerySchema }), S.cost);

// 9. Promotions, flash sale, coupons, shipping
router.get("/flash-sale", C.getFlashSale);
router.put("/flash-sale", validate({ body: UpdateFlashSaleSchema }), C.updateFlashSale);
router.post("/flash-sale/products", validate({ body: AddFlashSaleProductSchema }), C.addFlashSaleProduct);
router.put("/flash-sale/products/:id", validate({ ...id, body: UpdateFlashSaleProductSchema }), C.updateFlashSaleProduct);
router.delete("/flash-sale/products/:id", validate(id), C.removeFlashSaleProduct);

resource("/coupons", { list: C.getCoupons, create: C.createCoupon, update: C.updateCoupon, remove: C.deleteCoupon }, CreateCouponSchema, UpdateCouponSchema);
resource("/shipping-rules", { list: C.getShippingRules, create: C.createShippingRule, update: C.updateShippingRule, remove: C.deleteShippingRule }, CreateShippingRuleSchema, UpdateShippingRuleSchema);

resource("/pincodes", { list: C.getPincodes, create: C.createPincode, update: C.updatePincode, remove: C.deletePincode }, CreatePincodeSchema, UpdatePincodeSchema);
router.get("/stock-alerts", C.getStockAlerts);

router.get("/advertisements", C.getAdvertisements);
router.put("/advertisements", validate({ body: UpdateAdvertisementSchema }), C.updateAdvertisement);

// 9b. Storefront menus and footer
resource("/menu-items", { list: C.getMenuItems, create: C.createMenuItem, update: C.updateMenuItem, remove: C.deleteMenuItem }, CreateMenuItemSchema, UpdateMenuItemSchema);
router.get("/content", C.getStoreContent);
router.put("/content", validate({ body: UpdateStoreContentSchema }), C.updateStoreContent);
router.get("/footer", C.getFooterSetting);
router.put("/footer", validate({ body: UpdateFooterSettingSchema }), C.updateFooterSetting);

// 10. Blog & CMS
resource("/blog-categories", { list: C.getBlogCategories, create: C.createBlogCategory, update: C.updateBlogCategory, remove: C.deleteBlogCategory }, CreateBlogCategorySchema, UpdateBlogCategorySchema);
resource("/blogs", { list: C.getBlogs, create: C.createBlog, update: C.updateBlog, remove: C.deleteBlog }, CreateBlogSchema, UpdateBlogSchema);

router.get("/blog-comments", C.getBlogComments);
router.put("/blog-comments/:id/status", validate({ ...id, body: ReviewStatusSchema }), C.updateBlogCommentStatus);
router.delete("/blog-comments/:id", validate(id), C.deleteBlogComment);

// 10b. Contact-form inbox
router.get("/messages", C.getContactMessages);
router.put("/messages/:id", validate({ ...id, body: UpdateContactMessageSchema }), C.updateContactMessage);
router.delete("/messages/:id", validate(id), C.deleteContactMessage);

// 11. Newsletter subscribers
router.get("/subscribers", C.getSubscribers);
router.post("/subscribers/send-mail", validate({ body: BroadcastMailSchema }), C.sendSubscribersMail);

// 12. Global platform settings
router.get("/settings", C.getSettings);
router.put("/settings/general", validate({ body: UpdateGeneralSettingSchema }), C.updateGeneralSetting);
router.put("/settings/email", validate({ body: UpdateEmailSettingSchema }), C.updateEmailSetting);
router.put("/settings/pusher", validate({ body: UpdatePusherSettingSchema }), C.updatePusherSetting);
router.put("/settings/payment-gateways", validate({ body: UpdatePaymentGatewaySchema }), C.updatePaymentGatewaySettings);

export default router;
