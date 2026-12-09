import type { ShipmentProblem, ShipmentStatus } from "@/lib/types";

type Tone = "neutral" | "gold" | "success" | "danger" | "info";

/** Badge colour for a parcel status. */
export function shipmentTone(status: ShipmentStatus): Tone {
  if (status === "DELIVERED") return "success";
  if (status === "UNDELIVERED" || status === "RTO_INITIATED" || status === "RTO_DELIVERED" || status === "LOST") return "danger";
  if (status === "CANCELED") return "neutral";
  if (status === "NEW" || status === "AWB_ASSIGNED" || status === "PICKUP_SCHEDULED") return "gold";
  return "info";
}

/** What each problem means, and what the admin can do about it. */
export const PROBLEM_TEXT: Record<ShipmentProblem, { label: string; help: string }> = {
  UNDELIVERED: { label: "Delivery failed", help: "Ask the courier to try again, or to bring the parcel back." },
  RETURNING: { label: "Coming back", help: "The courier is returning the parcel. The order is cancelled automatically when it arrives." },
  RETURNED: { label: "Returned", help: "The parcel is back and the order was cancelled. Refund prepaid orders, then mark as handled." },
  LOST: { label: "Lost or damaged", help: "Raise a claim with Shiprocket, then mark as handled (and cancel the order if you refund it)." },
  BOOKING_FAILED: { label: "Booking incomplete", help: "A booking step failed. Open the order and press “Try again”." },
  PICKUP_DELAYED: { label: "Pickup late", help: "Booked more than 3 days ago and not picked up yet. Check with Shiprocket." },
  STALLED: { label: "No movement", help: "No tracking update for 7 days. Sync tracking or check with Shiprocket." },
};
