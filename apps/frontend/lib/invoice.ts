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

// GST state codes (the first two digits of a GSTIN).
const STATE_CODES: Record<string, string> = {
  "jammu and kashmir": "01", "himachal pradesh": "02", punjab: "03", chandigarh: "04", uttarakhand: "05", uttaranchal: "05", haryana: "06", delhi: "07", "new delhi": "07",
  "nct of delhi": "07", rajasthan: "08", "uttar pradesh": "09", bihar: "10", sikkim: "11", "arunachal pradesh": "12", nagaland: "13", manipur: "14", mizoram: "15", tripura: "16",
  meghalaya: "17", assam: "18", "west bengal": "19", jharkhand: "20", odisha: "21", orissa: "21", chhattisgarh: "22", chattisgarh: "22", "madhya pradesh": "23", gujarat: "24",
  "dadra and nagar haveli and daman and diu": "26", "daman and diu": "26", "dadra and nagar haveli": "26", maharashtra: "27", karnataka: "29", goa: "30", lakshadweep: "31",
  kerala: "32", "tamil nadu": "33", tamilnadu: "33", puducherry: "34", pondicherry: "34", "andaman and nicobar islands": "35", "andaman and nicobar": "35", telangana: "36",
  "andhra pradesh": "37", ladakh: "38",
};

export const stateCode = (state: string | null | undefined): string | null => STATE_CODES[(state ?? "").toLowerCase().replace(/&/g, "and").replace(/\s+/g, " ").trim()] ?? null;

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
  const total = Math.round(Number(order.amount) * 100);
  const taxable = Math.round(total / (1 + rate / 100));
  const tax = total - taxable;
  const place = stateCode(order.orderAddress.state);
  if (!place) return { rate, taxable: taxable / 100, rows: [{ label: `GST ${rate}%`, amount: tax / 100 }], placeKnown: false };
  if (place !== seller.gstin.slice(0, 2)) return { rate, taxable: taxable / 100, rows: [{ label: `IGST ${rate}%`, amount: tax / 100 }], placeKnown: true };
  const half = Math.floor(tax / 2);
  return {
    rate,
    taxable: taxable / 100,
    rows: [
      { label: `CGST ${rate / 2}%`, amount: half / 100 },
      { label: `SGST ${rate / 2}%`, amount: (tax - half) / 100 },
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
