"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { ChatSkeleton } from "@/components/ui/Skeletons";
import { ErrorState } from "@/components/ui/States";
import { api } from "@/lib/api";
import type { ChatMessage } from "@/lib/types";
import { MessageList } from "./MessageList";
import { ReplyBox } from "./ReplyBox";
import type { SendStatus } from "./ReplyBox";
import type { AdminThread, ChatCustomer } from "./types";
import { usePoll } from "./usePoll";

const POLL_MS = 10_000;

interface Props {
  customerId: string;
  /** Known from the conversation list, so the header shows before the thread has loaded. */
  customer?: ChatCustomer;
  draft: string;
  onDraft: (change: (current: string) => string) => void;
  status: SendStatus;
  onStatus: (status: SendStatus) => void;
  onBack: () => void;
  /** Messages were read, arrived or were sent. */
  onActivity: () => void;
}

/** One customer's thread; remounted (key) per customer. Loading it marks the customer's messages as read. */
export function ChatThread({ customerId, customer, draft, onDraft, status, onStatus, onBack, onActivity }: Props) {
  const back = useRef<HTMLButtonElement>(null);
  // On small screens the list is hidden now, so focus moves into the thread (the button is not shown on large ones).
  useEffect(() => {
    if (back.current?.offsetParent) back.current.focus();
  }, []);

  const { data, error, retry, update } = usePoll<AdminThread>(async () => {
    const res = await api.get<ChatMessage[]>(`/chat/messages/${encodeURIComponent(customerId)}`);
    return { messages: res.data, partner: (res as typeof res & { partner: ChatCustomer }).partner };
  }, POLL_MS);
  const [leftAt, setLeftAt] = useState<string | null>(null);
  const partner = data?.partner ?? customer;

  const loaded = data !== null;
  const lastId = data?.messages.at(-1)?.id;
  const reportActivity = useEffectEvent(onActivity);
  useEffect(() => {
    if (loaded) reportActivity();
  }, [loaded, lastId]);

  const onSent = (message: ChatMessage, text: string) => {
    onDraft((current) => (current === text ? "" : current)); // keep anything typed while it was sending
    update((thread) => (thread.messages.some((m) => m.id === message.id) ? thread : { ...thread, messages: [...thread.messages, message] }));
    setLeftAt(null); // show the reply even when scrolled up
  };

  let body;
  if (data) {
    body = (
      <>
        {error && (
          <p role="status" className="shrink-0 border-b border-sand bg-parchment px-4 py-2 text-xs text-ink/70">
            Couldn’t refresh this conversation. Trying again shortly.
          </p>
        )}
        <MessageList customerId={customerId} messages={data.messages} leftAt={leftAt} onLeftAt={setLeftAt} />
        {data.partner.status ? (
          <ReplyBox customerId={customerId} customerName={data.partner.name} draft={draft} onDraft={(value) => onDraft(() => value)} onSent={onSent} status={status} onStatus={onStatus} />
        ) : (
          <p className="shrink-0 border-t border-sand bg-parchment/60 px-4 py-3 text-sm text-ink/70">This account is deactivated. You can read the conversation but not reply.</p>
        )}
      </>
    );
  } else if (error) {
    body = <ErrorState message={error.isNotFound ? "This customer account no longer exists." : error.message} onRetry={retry} />;
  } else {
    body = <ChatSkeleton label="Loading messages…" />;
  }

  return (
    <section aria-label={partner ? `Chat with ${partner.name}` : "Chat"} className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-sand px-4 py-3">
        <button ref={back} type="button" onClick={onBack} aria-label="Back to conversations" className="rounded p-1.5 text-ink hover:bg-parchment lg:hidden">
          <ArrowLeft className="h-5 w-5" aria-hidden />
        </button>
        <div className="min-w-0">
          <h2 className="truncate font-serif text-lg leading-tight text-ink">{partner?.name ?? "Customer"}</h2>
          {partner && <p className="truncate text-xs text-ink/55">{partner.email}</p>}
        </div>
        {partner && !partner.status && <Badge className="ml-auto shrink-0">Deactivated</Badge>}
      </div>
      {body}
    </section>
  );
}
