import { cn } from "@/lib/cn";

const unreadMessages = (n: number) => (n === 1 ? "1 unread message" : `${n} unread messages`);

/** `label` is the screen-reader text for the count (default: unread messages). */
export function UnreadBadge({ count, className, label = unreadMessages }: { count: number; className?: string; label?: (n: number) => string }) {
  if (count <= 0) return null;
  return (
    <span className={cn("inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-gold px-1.5 text-[11px] font-semibold text-ink-deep", className)}>
      <span aria-hidden>{count > 99 ? "99+" : count}</span>
      <span className="sr-only">{label(count)}</span>
    </span>
  );
}
