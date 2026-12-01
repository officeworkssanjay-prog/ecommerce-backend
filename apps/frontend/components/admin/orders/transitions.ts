import type { Order, OrderStatus } from "@/lib/types";

export const ORDER_STATUSES: OrderStatus[] = [
  "PENDING",
  "PROCESSED_AND_READY_TO_SHIP",
  "DROPPED_OFF",
  "SHIPPED",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELED",
];

/**
 * Legal next statuses for an order. Mirror of ORDER_TRANSITIONS in
 * apps/backend/src/services/order-status.ts: keep both in sync (the server is the authority).
 */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ["PROCESSED_AND_READY_TO_SHIP", "CANCELED"],
  PROCESSED_AND_READY_TO_SHIP: ["DROPPED_OFF", "SHIPPED", "CANCELED"],
  DROPPED_OFF: ["SHIPPED", "CANCELED"],
  SHIPPED: ["OUT_FOR_DELIVERY", "DELIVERED"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
  DELIVERED: [],
  CANCELED: [],
};

/** The online payment has not been received, so the order must not be shipped. */
export const awaitsOnlinePayment = (o: Pick<Order, "paymentMethod" | "paymentStatus">) => o.paymentMethod !== "COD" && o.paymentStatus === "UNPAID";

/** Statuses this order can move to now. Mirrors the server's checks in order-status.ts. */
export function nextStatuses(o: Pick<Order, "orderStatus" | "paymentMethod" | "paymentStatus">): OrderStatus[] {
  const all = ORDER_TRANSITIONS[o.orderStatus] ?? [];
  return awaitsOnlinePayment(o) ? all.filter((s) => s === "CANCELED") : all;
}
