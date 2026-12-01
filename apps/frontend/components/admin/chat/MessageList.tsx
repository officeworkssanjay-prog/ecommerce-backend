"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { ArrowDown } from "lucide-react";
import { EmptyState } from "@/components/ui/States";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import type { ChatMessage } from "@/lib/types";

/** Distance from the bottom that still counts as "reading the latest messages". */
const NEAR_BOTTOM_PX = 60;

function Bubble({ message, fromCustomer }: { message: ChatMessage; fromCustomer: boolean }) {
  const details = [!fromCustomer && message.sender?.name, formatDateTime(message.createdAt), !fromCustomer && message.seen && "Seen"].filter(Boolean);
  return (
    <li className={cn("flex", fromCustomer ? "justify-start" : "justify-end")}>
      <div className={cn("max-w-[85%] rounded-2xl px-3.5 py-2 text-sm sm:max-w-[75%]", fromCustomer ? "rounded-bl-sm border border-sand bg-white text-ink" : "rounded-br-sm bg-gold text-ink-deep")}>
        <p className="whitespace-pre-wrap break-words">{message.message}</p>
        <p className={cn("mt-1 text-[10px]", fromCustomer ? "text-ink/50" : "text-ink-deep/70")}>{details.join(" · ")}</p>
      </div>
    </li>
  );
}

interface Props {
  customerId: string;
  messages: ChatMessage[];
  /** Last message when the admin scrolled up to read; null while following the newest. */
  leftAt: string | null;
  onLeftAt: (messageId: string | null) => void;
}

/** Follows new messages while the admin is at the bottom; otherwise polls never move the scroll position. */
export function MessageList({ customerId, messages, leftAt, onLeftAt }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const lastId = messages.at(-1)?.id;
  const following = leftAt === null;

  useLayoutEffect(() => {
    if (following && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [following, lastId]);

  // Stay at the bottom when the box shrinks (on-screen keyboard) or the text reflows (rotation).
  const hasMessages = messages.length > 0;
  useEffect(() => {
    const el = scroller.current;
    if (!following || !hasMessages || !el) return;
    const observer = new ResizeObserver(() => {
      el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [following, hasMessages]);

  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const { scrollHeight, scrollTop, clientHeight } = e.currentTarget;
    const atBottom = scrollHeight - scrollTop - clientHeight <= NEAR_BOTTOM_PX;
    onLeftAt(atBottom ? null : (leftAt ?? lastId ?? null));
  };

  if (messages.length === 0) {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto">
        <EmptyState title="No messages yet" description="Send the first message below." />
      </div>
    );
  }
  return (
    <div className="relative min-h-0 flex-1">
      <div ref={scroller} onScroll={onScroll} tabIndex={0} role="region" aria-label="Messages" className="h-full overflow-y-auto overscroll-contain bg-cream/60">
        <ul aria-live="polite" aria-label="Conversation" className="space-y-3 p-4">
          {messages.map((m) => (
            <Bubble key={m.id} message={m} fromCustomer={m.senderId === customerId} />
          ))}
        </ul>
      </div>
      {!following && (
        <button
          type="button"
          onClick={() => onLeftAt(null)}
          className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-ink-deep px-3 py-1.5 text-xs font-medium text-gold-light shadow-md"
        >
          <ArrowDown className="h-3.5 w-3.5" aria-hidden /> {leftAt === lastId ? "Jump to latest" : "New messages"}
        </button>
      )}
    </div>
  );
}
