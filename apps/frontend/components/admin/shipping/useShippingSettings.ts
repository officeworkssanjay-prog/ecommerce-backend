"use client";

import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import type { ShippingSettings } from "@/lib/types";

/** The store's courier settings; `shiprocket` is true when parcels are booked through Shiprocket. */
export function useShippingSettings() {
  const state = useApi(async () => (await api.get<ShippingSettings>("/admin/shipping/settings")).data);
  return { ...state, shiprocket: state.data?.provider === "SHIPROCKET" && state.data.shiprocketConfigured };
}
