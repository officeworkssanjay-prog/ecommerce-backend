import { Router } from "express";
import { ShippingController } from "../controllers/shipping.controller";
import { createLimiter } from "../middlewares/rate-limit";

/** Public endpoints called by machines: Shiprocket's tracking webhook and the scheduled sync. */
const router = Router();

router.post("/webhook", createLimiter(1, 600, "Too many webhook calls"), ShippingController.webhook);
router.get("/cron/sync", createLimiter(1, 10, "Too many sync calls"), ShippingController.cronSync);

export default router;
