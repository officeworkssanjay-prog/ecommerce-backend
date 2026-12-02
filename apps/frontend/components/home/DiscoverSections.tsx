"use client";

import Link from "next/link";
import { ArrowRight, Calendar, IndianRupee } from "lucide-react";
import type { Brand } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { useStore } from "@/context/StoreContext";
import { StarRating } from "@/components/catalog/StarRating";
import { SectionHeading, sectionWidth } from "./SectionHeading";
import type { HomeBlog, HomeReview } from "./types";

interface Heading {
  eyebrow: string;
  heading: string;
}

/** Product list link for a price card; an empty bound means "no limit". */
function priceHref(min: string, max: string) {
  const q = new URLSearchParams();
  if (min) q.set("minPrice", min);
  if (max) q.set("maxPrice", max);
  return `/products?${q.toString()}`;
}

/** "Shop by budget": cards the admin sets under Store content → Home page → Shop by price. */
export function ShopByPrice({ eyebrow, heading }: Heading) {
  const cards = useStore().content.prices.items;
  if (cards.length === 0) return null;
  return (
    <section className="bg-cream py-16 sm:py-20">
      <div className={sectionWidth}>
        <SectionHeading eyebrow={eyebrow} title={heading} linkHref="/products" linkLabel="View all" />
        <ul className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
          {cards.map((c) => (
            <li key={`${c.min}-${c.max}-${c.title}`}>
              <Link
                href={priceHref(c.min, c.max)}
                className="group flex h-full flex-col justify-between gap-6 rounded-2xl border border-sand bg-white p-5 transition-colors hover:border-gold hover:bg-parchment/50 sm:p-6"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-parchment text-gold-dark transition-colors group-hover:bg-gold group-hover:text-ink-deep">
                  <IndianRupee className="h-5 w-5" aria-hidden />
                </span>
                <span>
                  <span className="block font-serif text-lg font-bold text-ink sm:text-xl">{c.title}</span>
                  {c.text && <span className="mt-1 block text-xs text-ink/60 sm:text-sm">{c.text}</span>}
                  <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-gold-dark">
                    Shop now <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" aria-hidden />
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Featured brands (Admin → Brands → Featured), each opening its products. */
export function BrandStrip({ brands, eyebrow, heading }: Heading & { brands: Brand[] }) {
  if (brands.length === 0) return null;
  return (
    <section className="bg-white py-14 sm:py-16">
      <div className={sectionWidth}>
        <SectionHeading eyebrow={eyebrow} title={heading} centered />
        <ul className="flex flex-wrap justify-center gap-4 sm:gap-6">
          {brands.map((b) => (
            <li key={b.id}>
              <Link
                href={`/products?brand=${encodeURIComponent(b.slug)}`}
                className="flex h-24 w-36 items-center justify-center rounded-2xl border border-sand bg-cream p-4 transition-colors hover:border-gold sm:h-28 sm:w-44"
              >
                {b.logo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={b.logo} alt={b.name} loading="lazy" className="max-h-full max-w-full object-contain" />
                ) : (
                  <span className="text-center font-serif text-lg font-bold text-ink">{b.name}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Real, approved customer reviews (4–5 stars) with the piece they bought. Hidden until there are some. */
export function CustomerReviews({ reviews, eyebrow, heading }: Heading & { reviews: HomeReview[] }) {
  if (reviews.length === 0) return null;
  return (
    <section className="bg-cream py-16 sm:py-20">
      <div className={sectionWidth}>
        <SectionHeading eyebrow={eyebrow} title={heading} centered />
        <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {reviews.slice(0, 6).map((r) => (
            <li key={r.id}>
              <figure className="flex h-full flex-col rounded-2xl border border-sand bg-white p-6">
                <StarRating value={r.rating} />
                <blockquote className="mt-4 line-clamp-5 flex-1 text-sm leading-relaxed text-ink/80">&ldquo;{r.review}&rdquo;</blockquote>
                <figcaption className="mt-6 flex items-center gap-3 border-t border-sand pt-4">
                  <Link href={`/products/${r.product.slug}`} className="h-12 w-12 shrink-0 overflow-hidden rounded-md bg-parchment" tabIndex={-1} aria-hidden>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={r.product.thumbImage} alt="" loading="lazy" className="h-full w-full object-cover" />
                  </Link>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-ink">{r.author}</p>
                    <Link href={`/products/${r.product.slug}`} className="block truncate text-xs text-gold-dark hover:underline">
                      Bought {r.product.name}
                    </Link>
                  </div>
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** The three latest journal articles. Hidden until something is published. */
export function JournalPreview({ blogs, eyebrow, heading }: Heading & { blogs: HomeBlog[] }) {
  if (blogs.length === 0) return null;
  return (
    <section className="bg-white py-16 sm:py-20">
      <div className={sectionWidth}>
        <SectionHeading eyebrow={eyebrow} title={heading} linkHref="/blogs" linkLabel="All articles" />
        <ul className="grid gap-6 md:grid-cols-3">
          {blogs.slice(0, 3).map((b) => (
            <li key={b.id}>
              <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-sand bg-cream">
                <Link href={`/blogs/${b.slug}`} tabIndex={-1} aria-hidden className="relative block aspect-[16/10] overflow-hidden bg-parchment">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={b.image} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                  {b.category?.name && (
                    <span className="absolute left-3 top-3 rounded-lg bg-black/60 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-gold-light">{b.category.name}</span>
                  )}
                </Link>
                <div className="flex flex-1 flex-col gap-2 p-5">
                  <p className="flex items-center gap-1 text-[11px] text-ink/50">
                    <Calendar className="h-3.5 w-3.5" aria-hidden /> {formatDate(b.createdAt)}
                  </p>
                  <h3 className="line-clamp-2 font-serif text-lg font-bold leading-snug text-ink">
                    <Link href={`/blogs/${b.slug}`} className="hover:text-gold-dark">
                      {b.title}
                    </Link>
                  </h3>
                  <p className="line-clamp-2 text-xs leading-relaxed text-ink/65">{b.description}</p>
                </div>
              </article>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
