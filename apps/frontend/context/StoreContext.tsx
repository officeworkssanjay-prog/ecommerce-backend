"use client";

import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import { fillText } from "@/lib/storeText";
import type { StoreInfo } from "@/lib/types";

const StoreContext = createContext<StoreInfo | null>(null);

export function StoreProvider({ value, children }: { value: StoreInfo; children: ReactNode }) {
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

/** Texts and pictures the admin edits, plus the free-shipping amount they may mention. */
export function useStore() {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore must be used within a StoreProvider");
  return {
    ...store,
    /** Fills in the store name and free-shipping amount; null when a text mentions free shipping but there is none. */
    fill: (text: string) => fillText(text, store),
  };
}
