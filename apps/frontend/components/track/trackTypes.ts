import type { OrderStatus, PublicShipment } from "@/lib/types";

export interface TrackedOrder {
  id: string;
  invoiceId: number;
  orderStatus: OrderStatus;
  paymentStatus: "UNPAID" | "PAID";
  createdAt: string;
  updatedAt: string;
  courierName?: string | null;
  trackingNumber?: string | null;
  shipment?: PublicShipment | null;
  orderProducts: { productName: string; qty: number; unitPrice: number }[];
}

export const NOT_FOUND = "We couldn't find an order matching that invoice number and email. Please check both and try again.";
