/** GST state codes (the first two digits of a GSTIN), keyed by lower-case state name. */
export const GST_STATE_CODES: Record<string, string> = {
  "jammu and kashmir": "01", "himachal pradesh": "02", punjab: "03", chandigarh: "04", uttarakhand: "05", uttaranchal: "05", haryana: "06", delhi: "07", "new delhi": "07",
  "nct of delhi": "07", rajasthan: "08", "uttar pradesh": "09", bihar: "10", sikkim: "11", "arunachal pradesh": "12", nagaland: "13", manipur: "14", mizoram: "15", tripura: "16",
  meghalaya: "17", assam: "18", "west bengal": "19", jharkhand: "20", odisha: "21", orissa: "21", chhattisgarh: "22", chattisgarh: "22", "madhya pradesh": "23", gujarat: "24",
  "dadra and nagar haveli and daman and diu": "26", "daman and diu": "26", "dadra and nagar haveli": "26", maharashtra: "27", karnataka: "29", goa: "30", lakshadweep: "31",
  kerala: "32", "tamil nadu": "33", tamilnadu: "33", puducherry: "34", pondicherry: "34", "andaman and nicobar islands": "35", "andaman and nicobar": "35", telangana: "36",
  "andhra pradesh": "37", ladakh: "38",
};

/** One display name per state code, for report rows. */
export const GST_STATE_NAMES: Record<string, string> = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan",
  "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya",
  "18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
  "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu",
  "34": "Puducherry", "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
};

export const gstStateCode = (state: string | null | undefined): string | null =>
  GST_STATE_CODES[(state ?? "").toLowerCase().replace(/&/g, "and").replace(/\s+/g, " ").trim()] ?? null;

export type GstSupply = "intra" | "inter" | "unknown";

/** All money in paise (integers), so sums never drift: taxable + cgst + sgst + igst + unassigned === total. */
export interface GstSplit {
  rate: number;
  supply: GstSupply;
  placeCode: string | null;
  total: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  /** Tax that cannot be split into CGST/SGST or IGST because the delivery state is not recognised. */
  unassigned: number;
}

/**
 * GST contained in a price that already includes it: taxable = total / (1 + rate).
 * Same state as the seller: CGST + SGST halves (SGST takes the odd paisa); another state: IGST.
 */
export function gstSplit(amount: number, rate: number, sellerStateCode: string | null, deliveryState: string | null | undefined): GstSplit {
  const r = rate > 0 ? rate : 0;
  const total = Math.round(Number(amount) * 100);
  const taxable = Math.round(total / (1 + r / 100));
  const tax = total - taxable;
  const placeCode = gstStateCode(deliveryState);
  const base = { rate: r, placeCode, total, taxable, cgst: 0, sgst: 0, igst: 0, unassigned: 0 };
  if (!placeCode || !sellerStateCode) return { ...base, supply: "unknown", unassigned: tax };
  if (placeCode !== sellerStateCode) return { ...base, supply: "inter", igst: tax };
  const half = Math.floor(tax / 2);
  return { ...base, supply: "intra", cgst: half, sgst: tax - half };
}
