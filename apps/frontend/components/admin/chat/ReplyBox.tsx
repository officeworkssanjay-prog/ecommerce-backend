"use client";

import { Send } from "lucide-react";
import { ChatSendSchema } from "@ecommerce/shared-types";
import { Button } from "@/components/ui/Button";
import { FormError } from "@/components/ui/Field";
import { ApiError, api, errorMessage } from "@/lib/api";
import type { ChatMessage } from "@/lib/types";

interface Props {
  customerId: string;
  customerName: string;
  draft: string;
  onDraft: (value: string) => void;
  /** `text` is the draft as it was when sending started. */
  onSent: (message: ChatMessage, text: string) => void;
  /** Kept by the inbox, so it survives switching to another customer while a reply is being sent. */
  status: SendStatus;
  onStatus: (status: SendStatus) => void;
}

export interface SendStatus {
  sending: boolean;
  error: string | null;
}

export function ReplyBox({ customerId, customerName, draft, onDraft, onSent, status: { sending, error }, onStatus }: Props) {

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending || !draft.trim()) return;
    const parsed = ChatSendSchema.safeParse({ receiverId: customerId, message: draft });
    if (!parsed.success) return onStatus({ sending: false, error: parsed.error.issues[0]?.message ?? "Invalid message" });
    onStatus({ sending: true, error: null });
    try {
      const res = await api.post<ChatMessage>("/chat/send", parsed.data);
      onSent(res.data, draft);
      onStatus({ sending: false, error: null });
    } catch (err) {
      onStatus({ sending: false, error: err instanceof ApiError && err.status === 429 ? "You are sending messages too quickly. Please slow down." : errorMessage(err) });
    }
  };

  return (
    <form onSubmit={send} className="shrink-0 space-y-2 border-t border-sand bg-white p-3">
      <FormError message={error} />
      <div className="flex items-end gap-2">
        <label htmlFor="chat-reply" className="sr-only">
          Reply to {customerName}
        </label>
        <textarea
          id="chat-reply"
          value={draft}
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          rows={2}
          maxLength={2000}
          placeholder="Type your reply…"
          className="min-w-0 flex-1 resize-none rounded-md border border-sand bg-cream px-3 py-2 text-sm text-ink focus:border-gold focus:outline-none"
        />
        <Button type="submit" loading={sending} disabled={!draft.trim()} aria-label="Send reply">
          <Send className="h-4 w-4" aria-hidden />
        </Button>
      </div>
      <p className="hidden text-[11px] text-ink/50 sm:block">Enter to send, Shift + Enter for a new line.</p>
    </form>
  );
}
