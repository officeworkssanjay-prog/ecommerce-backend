"use client";

import { Fragment } from "react";
import type { ReactNode } from "react";
import type { StoreContent } from "@ecommerce/shared-types";
import { useStore } from "@/context/StoreContext";
import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { ErrorState } from "@/components/ui/States";
import { HomeSkeleton } from "@/components/ui/Skeletons";
import { HeroCarousel } from "@/components/home/HeroCarousel";
import { TrustStrip } from "@/components/home/TrustStrip";
import { CategoryGrid } from "@/components/home/CategoryGrid";
import { CuratedGrid, Occasions } from "@/components/home/ExploreCards";
import { MostLoved } from "@/components/home/MostLoved";
import { FestiveSale } from "@/components/home/FestiveSale";
import { BrandStory } from "@/components/home/BrandStory";
import { BridalBanner, InstagramStrip, Testimonials } from "@/components/home/SocialSections";
import { BrandStrip, CustomerReviews, JournalPreview, ShopByPrice } from "@/components/home/DiscoverSections";
import { PromoBanner } from "@/components/PromoBanner";
import type { HomeData } from "@/components/home/types";

type Section = StoreContent["home"]["items"][number];

export default function HomePage() {
  const { content } = useStore();
  const { data, loading, message, reload } = useApi(async () => (await api.get<HomeData>("/storefront/home")).data);
  const sections = content.home.items.filter((s) => s.show);

  const render: Record<Section["id"], (section: Section, home: HomeData) => ReactNode> = {
    hero: (_, home) => <HeroCarousel sliders={home.sliders} />,
    trust: () => <TrustStrip />,
    categories: (s, home) => <CategoryGrid categories={home.categories} eyebrow={s.eyebrow} heading={s.heading} />,
    banner: () => <PromoBanner slot="homepage_banner_section_one" />,
    curated: (s) => <CuratedGrid cards={content.curated.items} eyebrow={s.eyebrow} heading={s.heading} />,
    arrivals: (s, home) => <MostLoved products={home.newArrivals} eyebrow={s.eyebrow} heading={s.heading} linkHref="/products?sort=newest" background="white" />,
    occasions: (s) => <Occasions cards={content.occasions.items} eyebrow={s.eyebrow} heading={s.heading} />,
    prices: (s) => <ShopByPrice eyebrow={s.eyebrow} heading={s.heading} />,
    loved: (s, home) => <MostLoved products={home.bestSellers?.length ? home.bestSellers : home.featuredProducts} eyebrow={s.eyebrow} heading={s.heading} />,
    sale: (s, home) => <FestiveSale flashSale={home.flashSale} eyebrow={s.eyebrow} heading={s.heading} />,
    story: () => <BrandStory />,
    brands: (s, home) => <BrandStrip brands={home.brands} eyebrow={s.eyebrow} heading={s.heading} />,
    bridal: () => <BridalBanner />,
    reviews: (s, home) => <CustomerReviews reviews={home.reviews ?? []} eyebrow={s.eyebrow} heading={s.heading} />,
    testimonials: (s) => <Testimonials eyebrow={s.eyebrow} heading={s.heading} />,
    journal: (s, home) => <JournalPreview blogs={home.blogs ?? []} eyebrow={s.eyebrow} heading={s.heading} />,
    instagram: () => <InstagramStrip />,
  };

  return (
    <div className="bg-cream font-sans text-ink selection:bg-gold/30 selection:text-ink">
      {loading && !data ? (
        <HomeSkeleton />
      ) : !data ? (
        <ErrorState message={message} onRetry={reload} />
      ) : (
        <div className="content-reveal">{sections.map((s) => <Fragment key={s.id}>{render[s.id](s, data)}</Fragment>)}</div>
      )}
    </div>
  );
}
