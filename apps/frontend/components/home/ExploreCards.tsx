import Link from "next/link";
import type { StoreContent } from "@ecommerce/shared-types";
import { cn } from "@/lib/cn";
import { SectionHeading, sectionWidth } from "./SectionHeading";

type Card = StoreContent["curated"]["items"][number];

interface Props {
  eyebrow: string;
  heading: string;
  cards: Card[];
}

function ExploreCard({ card, tall, className }: { card: Card; tall?: boolean; className?: string }) {
  const href = card.url || "/products";
  return (
    <article className={cn("group flex flex-col", className)}>
      <Link href={href} tabIndex={-1} aria-hidden className={cn("relative block overflow-hidden rounded-2xl bg-parchment", tall ? "min-h-[300px] flex-1" : "aspect-[16/9]")}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={card.image} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
        {card.tag && <span className="absolute left-4 top-4 rounded-full bg-gold px-3 py-1 text-[11px] font-bold text-ink-deep">{card.tag}</span>}
      </Link>
      <div className="pt-4">
        <h3 className="font-serif text-xl font-bold text-ink sm:text-2xl">{card.title}</h3>
        {card.text && <p className="mt-1 text-sm text-ink/60">{card.text}</p>}
        <Link href={href} className="mt-2 inline-block text-sm font-semibold text-gold-dark underline underline-offset-4 hover:text-gold">
          Explore<span className="sr-only"> {card.title}</span>
        </Link>
      </div>
    </article>
  );
}

/** One large card with the others stacked beside it. */
export function CuratedGrid({ eyebrow, heading, cards }: Props) {
  const [first, ...rest] = cards;
  if (!first) return null;
  return (
    <section className="bg-cream py-16 sm:py-20">
      <div className={sectionWidth}>
        <SectionHeading eyebrow={eyebrow} title={heading} linkHref="/products?sort=newest" linkLabel="View all" />
        <div className={cn("grid gap-6", rest.length > 0 && "lg:grid-cols-2")}>
          <ExploreCard card={first} tall />
          {rest.length > 0 && (
            <div className="grid gap-6">
              {rest.map((card, i) => (
                <ExploreCard key={i} card={card} />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function Occasions({ eyebrow, heading, cards }: Props) {
  if (cards.length === 0) return null;
  return (
    <section className="bg-white py-16 sm:py-20">
      <div className={sectionWidth}>
        <SectionHeading eyebrow={eyebrow} title={heading} linkHref="/products" linkLabel="View all" />
        <div className="grid gap-6 md:grid-cols-3">
          {cards.map((card, i) => (
            <ExploreCard key={i} card={card} />
          ))}
        </div>
      </div>
    </section>
  );
}
