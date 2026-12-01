"use client";

import { useState } from "react";
import { useStore } from "@/context/StoreContext";
import { cn } from "@/lib/cn";
import { SizeGuideModal } from "./SizeGuideModal";

interface Props {
  selected: string;
  onSelect: (size: string) => void;
}

/** Cream strip shown on the category chosen for the size guide. Clicking the active size clears it. */
export function SizeStrip({ selected, onSelect }: Props) {
  const [guide, setGuide] = useState(false);
  const { sizes } = useStore().content;
  return (
    <div className="bg-cream">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-3 px-4 py-4 sm:px-6 lg:px-8">
        <p id="size-strip-label" className="text-sm font-semibold text-ink">
          {sizes.heading || "Size"}
        </p>
        <div role="group" aria-labelledby="size-strip-label" className="flex flex-wrap gap-2">
          {sizes.items.map(({ size: s }) => (
            <button
              key={s}
              type="button"
              aria-pressed={selected === s}
              onClick={() => onSelect(selected === s ? "" : s)}
              className={cn(
                "h-9 min-w-12 rounded-full border px-4 text-sm transition-colors",
                selected === s ? "border-gold bg-gold text-ink-deep" : "border-sand bg-white text-ink hover:border-gold"
              )}
            >
              {s}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setGuide(true)} className="text-sm font-medium text-gold-dark underline-offset-4 hover:underline">
          Size Guide ↗
        </button>
      </div>
      <SizeGuideModal open={guide} onClose={() => setGuide(false)} />
    </div>
  );
}
