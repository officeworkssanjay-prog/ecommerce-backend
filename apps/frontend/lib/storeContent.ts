import { cache } from "react";
import { connection } from "next/server";
import { DEFAULT_STORE_CONTENT } from "@ecommerce/shared-types";
import type { StoreInfo } from "./types";

const FALLBACK: StoreInfo = { siteName: "Sawariya Jewels", content: DEFAULT_STORE_CONTENT, contact: { email: null, phone: null, mapUrl: null, instagramUrl: null }, shipping: { rules: [], freeFrom: null } };

/** Admin-edited texts, read once per request so edits show at once. The defaults are used if the API is unreachable. */
export const getStoreInfo = cache(async (): Promise<StoreInfo> => {
  await connection();
  const origin = process.env.BACKEND_ORIGIN || "http://localhost:5000";
  try {
    const res = await fetch(`${origin}/api/storefront/content`, { cache: "no-store", signal: AbortSignal.timeout(3000) });
    if (!res.ok) return FALLBACK;
    const { data } = (await res.json()) as { data?: StoreInfo };
    return data ?? FALLBACK;
  } catch {
    return FALLBACK;
  }
});
