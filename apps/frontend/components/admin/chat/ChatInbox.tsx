"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { MessagesSquare } from "lucide-react";
import { PageHeader } from "@/components/admin/AdminKit";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { ChatThread } from "./ChatThread";
import { ConversationList, ConversationListSkeleton } from "./ConversationList";
import type { SendStatus } from "./ReplyBox";
import type { AdminConversation } from "./types";
import { notifyChatChanged } from "./useChatUnread";
import { usePoll } from "./usePoll";

const POLL_MS = 10_000;

const IDLE: SendStatus = { sending: false, error: null };

/** Conversation list + thread. Below `lg` only one of them is on screen. */
export function ChatInbox() {
  const activeId = useSearchParams().get("customer");
  const list = usePoll(async () => (await api.get<AdminConversation[]>("/chat/conversations")).data, POLL_MS);
  // Unsent replies, kept per customer while switching threads.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [statuses, setStatuses] = useState<Record<string, SendStatus>>({});

  // Native history calls keep useSearchParams in sync without a server round trip. One entry is added when a
  // thread opens from the list, so the device's Back button and ours both return to the list.
  const pushed = useRef(false);
  const openConversation = (customerId: string) => {
    const url = `?customer=${encodeURIComponent(customerId)}`;
    if (activeId) return window.history.replaceState(null, "", url);
    window.history.pushState(null, "", url);
    pushed.current = true;
  };
  const closeConversation = () => {
    if (pushed.current) window.history.back();
    else window.history.replaceState(null, "", window.location.pathname);
  };

  // Back on the list: focus the conversation that was open.
  const lastId = useRef<string | null>(null);
  useEffect(() => {
    if (!activeId) {
      pushed.current = false;
      if (lastId.current) document.querySelector<HTMLElement>(`[data-customer="${CSS.escape(lastId.current)}"]`)?.focus();
    }
    lastId.current = activeId;
  }, [activeId]);

  const onActivity = () => {
    list.reload();
    notifyChatChanged();
  };

  let listBody;
  if (list.data) listBody = <ConversationList conversations={list.data} activeId={activeId} onSelect={openConversation} />;
  else if (list.error) listBody = <ErrorState message={list.error.message} onRetry={list.retry} />;
  else listBody = <ConversationListSkeleton />;

  return (
    <div>
      <div className={cn(activeId && "hidden lg:block")}>
        <PageHeader title="Customer chat" description="Messages from the store chat. All admins share this inbox." />
      </div>
      <div className="overflow-hidden rounded-lg border border-sand bg-white lg:grid lg:h-[calc(100dvh-13.5rem)] lg:min-h-[26rem] lg:grid-cols-[20rem_minmax(0,1fr)]">
        <div className={cn("min-h-0 overflow-y-auto lg:border-r lg:border-sand", activeId && "hidden lg:block")}>
          {list.data && list.error && (
            <p role="status" className="border-b border-sand bg-parchment px-4 py-2 text-xs text-ink/70">
              Couldn’t refresh. Trying again shortly.
            </p>
          )}
          {listBody}
        </div>
        <div className={cn("min-h-0", activeId ? "h-[calc(100dvh-7.25rem)] sm:h-[calc(100dvh-8.25rem)] lg:h-auto" : "hidden lg:block")}>
          {activeId ? (
            <ChatThread
              key={activeId}
              customerId={activeId}
              customer={list.data?.find((c) => c.partner.id === activeId)?.partner}
              draft={drafts[activeId] ?? ""}
              onDraft={(change) => setDrafts((prev) => ({ ...prev, [activeId]: change(prev[activeId] ?? "") }))}
              status={statuses[activeId] ?? IDLE}
              onStatus={(status) => setStatuses((prev) => ({ ...prev, [activeId]: status }))}
              onBack={closeConversation}
              onActivity={onActivity}
            />
          ) : (
            <div className="flex h-full items-center justify-center">
              <EmptyState icon={<MessagesSquare className="h-10 w-10" aria-hidden />} title="Select a conversation" description="Choose a customer on the left to read and reply." />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
