"use client";

import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import { FREE_SHIPPING_TOKEN } from "@ecommerce/shared-types";
import { formatPrice } from "@/lib/format";
import type { StoreInfo } from "@/lib/types";

const StoreContext = createContext<StoreInfo | null>(null);

export function StoreProvider({ value, children }: { value: StoreInfo; children: ReactNode }) {
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

/** Texts and pictures the admin edits, plus the free-shipping amount they may mention. */
export function useStore() {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore must be used within a StoreProvider");
  const { freeFrom } = store.shipping;
  return {
    ...store,
    /** Fills in the free-shipping amount; null when the text mentions one but there is no free shipping. */
    fill: (text: string): string | null => {
      if (!text.includes(FREE_SHIPPING_TOKEN)) return text;
      return freeFrom === null ? null : text.replaceAll(FREE_SHIPPING_TOKEN, formatPrice(freeFrom));
    },
  };
}
