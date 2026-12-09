import { describe, expect, it } from "vitest";
import { Prisma } from "@ecommerce/database";
import { canMoveShipment, mapProviderStatus, orderStepsFor } from "../services/shipping-status";
import { parseShiprocketTime, scanFrom } from "../services/shiprocket.client";
import { parcelFor, problemOf, shiprocketOrder } from "../services/shipment.service";

describe("courier status words", () => {
  it.each([
    ["PICKED UP", "IN_TRANSIT"],
    ["In Transit", "IN_TRANSIT"],
    ["Reached at Destination Hub", "IN_TRANSIT"],
    ["SHIPPED", "IN_TRANSIT"],
    ["OUT FOR DELIVERY", "OUT_FOR_DELIVERY"],
    ["Delivered", "DELIVERED"],
    ["UNDELIVERED", "UNDELIVERED"],
    ["NDR", "UNDELIVERED"],
    ["RTO INITIATED", "RTO_INITIATED"],
    ["RTO IN TRANSIT", "RTO_INITIATED"],
    ["RTO_OFD", "RTO_INITIATED"],
    ["RTO DELIVERED", "RTO_DELIVERED"],
    ["CANCELED", "CANCELED"],
    ["Cancelled", "CANCELED"],
    ["LOST", "LOST"],
    ["DAMAGED", "LOST"],
    ["PICKUP SCHEDULED", "PICKUP_SCHEDULED"],
    ["OUT FOR PICKUP", "PICKUP_SCHEDULED"],
    ["PICKUP EXCEPTION", "PICKUP_SCHEDULED"],
    ["AWB ASSIGNED", "AWB_ASSIGNED"],
    ["NEW", "NEW"],
  ] as const)("%s -> %s", (label, expected) => {
    expect(mapProviderStatus(label)).toBe(expected);
  });

  it("does not mistake 'undelivered' or 'cancellation requested' for a final status", () => {
    expect(mapProviderStatus("UNDELIVERED")).not.toBe("DELIVERED");
    expect(mapProviderStatus("CANCELLATION REQUESTED")).toBeNull();
    expect(mapProviderStatus("Some new courier wording")).toBeNull();
  });

  it("uses the numeric code only when there is no label", () => {
    expect(mapProviderStatus(null, 7)).toBe("DELIVERED");
    expect(mapProviderStatus("", 17)).toBe("OUT_FOR_DELIVERY");
    expect(mapProviderStatus("PICKED UP", 7)).toBe("IN_TRANSIT");
    expect(mapProviderStatus(null, 999)).toBeNull();
  });
});

describe("parcel moves", () => {
  it("only moves forward", () => {
    expect(canMoveShipment("AWB_ASSIGNED", "IN_TRANSIT")).toBe(true);
    expect(canMoveShipment("OUT_FOR_DELIVERY", "IN_TRANSIT")).toBe(false);
    expect(canMoveShipment("IN_TRANSIT", "IN_TRANSIT")).toBe(false);
    expect(canMoveShipment("IN_TRANSIT", "PICKUP_SCHEDULED")).toBe(false);
  });

  it("allows delivery attempts to loop", () => {
    expect(canMoveShipment("OUT_FOR_DELIVERY", "UNDELIVERED")).toBe(true);
    expect(canMoveShipment("UNDELIVERED", "OUT_FOR_DELIVERY")).toBe(true);
    expect(canMoveShipment("UNDELIVERED", "IN_TRANSIT")).toBe(true);
    expect(canMoveShipment("UNDELIVERED", "DELIVERED")).toBe(true);
  });

  it("never leaves a final status, and a return only ends at the store or lost", () => {
    for (const end of ["DELIVERED", "RTO_DELIVERED", "CANCELED", "LOST"] as const) {
      expect(canMoveShipment(end, "IN_TRANSIT")).toBe(false);
      expect(canMoveShipment(end, "RTO_INITIATED")).toBe(false);
    }
    expect(canMoveShipment("RTO_INITIATED", "DELIVERED")).toBe(false);
    expect(canMoveShipment("RTO_INITIATED", "OUT_FOR_DELIVERY")).toBe(false);
    expect(canMoveShipment("RTO_INITIATED", "RTO_DELIVERED")).toBe(true);
    expect(canMoveShipment("IN_TRANSIT", "RTO_INITIATED")).toBe(true);
  });

  it("can be cancelled only before pickup", () => {
    expect(canMoveShipment("PICKUP_SCHEDULED", "CANCELED")).toBe(true);
    expect(canMoveShipment("IN_TRANSIT", "CANCELED")).toBe(false);
  });
});

