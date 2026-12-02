import type { Brand, Category, FlashSale, Product, Slider } from "@/lib/types";

/** Response of GET /storefront/home */
export interface HomeData {
  sliders: Slider[];
  categories: Category[];
  flashSale: FlashSale | null;
  brands: Brand[];
  newArrivals: Product[];
  featuredProducts: Product[];
  bestSellers?: Product[];
  /** Approved 4–5 star reviews; `author` is already shortened ("Priya S."). */
  reviews?: HomeReview[];
  /** Latest published articles; `description` is cut to a short excerpt. */
  blogs?: HomeBlog[];
}

export interface HomeReview {
  id: string;
  rating: number;
  review: string;
  createdAt: string;
  author: string;
  avatar: string | null;
  product: { name: string; slug: string; thumbImage: string };
}

export interface HomeBlog {
  id: string;
  title: string;
  slug: string;
  image: string;
  description: string;
  createdAt: string;
  category: { name: string } | null;
}
