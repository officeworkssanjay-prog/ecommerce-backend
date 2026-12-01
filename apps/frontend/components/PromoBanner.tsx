"use client";

import Link from "next/link";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { Advertisement } from "@/lib/types";
import { useApi } from "@/lib/useApi";

/** Banner the admin uploaded for this slot (Admin → Banners). Nothing is shown while the slot is empty. */
export function PromoBanner({ slot, className }: { slot: string; className?: string }) {
  const { data } = useApi(async () => (await api.get<Advertisement[]>("/storefront/advertisements")).data);
  const ad = data?.find((a) => a.key === slot)?.value;
  if (!ad?.banner) return null;

  const external = /^https?:\/\//i.test(ad.url ?? "");
  // eslint-disable-next-line @next/next/no-img-element
  const image = <img src={ad.banner} alt={ad.url ? "See this offer" : "Special offer"} loading="lazy" className="w-full rounded-2xl object-cover" />;
  return (
    <section aria-label="Promotion" className={cn("mx-auto max-w-[1340px] px-4 py-10 sm:px-6 lg:px-8", className)}>
      {!ad.url ? (
        image
      ) : external ? (
        <a href={ad.url} target="_blank" rel="noopener noreferrer" className="block">
          {image}
        </a>
      ) : (
        <Link href={ad.url} className="block">
          {image}
        </Link>
      )}
    </section>
  );
}
