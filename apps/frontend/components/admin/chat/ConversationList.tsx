import { MessagesSquare } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { SkeletonRegion } from "@/components/ui/Skeletons";
import { EmptyState, Skeleton } from "@/components/ui/States";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import type { AdminConversation } from "./types";
import { UnreadBadge } from "./UnreadBadge";

export function ConversationListSkeleton() {
  return (
    <SkeletonRegion label="Loading conversations…" className="divide-y divide-sand">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3">
          <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-4/5" />
          </div>
        </div>
      ))}
    </SkeletonRegion>
  );
}

function ConversationRow({ conversation, active, onSelect }: { conversation: AdminConversation; active: boolean; onSelect: () => void }) {
  const { partner, lastMessage } = conversation;
  // The open thread is being read right now, so it never shows as unread.
  const unread = active ? 0 : conversation.unseenCount;
  const fromCustomer = lastMessage.senderId === partner.id;
  return (
    <button
      type="button"
      onClick={onSelect}
      data-customer={partner.id}
      aria-current={active ? "true" : undefined}
      className={cn("flex w-full items-center gap-3 border-l-2 px-4 py-3 text-left transition-colors", active ? "border-gold bg-parchment/70" : "border-transparent hover:bg-cream")}
    >
      <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ink-deep text-sm font-semibold text-gold-light">
        {partner.name.slice(0, 1).toUpperCase()}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className={cn("truncate text-sm text-ink", unread > 0 ? "font-semibold" : "font-medium")}>{partner.name}</span>
          {!partner.status && <Badge className="shrink-0">Deactivated</Badge>}
        </span>
        <span className={cn("block truncate text-xs", unread > 0 ? "font-semibold text-ink" : "text-ink/60")}>
          {!fromCustomer && "Support: "}
          {lastMessage.message}
        </span>
        <span className="block text-[11px] text-ink/50">{formatDateTime(lastMessage.createdAt)}</span>
      </span>
      <UnreadBadge count={unread} />
    </button>
  );
}

interface Props {
  conversations: AdminConversation[];
  activeId: string | null;
  onSelect: (customerId: string) => void;
}

export function ConversationList({ conversations, activeId, onSelect }: Props) {
  if (conversations.length === 0) {
    return <EmptyState icon={<MessagesSquare className="h-10 w-10" aria-hidden />} title="No conversations yet" description="Messages customers send from the store chat appear here." />;
  }
  return (
    <ul className="divide-y divide-sand" aria-label="Conversations">
      {conversations.map((c) => (
        <li key={c.partner.id}>
          <ConversationRow conversation={c} active={c.partner.id === activeId} onSelect={() => onSelect(c.partner.id)} />
        </li>
      ))}
    </ul>
  );
}
