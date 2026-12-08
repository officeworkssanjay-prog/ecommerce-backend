import { gstSplit, gstStateCode } from "@ecommerce/shared-types";
import type { Order, PrintOrder, Seller } from "./types";

export type PrintType = "label" | "invoice" | "both";

export const printUrl = (ids: string[], type: PrintType = "both") => `/admin/orders/print?type=${type}&ids=${ids.join(",")}`;

/** Why an order cannot be printed, or null when it can. */
export function printBlocker(o: Pick<Order, "orderStatus" | "paymentMethod" | "paymentStatus">, type: PrintType): string | null {
  if (o.orderStatus === "CANCELED") return "cancelled";
  if (type !== "invoice" && o.paymentMethod !== "COD" && o.paymentStatus !== "PAID") return "online payment not received";
  return null;
}

/** Cash the courier has to collect; 0 for prepaid orders. */
export const cashToCollect = (o: Pick<Order, "paymentMethod" | "paymentStatus" | "amount">) => (o.paymentMethod === "COD" && o.paymentStatus !== "PAID" ? Number(o.amount) : 0);

export const stateCode = gstStateCode;

export interface TaxBreakup {
  rate: number;
  taxable: number;
  /** Tax rows to print. One plain "GST" row when the delivery state is not recognised. */
  rows: { label: string; amount: number }[];
  placeKnown: boolean;
}

/** GST contained in the order total (prices include tax). Null when the seller does not charge GST. */
export function taxBreakup(order: PrintOrder, seller: Seller | null): TaxBreakup | null {
  const rate = Number(order.gstPercent ?? seller?.gstPercent ?? 0);
  if (!seller?.gstin || !(rate > 0)) return null;
  const s = gstSplit(Number(order.amount), rate, seller.gstin.slice(0, 2), order.orderAddress.state);
  const taxable = s.taxable / 100;
  if (s.supply === "unknown") return { rate, taxable, rows: [{ label: `GST ${rate}%`, amount: s.unassigned / 100 }], placeKnown: false };
  if (s.supply === "inter") return { rate, taxable, rows: [{ label: `IGST ${rate}%`, amount: s.igst / 100 }], placeKnown: true };
  return {
    rate,
    taxable,
    rows: [
      { label: `CGST ${rate / 2}%`, amount: s.cgst / 100 },
      { label: `SGST ${rate / 2}%`, amount: s.sgst / 100 },
    ],
    placeKnown: true,
  };
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function words(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return `${TENS[Math.floor(n / 10)]} ${ONES[n % 10]}`.trim();
  for (const [size, name] of [[10_000_000, "Crore"], [100_000, "Lakh"], [1000, "Thousand"], [100, "Hundred"]] as const) {
    if (n >= size) return `${words(Math.floor(n / size))} ${name} ${words(n % size)}`.trim();
  }
  return "";
}

/** 1234.5 -> "Rupees One Thousand Two Hundred Thirty Four and Fifty Paise Only" */
export function amountInWords(amount: number): string {
  const paise = Math.round(amount * 100);
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;
  return `Rupees ${rupees === 0 ? "Zero" : words(rupees)}${rest ? ` and ${words(rest)} Paise` : ""} Only`;
}

export const variantText = (variants: Order["orderProducts"][number]["variants"]) =>
  Object.entries(variants ?? {})
    .map(([k, v]) => `${k}: ${typeof v === "string" ? v : v.name}`)
    .join(", ");
