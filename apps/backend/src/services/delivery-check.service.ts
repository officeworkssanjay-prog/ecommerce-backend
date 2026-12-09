import { prisma } from "@ecommerce/database";
import { checkPincode, type PincodeResult } from "./pincode.service";
import { getShippingSettings, shiprocketActive } from "./shipment.service";
import * as sr from "./shiprocket.client";

/**
 * Can the store deliver to a pincode, and is cash on delivery possible there?
 *
 * 1. The store's own pincode list wins when the pincode is on it (switched-off rows block the pincode).
 * 2. With "Check pincodes with Shiprocket" on, Shiprocket decides the rest; answers are kept for a few days.
 * 3. If Shiprocket cannot be asked, the store's old rules apply, so checkout never stops because of it.
 */
export interface DeliveryCheck extends PincodeResult {
  source: "store" | "courier" | "none";
}

const CACHE_MS = 7 * 24 * 60 * 60 * 1000;
const FAIL_MS = 60 * 1000;
const SAMPLE_WEIGHT_KG = 0.5;
const failedUntil = new Map<string, number>();
const running = new Map<string, Promise<CourierAnswer | null>>();

interface CourierAnswer {
  prepaid: boolean;
  cod: boolean;
  deliveryDays: number | null;
}

async function askShiprocket(pickupPincode: string, pincode: string): Promise<CourierAnswer | null> {
  const saved = await prisma.pincodeServiceability.findUnique({ where: { pincode } });
  if (saved && saved.checkedAt.getTime() > Date.now() - CACHE_MS) return { prepaid: saved.prepaid, cod: saved.cod, deliveryDays: saved.deliveryDays };
  if ((failedUntil.get(pincode) ?? 0) > Date.now()) return null;

  let task = running.get(pincode);
  if (!task) {
    task = (async () => {
      try {
        const [prepaid, cod] = await Promise.all([
          sr.serviceability({ pickupPincode, deliveryPincode: pincode, weightKg: SAMPLE_WEIGHT_KG, cod: false }),
          sr.serviceability({ pickupPincode, deliveryPincode: pincode, weightKg: SAMPLE_WEIGHT_KG, cod: true }),
        ]);
        const days = [...prepaid.couriers, ...cod.couriers].map((c) => c.estimatedDays).filter((d): d is number => d !== null && d > 0);
        const answer: CourierAnswer = {
          prepaid: prepaid.couriers.length > 0,
          // Asked with cod=1, Shiprocket lists only couriers that collect cash.
          cod: cod.couriers.length > 0,
          deliveryDays: days.length ? Math.ceil(Math.min(...days)) : null,
        };
        await prisma.pincodeServiceability.upsert({
          where: { pincode },
          create: { pincode, ...answer, checkedAt: new Date() },
          update: { ...answer, checkedAt: new Date() },
        });
        return answer;
      } catch (err) {
        console.warn("Shiprocket pincode check failed:", (err as Error).message);
        failedUntil.set(pincode, Date.now() + FAIL_MS);
        return null;
      } finally {
        running.delete(pincode);
      }
    })();
    running.set(pincode, task);
  }
  return task;
}

export async function deliveryCheck(pincode: string): Promise<DeliveryCheck> {
  const pin = pincode.trim();
  const own = await checkPincode(prisma, pin);
  const fallback: DeliveryCheck = { ...own, source: own.configured ? "store" : "none" };
  if (own.configured && own.serviceable) return fallback;

  const settings = await getShippingSettings();
  if (!shiprocketActive(settings) || !settings.checkServiceability || !settings.pickupPincode) return fallback;

  // A switched-off row on the store's list is a deliberate "no".
  const blocked = await prisma.serviceablePincode.findFirst({ where: { pincode: pin, status: false }, select: { id: true } });
  if (blocked) return { configured: true, serviceable: false, deliveryDays: null, codAvailable: false, city: null, state: null, source: "store" };

  const answer = await askShiprocket(settings.pickupPincode, pin);
  if (!answer) return fallback;
  const serviceable = answer.prepaid || answer.cod;
  return {
    configured: true,
    serviceable,
    deliveryDays: serviceable ? answer.deliveryDays : null,
    codAvailable: answer.cod,
    city: null,
    state: null,
    source: "courier",
  };
}
