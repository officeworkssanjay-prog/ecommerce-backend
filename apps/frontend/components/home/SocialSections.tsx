"use client";

import Link from "next/link";
import { Star } from "lucide-react";
import { useStore } from "@/context/StoreContext";
import { SectionHeading, sectionWidth } from "./SectionHeading";

export function BridalBanner() {
  const { image, badge, heading, button, buttonUrl, secondButton, secondUrl } = useStore().content.bridal;
  const [first, ...rest] = heading.split("\n");
  return (
    <section className="relative flex min-h-[520px] items-center overflow-hidden bg-ink-deep text-white lg:h-[680px]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {image && <img src={image} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />}
      <div className="absolute inset-0 bg-gradient-to-r from-ink-deep/90 via-ink-deep/50 to-transparent" />
      <div className={`${sectionWidth} relative z-10 w-full py-16`}>
        {badge && <span className="inline-block rounded-full border border-gold px-4 py-1.5 text-xs font-semibold tracking-wider text-gold">{badge}</span>}
        <h2 className="mt-6 font-serif text-4xl font-bold leading-tight sm:text-6xl">
          {first}
          {rest.map((text, i) => (
            <span key={i} className="block text-gold">
              {text}
            </span>
          ))}
        </h2>
        <div className="mt-8 flex flex-wrap gap-4">
          {button && (
            <Link href={buttonUrl || "/products"} className="rounded-md bg-gold px-8 py-3.5 text-sm font-bold text-ink-deep transition-colors hover:bg-gold-light">
              {button}
            </Link>
          )}
          {secondButton && (
            <Link href={secondUrl || "/contact"} className="rounded-md border border-white/70 px-8 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-white/10">
              {secondButton}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

export function Testimonials({ eyebrow, heading }: { eyebrow: string; heading: string }) {
  const testimonials = useStore().content.testimonials.items;
  if (testimonials.length === 0) return null;
  return (
    <section className="bg-white py-16 sm:py-20">
      <div className={sectionWidth}>
        <SectionHeading eyebrow={eyebrow} title={heading} centered />
        <div className="grid gap-6 md:grid-cols-3">
          {testimonials.map((t, i) => (
            <figure key={i} className="flex flex-col rounded-2xl border border-sand p-7">
              <div role="img" aria-label="5 out of 5 stars" className="flex gap-1">
                {Array.from({ length: 5 }, (_, i) => (
                  <Star key={i} className="h-4 w-4 fill-gold text-gold" aria-hidden />
                ))}
              </div>
              <blockquote className="mt-4 flex-1 font-serif text-base italic leading-relaxed text-ink">&ldquo;{t.quote}&rdquo;</blockquote>
              <figcaption className="mt-6 flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {t.avatar && <img src={t.avatar} alt="" loading="lazy" className="h-11 w-11 rounded-full object-cover" />}
                <div>
                  <p className="text-sm font-bold text-ink">{t.name}</p>
                  <p className="text-xs text-ink/60">{t.city}</p>
                </div>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Photos the admin chose; they open the store's Instagram page when one is set. */
export function InstagramStrip() {
  const { eyebrow, heading, items } = useStore().content.instagram;
  const href = useStore().contact.instagramUrl;
  if (items.length === 0) return null;
  return (
    <section className="bg-cream py-16 sm:py-20">
      <div className={sectionWidth}>
        <SectionHeading eyebrow={eyebrow} title={heading} centered />
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {items.map(({ image }, i) => {
            // eslint-disable-next-line @next/next/no-img-element
            const photo = <img src={image} alt={`Customer moment ${i + 1}`} loading="lazy" className="h-full w-full object-cover" />;
            return (
              <li key={i} className="aspect-square overflow-hidden rounded-2xl bg-parchment">
                {href ? (
                  <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`Open Instagram, photo ${i + 1}`} className="block h-full">
                    {photo}
                  </a>
                ) : (
                  photo
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
