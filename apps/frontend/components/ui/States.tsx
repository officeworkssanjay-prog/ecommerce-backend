import type { ReactNode } from "react";
import { AlertTriangle, Inbox, Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "./Button";

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("h-5 w-5 animate-spin text-gold-dark", className)} aria-label="Loading" />;
}

/** One placeholder block with the site-wide shimmer (globals.css). Page-shaped placeholders are in Skeletons.tsx. */
export function Skeleton({ className = "" }: { className?: string }) {
  // `cn` does not merge Tailwind classes, so a default is only added when the caller did not set its own.
  const has = (prefix: string) => className.split(" ").some((c) => c.startsWith(prefix));
  // Translucent white blocks sit on dark sections: they get a fainter highlight.
  const onDark = className.split(" ").some((c) => c.startsWith("bg-white/"));
  return <span aria-hidden className={cn("skeleton block", onDark && "skeleton-dark", !has("rounded") && "rounded-md", !has("bg-") && "bg-sand/70", className)} />;
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <div className="text-gold-dark">{icon ?? <Inbox className="h-10 w-10" aria-hidden />}</div>
      <h3 className="font-serif text-xl text-ink">{title}</h3>
      {description && <p className="max-w-md text-sm text-ink/60">{description}</p>}
      {action}
    </div>
  );
}

/** Shown when a request fails. Never substitute fake data: tell the user and let them retry. */
export function ErrorState({ message, onRetry }: { message?: string | null; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <AlertTriangle className="h-10 w-10 text-danger" aria-hidden />
      <h3 className="font-serif text-xl text-ink">We couldn’t load this</h3>
      <p className="max-w-md text-sm text-ink/60">{message || "Something went wrong. Please try again."}</p>
      {onRetry && (
        <Button variant="outline" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
