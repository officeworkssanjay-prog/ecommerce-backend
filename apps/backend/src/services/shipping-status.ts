import type { OrderStatus, ShipmentStatus } from "@ecommerce/database";

/**
 * Courier status words -> the store's shipment status. Shiprocket labels are matched by meaning, since
 * couriers word them differently ("RTO IN TRANSIT", "Reached at Destination Hub"...). null = unknown:
 * the scan is still recorded, the status stays as it was.
 */
export function mapProviderStatus(label: string | null | undefined, statusId?: number | null): ShipmentStatus | null {
  const s = (label ?? "").toUpperCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  if (s) {
    if (/\bRTO\b|RETURN(ED)? TO ORIGIN/.test(s)) return /DELIVERED/.test(s) ? "RTO_DELIVERED" : "RTO_INITIATED";
    if (/^CANCELL?ED$/.test(s)) return "CANCELED";
    if (/UNDELIVERED|\bNDR\b|DELIVERY FAILED|FAILED DELIVERY|FAILED ATTEMPT/.test(s)) return "UNDELIVERED";
    if (/OUT FOR DELIVERY/.test(s)) return "OUT_FOR_DELIVERY";
    if (/^DELIVERED\b/.test(s)) return "DELIVERED";
    if (/\bLOST\b|DAMAGED|DESTROYED|DISPOSED/.test(s)) return "LOST";
    if (/PICKUP|OUT FOR PICK ?UP/.test(s) && !/PICKED/.test(s)) return "PICKUP_SCHEDULED";
    if (/AWB ASSIGNED|MANIFEST/.test(s)) return "AWB_ASSIGNED";
    if (/PICKED|TRANSIT|SHIPPED|REACHED|\bHUB\b|DESTINATION|MISROUTED|DELAYED|HANDOVER|HANDED OVER|CONNECTED|DISPATCHED/.test(s)) return "IN_TRANSIT";
    if (s === "NEW") return "NEW";
  }
  // Numeric codes, only when there is no readable label.
  if (!s && statusId != null) return STATUS_IDS[statusId] ?? null;
  return null;
}

const STATUS_IDS: Record<number, ShipmentStatus> = {
  6: "IN_TRANSIT",
  7: "DELIVERED",
  8: "CANCELED",
  9: "RTO_INITIATED",
  10: "RTO_DELIVERED",
  12: "LOST",
  17: "OUT_FOR_DELIVERY",
  18: "IN_TRANSIT",
  19: "PICKUP_SCHEDULED",
  21: "UNDELIVERED",
  38: "IN_TRANSIT",
  42: "IN_TRANSIT",
};

export const TERMINAL: readonly ShipmentStatus[] = ["DELIVERED", "RTO_DELIVERED", "CANCELED", "LOST"];
const STAGE: Partial<Record<ShipmentStatus, number>> = {
  NEW: 0,
  AWB_ASSIGNED: 1,
  PICKUP_SCHEDULED: 2,
  IN_TRANSIT: 3,
  OUT_FOR_DELIVERY: 4,
  UNDELIVERED: 4,
  DELIVERED: 5,
};

/**
 * Whether a parcel may move from one status to another. Updates can arrive late or twice, so a parcel
 * never moves backwards; the only loops are delivery attempts (out for delivery <-> failed attempt).
 */
export function canMoveShipment(from: ShipmentStatus, to: ShipmentStatus): boolean {
  if (from === to || TERMINAL.includes(from)) return false;
  if (from === "RTO_INITIATED") return to === "RTO_DELIVERED" || to === "LOST";
  if (to === "RTO_INITIATED" || to === "RTO_DELIVERED" || to === "LOST") return true;
  if (to === "CANCELED") return STAGE[from]! <= 2;
  if (from === "UNDELIVERED" && (to === "IN_TRANSIT" || to === "OUT_FOR_DELIVERY")) return true;
  if (from === "OUT_FOR_DELIVERY" && to === "UNDELIVERED") return true;
  return STAGE[to]! > STAGE[from]!;
}

/**
 * Order status steps that follow from a parcel status. Each step is a legal move in ORDER_TRANSITIONS,
 * so a parcel that jumps straight to "delivered" takes the order through "shipped" first.
 * A parcel back at the store cancels the order (see applyOrderStatus' returnedToSeller).
 */
export function orderStepsFor(order: OrderStatus, parcel: ShipmentStatus): OrderStatus[] {
  const beforeShipping = order === "PROCESSED_AND_READY_TO_SHIP" || order === "DROPPED_OFF";
  switch (parcel) {
    case "IN_TRANSIT":
      return beforeShipping ? ["SHIPPED"] : [];
    case "OUT_FOR_DELIVERY":
      if (beforeShipping) return ["SHIPPED", "OUT_FOR_DELIVERY"];
      return order === "SHIPPED" ? ["OUT_FOR_DELIVERY"] : [];
    case "DELIVERED":
      if (beforeShipping) return ["SHIPPED", "DELIVERED"];
      return order === "SHIPPED" || order === "OUT_FOR_DELIVERY" ? ["DELIVERED"] : [];
    case "RTO_DELIVERED":
      return order === "DELIVERED" || order === "CANCELED" || order === "PENDING" ? [] : ["CANCELED"];
    default:
      return [];
  }
}
