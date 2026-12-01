"use client";

import { useEffect } from "react";
import { api } from "@/lib/api";
import { usePoll } from "./usePoll";

const POLL_MS = 30_000;
const CHANGED = "admin-chat:changed";

/** Tells the sidebar badge that messages were just read. */
export const notifyChatChanged = () => window.dispatchEvent(new Event(CHANGED));

/** Unread customer messages for the sidebar badge. Failures are silent: the next poll tries again. */
export function useChatUnread(enabled: boolean): number {
  const { data, reload } = usePoll(async () => (await api.get<{ unread: number }>("/chat/unread-count")).data.unread, POLL_MS, enabled);

  useEffect(() => {
    if (!enabled) return;
    window.addEventListener(CHANGED, reload);
    return () => window.removeEventListener(CHANGED, reload);
  }, [enabled, reload]);

  return enabled ? (data ?? 0) : 0;
}
