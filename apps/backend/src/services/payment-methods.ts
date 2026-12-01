import { env } from "../config/env";
import { AppError } from "../utils/errors";
import type { Db } from "./pricing.service";

export interface PaymentAvailability {
  cod: boolean;
  online: boolean;
}

/** Which payment methods new orders may use. A missing settings row means the admin never switched it off. */
export async function getPaymentAvailability(db: Db): Promise<PaymentAvailability> {
  const [cod, razorpay, general] = await Promise.all([db.codSetting.findFirst(), db.razorpaySetting.findFirst(), db.generalSetting.findFirst({ select: { currencyName: true } })]);
  const chargeable = gatewayTerms(razorpay, general?.currencyName || "USD") !== null;
  return { cod: cod?.status ?? true, online: env.razorpayEnabled && (razorpay?.status ?? true) && chargeable };
}

/** How a store-currency amount converts to what Razorpay charges; null when it cannot be converted. */
export function gatewayTerms(setting: { currencyName: string; currencyRate: number } | null, storeCurrency: string) {
  const currency = setting?.currencyName || "INR";
  if (currency === storeCurrency) return { currency, rate: 1 };
  return setting && Number(setting.currencyRate) > 0 ? { currency, rate: Number(setting.currencyRate) } : null;
}

/** Throws a clear error when a new order can't use this method. Orders already created are not affected. */
export function assertPaymentMethod(method: "COD" | "RAZORPAY", available: PaymentAvailability) {
  if (method === "COD" ? available.cod : available.online) return;
  if (!available.cod && !available.online) {
    throw new AppError(503, "No payment method is available right now. Please try again later.");
  }
  if (method === "COD") throw AppError.badRequest("Cash on delivery is not available right now. Please pay online.");
  throw new AppError(503, "Online payment is not available right now. Please choose cash on delivery.");
}