describe("order follows the parcel", () => {
  it("takes legal steps only", () => {
    expect(orderStepsFor("PROCESSED_AND_READY_TO_SHIP", "IN_TRANSIT")).toEqual(["SHIPPED"]);
    expect(orderStepsFor("SHIPPED", "IN_TRANSIT")).toEqual([]);
    expect(orderStepsFor("PROCESSED_AND_READY_TO_SHIP", "DELIVERED")).toEqual(["SHIPPED", "DELIVERED"]);
    expect(orderStepsFor("DROPPED_OFF", "OUT_FOR_DELIVERY")).toEqual(["SHIPPED", "OUT_FOR_DELIVERY"]);
    expect(orderStepsFor("OUT_FOR_DELIVERY", "DELIVERED")).toEqual(["DELIVERED"]);
    expect(orderStepsFor("DELIVERED", "DELIVERED")).toEqual([]);
    expect(orderStepsFor("SHIPPED", "RTO_DELIVERED")).toEqual(["CANCELED"]);
    expect(orderStepsFor("CANCELED", "RTO_DELIVERED")).toEqual([]);
    expect(orderStepsFor("SHIPPED", "UNDELIVERED")).toEqual([]);
  });
});

describe("Shiprocket times (Indian time, no zone)", () => {
  it("reads the formats Shiprocket uses", () => {
    expect(parseShiprocketTime("2026-12-10 14:05:00")?.toISOString()).toBe("2026-12-10T08:35:00.000Z");
    expect(parseShiprocketTime("10 12 2026 14:05:00")?.toISOString()).toBe("2026-12-10T08:35:00.000Z");
    expect(parseShiprocketTime("2026-12-10")?.toISOString()).toBe("2026-12-09T18:30:00.000Z");
    expect(parseShiprocketTime("Dec 12, 2026")?.toISOString()).toBe("2026-12-11T18:30:00.000Z");
    expect(parseShiprocketTime("")).toBeNull();
    expect(parseShiprocketTime("not a date")).toBeNull();
    expect(parseShiprocketTime("2026-13-40 10:00:00")).toBeNull();
    expect(parseShiprocketTime(42)).toBeNull();
  });

  it("prefers Shiprocket's own status label in a scan", () => {
    expect(scanFrom({ date: "2026-12-10 10:00:00", status: "X-PPOM", activity: "Picked up from seller", location: "Jaipur", "sr-status": "42", "sr-status-label": "PICKED UP" })).toMatchObject({
      label: "PICKED UP",
      statusId: 42,
      location: "Jaipur",
    });
    expect(scanFrom({ date: "2026-12-10 10:00:00", status: "In Transit", "sr-status-label": "NA" })?.label).toBe("In Transit");
    expect(scanFrom({ status: "In Transit" })).toBeNull();
  });
});

const settings = {
  defaultWeightGrams: 250,
  packagingWeightGrams: 100,
  defaultLengthCm: new Prisma.Decimal(15),
  defaultBreadthCm: new Prisma.Decimal(12),
  defaultHeightCm: new Prisma.Decimal(6),
};
const product = (p: Partial<{ weightGrams: number; lengthCm: number; breadthCm: number; heightCm: number; sku: string }> = {}) => ({
  sku: p.sku ?? "SKU-1",
  weightGrams: p.weightGrams ?? null,
  lengthCm: p.lengthCm !== undefined ? new Prisma.Decimal(p.lengthCm) : null,
  breadthCm: p.breadthCm !== undefined ? new Prisma.Decimal(p.breadthCm) : null,
  heightCm: p.heightCm !== undefined ? new Prisma.Decimal(p.heightCm) : null,
});

describe("parcel size", () => {
  it("adds piece weights (or the default) and the box once", () => {
    const order = { orderProducts: [{ qty: 2, product: product({ weightGrams: 40 }) }, { qty: 1, product: product() }] } as any;
    expect(parcelFor(order, settings)).toEqual({ weightGrams: 2 * 40 + 250 + 100, lengthCm: 15, breadthCm: 12, heightCm: 6 });
  });

  it("ships a single piece in its own box, and lets the admin override", () => {
    const one = { orderProducts: [{ qty: 1, product: product({ weightGrams: 30, lengthCm: 8, breadthCm: 8, heightCm: 4 }) }] } as any;
    expect(parcelFor(one, settings)).toEqual({ weightGrams: 130, lengthCm: 8, breadthCm: 8, heightCm: 4 });
    expect(parcelFor(one, settings, { weightGrams: 500, heightCm: 10 })).toEqual({ weightGrams: 500, lengthCm: 8, breadthCm: 8, heightCm: 10 });
  });
});

