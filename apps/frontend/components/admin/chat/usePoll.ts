"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, errorMessage } from "@/lib/api";

interface PollState<T> {
  data: T | null;
  error: ApiError | null;
}

/**
 * Loads now and then every `ms` while the tab is visible; coming back to the tab refreshes at once.
 * A failed refresh keeps the last good data. Callers that switch to another resource remount with a `key`.
 */
export function usePoll<T>(fetcher: () => Promise<T>, ms: number, enabled = true) {
  const [state, setState] = useState<PollState<T>>({ data: null, error: null });
  const [tick, setTick] = useState(0);
  const latest = useRef(fetcher);
  const version = useRef(0);

  useEffect(() => {
    latest.current = fetcher;
  });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let busy = false;
    const run = async () => {
      if (busy || document.hidden) return;
      busy = true;
      const startedAt = version.current;
      try {
        const data = await latest.current();
        // Skip an answer that was requested before a local change such as a sent message.
        if (!cancelled && startedAt === version.current) setState({ data, error: null });
      } catch (err) {
        if (!cancelled) setState((prev) => ({ data: prev.data, error: err instanceof ApiError ? err : new ApiError(0, errorMessage(err)) }));
      } finally {
        busy = false;
      }
    };
    const onVisible = () => void run();
    void run();
    const timer = setInterval(() => void run(), ms);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, ms, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  /** Reload after a failed first load: clears the error so the skeleton shows again. */
  const retry = useCallback(() => {
    setState((prev) => ({ data: prev.data, error: null }));
    setTick((t) => t + 1);
  }, []);
  const update = useCallback((change: (data: T) => T) => {
    version.current += 1;
    setState((prev) => (prev.data === null ? prev : { data: change(prev.data), error: prev.error }));
  }, []);

  return { ...state, reload, retry, update };
}
