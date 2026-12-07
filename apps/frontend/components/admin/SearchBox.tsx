"use client";

import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Search field for admin lists. Reports the text once typing pauses. `defaultValue` only fills the field
 * (the caller already searches for it), so it does not report a search by itself.
 */
export function SearchBox({ label, onSearch, className, defaultValue }: { label: string; onSearch: (q: string) => void; className?: string; defaultValue?: string }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    if (text === null) return; // nothing typed yet
    const timer = setTimeout(() => onSearch(text.trim()), 300);
    return () => clearTimeout(timer);
    // `onSearch` may be an inline closure; only new text starts a search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  return (
    <div className={cn("relative w-full sm:w-72", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/45" aria-hidden />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        maxLength={100}
        value={text ?? defaultValue ?? ""}
        onChange={(e) => setText(e.target.value)}
        className="h-10 w-full rounded-md border border-sand bg-white pl-9 pr-3 text-sm text-ink placeholder:text-ink/40 focus:border-gold focus:outline-none"
      />
    </div>
  );
}
