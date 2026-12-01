"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { api } from "@/lib/api";
import { PINCODE_RE } from "./usePincode";

export interface Place {
  city: string;
  state: string;
}
interface Answer {
  found: boolean | null;
  place: Place | null;
}
export type PlaceState = { status: "idle" | "loading" | "missing" | "unavailable" } | { status: "found"; place: Place };

/** City and state of a complete pincode. `onFound` runs when the answer for a newly entered pincode arrives. */
export function usePincodePlace(raw: string | undefined, onFound: (place: Place) => void): PlaceState {
  const pin = (raw ?? "").trim();
  const valid = PINCODE_RE.test(pin);
  const [state, setState] = useState<{ pin: string; value: PlaceState }>({ pin: "", value: { status: "idle" } });
  const found = useEffectEvent(onFound);

  useEffect(() => {
    if (!valid) return;
    let live = true;
    api
      .get<Answer>(`/storefront/pincode/${pin}/place`)
      .then(({ data }) => {
        if (!live) return;
        setState({ pin, value: data.place ? { status: "found", place: data.place } : { status: data.found === false ? "missing" : "unavailable" } });
        if (data.place) found(data.place);
      })
      .catch(() => {
        if (live) setState({ pin, value: { status: "unavailable" } });
      });
    return () => {
      live = false;
    };
  }, [pin, valid]);

  if (!valid) return { status: "idle" };
  return state.pin === pin ? state.value : { status: "loading" };
}

/** What a field becomes when a place is found: text the person typed is kept, text filled in before is replaced. */
export const fillEmpty = (current: string | null | undefined, filledBefore: string, next: string) => (!current?.trim() || current === filledBefore ? next : current);
