"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api, qs } from "@/lib/api";
import type { NewOrderSummary, NewOrdersResponse } from "@/lib/types";
import { usePoll } from "../chat/usePoll";

const POLL_MS = 30_000;
const SEEN_KEY = "admin:orders-seen-at";
const SOUND_KEY = "admin:new-order-sound";
/** Same-tab writes: the `storage` event only reaches other tabs. */
const LOCAL_CHANGE = "admin:local-storage";
/** Dispatched by "Show" on the toast; the Orders page reloads its list. */
export const ORDERS_REFRESH_EVENT = "admin-orders:refresh";

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null; // storage blocked (private mode, policy)
  }
}

function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Without storage the value lives only until the next poll; nothing else to do.
  }
  window.dispatchEvent(new Event(LOCAL_CHANGE));
}

function subscribeStorage(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(LOCAL_CHANGE, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(LOCAL_CHANGE, onChange);
  };
}

/** A localStorage value; `undefined` during server rendering, when it cannot be known yet. */
function useStorage(key: string): string | null | undefined {
  return useSyncExternalStore<string | null | undefined>(
    subscribeStorage,
    () => readStorage(key),
    () => undefined
  );
}

// ---- sound

let audio: AudioContext | null = null;

/** Short two-tone beep made with an oscillator, so no audio file is needed. */
export function playNewOrderSound() {
  try {
    audio ??= new AudioContext();
    // Browsers keep the context suspended until a click; before that this stays silent.
    if (audio.state === "suspended") void audio.resume();
    const ctx = audio;
    const start = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.08, start + 0.01);
    gain.gain.setValueAtTime(0.08, start + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
    gain.connect(ctx.destination);
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, start);
    osc.frequency.setValueAtTime(1320, start + 0.1);
    osc.connect(gain);
    osc.start(start);
    osc.stop(start + 0.23);
  } catch {
    // No Web Audio support: the toast is enough.
  }
}

/** Sound for new orders: off by default, saved per browser. Turning it on happens in a click, which unlocks audio. */
export function useNewOrderSound(): [boolean, () => void] {
  const on = useStorage(SOUND_KEY) === "on";
  const toggle = useCallback(() => {
    if (on) {
      writeStorage(SOUND_KEY, null);
    } else {
      writeStorage(SOUND_KEY, "on");
      playNewOrderSound();
    }
  }, [on]);
  return [on, toggle];
}

// ---- polling

export interface NewOrdersToastData {
  /** Changes whenever more orders arrive, so the toast restarts its timer. */
  key: number;
  count: number;
  latest: NewOrderSummary[];
}

type PollResult = NewOrdersResponse & { since: string };

/**
 * New orders since the admin last opened Orders: the sidebar badge count, and a toast when more arrive.
 * The first answer after mount only sets the badge. Failures are silent: the next poll tries again.
 */
export function useNewOrders(enabled: boolean, onOrdersPage: boolean) {
  const seenAt = useStorage(SEEN_KEY);
  const [toast, setToast] = useState<NewOrdersToastData | null>(null);
  const soundOn = useStorage(SOUND_KEY) === "on";

  const live = useRef({ onOrdersPage, soundOn });
  useEffect(() => {
    live.current = { onOrdersPage, soundOn };
  });
  // The count last seen for one `since`; a new `since` starts again from zero.
  const prev = useRef<{ since: string; count: number } | null>(null);
  const first = useRef(true);
  const lastServerTime = useRef<string | null>(null);
  const toastKey = useRef(0);

  // Baseline: without a saved time, everything up to now counts as seen.
  const baselining = useRef(false);
  useEffect(() => {
    if (!enabled || seenAt !== null || baselining.current) return;
    baselining.current = true;
    api
      .get<NewOrdersResponse>("/admin/orders/new-count")
      .then(({ data }) => {
        if (readStorage(SEEN_KEY) === null) writeStorage(SEEN_KEY, data.serverTime);
      })
      .catch(() => undefined)
      .finally(() => {
        baselining.current = false;
      });
  }, [enabled, seenAt]);

  const poll = usePoll<PollResult | null>(
    async () => {
      const since = readStorage(SEEN_KEY);
      if (!since) return null;
      const { data } = await api.get<NewOrdersResponse>(`/admin/orders/new-count${qs({ since })}`);
      // Another tab may have moved the time while this request ran; its answer would be about an old window.
      if (readStorage(SEEN_KEY) !== since) return null;
      lastServerTime.current = data.serverTime;

      const before = prev.current && prev.current.since === since ? prev.current.count : 0;
      prev.current = { since, count: data.count };
      const delta = data.count - before;
      if (delta > 0 && !first.current) {
        const key = ++toastKey.current;
        setToast((t) => ({ key, count: (t?.count ?? 0) + delta, latest: data.latest }));
        if (live.current.soundOn) playNewOrderSound();
      }
      first.current = false;

      if (live.current.onOrdersPage) writeStorage(SEEN_KEY, data.serverTime);
      return { ...data, since };
    },
    POLL_MS,
    enabled && typeof seenAt === "string"
  );
  const { reload } = poll;

  // Entering Orders counts as seeing everything up to the last answer; a fresh poll then catches the rest.
  useEffect(() => {
    if (!enabled || !onOrdersPage) return;
    if (lastServerTime.current) writeStorage(SEEN_KEY, lastServerTime.current);
    reload();
  }, [enabled, onOrdersPage, reload]);

  const dismiss = useCallback(() => setToast(null), []);

  const data = poll.data;
  const count = enabled && !onOrdersPage && data && data.since === seenAt ? data.count : 0;
  return { count, toast: enabled ? toast : null, dismiss };
}