describe("order sent to Shiprocket", () => {
  const base = {
    invoiceId: 123456,
    createdAt: new Date("2026-12-09T06:30:00Z"),
    paymentMethod: "COD",
    subTotal: new Prisma.Decimal(2000),
    giftWrapFee: new Prisma.Decimal(30),
    codFee: new Prisma.Decimal(50),
    prepaidDiscount: new Prisma.Decimal(0),
    amount: new Prisma.Decimal(1900),
    coupon: { code: "X", calculatedDiscount: 200 },
    shippingMethod: { name: "Standard", cost: 20 },
    orderAddress: { name: "Asha Rani Sharma", email: "a@example.com", phone: "+91 98765-43210", state: "Rajasthan", city: "Jaipur", zipCode: "302001", address: "12 Lane", country: "India" },
    orderProducts: [
      { productId: "p1", productName: "Jhumka", unitPrice: new Prisma.Decimal(900), variantTotal: new Prisma.Decimal(100), qty: 1, variants: { Colour: { name: "Gold" } }, product: product({ sku: "J-1" }) },
      { productId: "p1", productName: "Jhumka", unitPrice: new Prisma.Decimal(900), variantTotal: new Prisma.Decimal(100), qty: 1, variants: { Colour: { name: "Rose" } }, product: product({ sku: "J-1" }) },
    ],
  } as any;
  const parcel = { attempt: 1, weightGrams: 350, lengthCm: new Prisma.Decimal(15), breadthCm: new Prisma.Decimal(12), heightCm: new Prisma.Decimal(6) } as any;

  it("adds up to exactly what the buyer pays, so COD collects the right amount", () => {
    const o = shiprocketOrder(base, parcel, "Primary", "7117");
    const total = o.sub_total + o.shipping_charges + o.giftwrap_charges + o.transaction_charges - o.total_discount;
    expect(total).toBe(1900);
    expect(o.payment_method).toBe("COD");
    expect(o.weight).toBe(0.35);
    expect(o.order_id).toBe("123456");
    expect(o.order_date).toBe("2026-12-09 12:00");
  });

  it("splits the name, keeps 10 phone digits and makes repeated SKUs unique", () => {
    const o = shiprocketOrder(base, { ...parcel, attempt: 2 }, "Primary", null);
    expect(o.billing_customer_name).toBe("Asha");
    expect(o.billing_last_name).toBe("Rani Sharma");
    expect(o.billing_phone).toBe("9876543210");
    expect(o.order_items.map((i) => i.sku)).toEqual(["J-1", "J-1-2"]);
    expect(o.order_items[0].name).toBe("Jhumka (Gold)");
    expect(o.order_items[0].selling_price).toBe(1000);
    expect(o.order_id).toBe("123456-2");
    expect(o.order_items[0]).not.toHaveProperty("hsn");
  });
});

describe("problem detection", () => {
  const now = Date.parse("2026-12-20T00:00:00Z");
  const row = (p: Partial<Parameters<typeof problemOf>[0]>) =>
    ({ status: "IN_TRANSIT", lastError: null, resolvedAt: null, createdAt: new Date(now - 1000), lastEventAt: new Date(now - 1000), updatedAt: new Date(now - 1000), active: true, ...p }) as Parameters<typeof problemOf>[0];

  it("names each kind of problem", () => {
    expect(problemOf(row({}), now)).toBeNull();
    expect(problemOf(row({ status: "UNDELIVERED" }), now)).toBe("UNDELIVERED");
    expect(problemOf(row({ status: "RTO_INITIATED" }), now)).toBe("RETURNING");
    expect(problemOf(row({ status: "RTO_DELIVERED", active: false }), now)).toBe("RETURNED");
    expect(problemOf(row({ status: "RTO_DELIVERED", resolvedAt: new Date(now) }), now)).toBeNull();
    expect(problemOf(row({ status: "LOST" }), now)).toBe("LOST");
    expect(problemOf(row({ status: "AWB_ASSIGNED", lastError: "pickup failed" }), now)).toBe("BOOKING_FAILED");
    expect(problemOf(row({ status: "PICKUP_SCHEDULED", createdAt: new Date(now - 4 * 86400000) }), now)).toBe("PICKUP_DELAYED");
    expect(problemOf(row({ lastEventAt: new Date(now - 8 * 86400000) }), now)).toBe("STALLED");
    expect(problemOf(row({ status: "DELIVERED" }), now)).toBeNull();
  });
});
