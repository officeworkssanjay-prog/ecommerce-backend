"use client";

import { Gem, RotateCcw, ShieldCheck, Truck } from "lucide-react";
import { useStore } from "@/context/StoreContext";
import { cn } from "@/lib/cn";
import { sectionWidth } from "./SectionHeading";

const ICONS = [Truck, RotateCcw, Gem, ShieldCheck];

export function TrustStrip() {
  const { content, fill } = useStore();
  // Points that mention free shipping are left out while there is none.
  const points = content.trust.items.flatMap((p, i) => {
    const title = fill(p.title);
    const text = fill(p.text);
    return title === null || text === null ? [] : [{ icon: ICONS[i % ICONS.length], title, text }];
  });
  if (points.length === 0) return null;
  return (
    <section aria-label="Why shop with us" className="border-b border-sand bg-cream">
      <ul className={cn(sectionWidth, "grid grid-cols-2 gap-6 py-8 lg:grid-cols-4")}>
        {points.map(({ icon: Icon, title, text }) => (
          <li key={title + text} className="flex items-center gap-3 lg:justify-center">
            <Icon className="h-7 w-7 shrink-0 text-gold" aria-hidden />
            <div>
              <p className="text-sm font-bold text-ink">{title}</p>
              <p className="text-xs text-ink/60">{text}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
