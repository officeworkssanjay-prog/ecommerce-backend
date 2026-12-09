import { Order, OrderStatus, PaymentStatus, prisma } from "@ecommerce/database";
import type { AuditChanges } from "@ecommerce/shared-types";
import { AppError } from "../utils/errors";
import type { AuditEntry } from "./audit.service";
import { restockOrder } from "./checkout.service";
import { releaseShipmentForCancel } from "./shipment.service";

/** Orders move forward through fulfilment; the only way out of the flow early is CANCELED. */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ["PROCESSED_AND_READY_TO_SHIP", "CANCELED"],
  PROCESSED_AND_READY_TO_SHIP: ["DROPPED_OFF", "SHIPPED", "CANCELED"],
  DROPPED_OFF: ["SHIPPED", "CANCELED"],
  SHIPPED: ["OUT_FOR_DELIVERY", "DELIVERED"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
  DELIVERED: [],
  CANCELED: [],
};

/** An online order whose money has not arrived must not be shipped; it can only be cancelled. */
const awaitsOnlinePayment = (order: { paymentMethod: string; paymentStatus: PaymentStatus }) =>
  order.paymentMethod !== "COD" && order.paymentStatus === "UNPAID";

const label = (s: string) => s.toLowerCase().replace(/_/g, " ");
/** "PROCESSED_AND_READY_TO_SHIP" -> "Processed and ready to ship". */
export const statusLabel = (s: string) => {
  const l = label(s);
  return l.charAt(0).toUpperCase() + l.slice(1);
};

type StatusInput = { orderStatus?: OrderStatus; paymentStatus?: PaymentStatus };
export interface StatusOptions {
  /**
   * The courier brought the parcel back (RTO), so a shipped order may be cancelled. Only the shipment
   * service passes this; people cannot cancel an order that is with the courier.
   */
  returnedToSeller?: boolean;
}
/** Where a parcel that came back may still be in the order flow. */
const RETURNABLE: OrderStatus[] = ["PROCESSED_AND_READY_TO_SHIP", "DROPPED_OFF", "SHIPPED", "OUT_FOR_DELIVERY"];

export async function changeOrderStatus(orderId: string, input: StatusInput) {
  return (await applyOrderStatus(orderId, input)).order;
}

/** Like changeOrderStatus, and also says what the order looked like before and whether anything changed. */
export async function applyOrderStatus(
  orderId: string,
  input: StatusInput,
  options: StatusOptions = {}
): Promise<{ order: Order; before: { invoiceId: number; orderStatus: OrderStatus; paymentStatus: PaymentStatus }; changed: boolean }> {
  // A parcel booked with the courier is cancelled there first; one already picked up blocks the cancel.
  if (input.orderStatus === "CANCELED" && !options.returnedToSeller) await releaseShipmentForCancel(orderId);

  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order) throw AppError.notFound("Order not found");

    const data: { orderStatus?: OrderStatus; paymentStatus?: PaymentStatus } = {};

    if (input.orderStatus && input.orderStatus !== order.orderStatus) {
      const returned = options.returnedToSeller && input.orderStatus === "CANCELED" && RETURNABLE.includes(order.orderStatus);
      if (!returned && !ORDER_TRANSITIONS[order.orderStatus].includes(input.orderStatus)) {
        throw AppError.conflict(`An order that is ${label(order.orderStatus)} cannot be moved to ${label(input.orderStatus)}`);
      }
      if (awaitsOnlinePayment(order) && input.orderStatus !== "CANCELED") {
        throw AppError.conflict("The online payment for this order has not been received, so it can only be cancelled");
      }
      data.orderStatus = input.orderStatus;
      // Cash is collected on delivery
      if (input.orderStatus === "DELIVERED" && order.paymentMethod === "COD" && order.paymentStatus === "UNPAID") {
        data.paymentStatus = "PAID";
      }
    }

    if (input.paymentStatus && input.paymentStatus !== order.paymentStatus && data.paymentStatus === undefined) {
      if (order.paymentMethod !== "COD" || input.paymentStatus !== "PAID") {
        throw AppError.conflict("Only cash-on-delivery orders can be marked as paid by hand; online payments are confirmed automatically");
      }
      if (order.orderStatus === "CANCELED" || data.orderStatus === "CANCELED") {
        throw AppError.conflict("A cancelled order cannot be marked as paid");
      }
      data.paymentStatus = "PAID";
    }

    const before = { invoiceId: order.invoiceId, orderStatus: order.orderStatus, paymentStatus: order.paymentStatus };
    if (Object.keys(data).length === 0) return { order, before, changed: false };

    // Guarded write: fails if someone else changed the status, or a payment arrived, meanwhile
    const res = await tx.order.updateMany({
      where: { id: orderId, orderStatus: order.orderStatus, paymentStatus: order.paymentStatus },
      data,
    });
    if (res.count !== 1) throw AppError.conflict("This order was just updated by someone else. Reload and try again.");

    if (data.orderStatus === "CANCELED") await restockOrder(tx, orderId);

    return { order: await tx.order.findUniqueOrThrow({ where: { id: orderId } }), before, changed: true };
  });
}

/** Activity-log row for a status change that went through. */
export function orderStatusAuditEntry(result: Awaited<ReturnType<typeof applyOrderStatus>>, suffix = ""): AuditEntry {
  const { order, before } = result;
  const changes: AuditChanges = {};
  const parts: string[] = [];
  if (order.orderStatus !== before.orderStatus) {
    changes.orderStatus = { from: before.orderStatus, to: order.orderStatus };
    parts.push(`${statusLabel(before.orderStatus)} → ${statusLabel(order.orderStatus)}`);
  }
  if (order.paymentStatus !== before.paymentStatus) {
    changes.paymentStatus = { from: before.paymentStatus, to: order.paymentStatus };
    parts.push(order.paymentStatus === "PAID" ? "marked paid" : "marked unpaid");
  }
  return {
    action: "order.status",
    entityType: "order",
    entityId: order.id,
    summary: `Order #${before.invoiceId}: ${parts.join("; ")}${suffix}`,
    changes,
  };
}
