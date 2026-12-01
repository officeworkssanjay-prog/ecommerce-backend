import { BRAND_TOKEN, FREE_SHIPPING_TOKEN } from "@ecommerce/shared-types";
import { formatPrice } from "./format";
import type { StoreInfo } from "./types";

/** Fills in the store name and free-shipping amount; null when the text mentions free shipping but there is none. */
export function fillText(text: string, store: Pick<StoreInfo, "siteName" | "shipping">): string | null {
  const named = text.replaceAll(BRAND_TOKEN, store.siteName);
  if (!named.includes(FREE_SHIPPING_TOKEN)) return named;
  return store.shipping.freeFrom === null ? null : named.replaceAll(FREE_SHIPPING_TOKEN, formatPrice(store.shipping.freeFrom));
}
