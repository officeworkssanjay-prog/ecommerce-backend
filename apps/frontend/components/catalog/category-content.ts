import type { StoreContent } from "@ecommerce/shared-types";
import type { Category } from "@/lib/types";

export interface CategoryContent {
  eyebrow: string;
  title: string;
  tagline: string;
  image: string;
}

/** Banner of the product list: the category's own texts, or those of the sale / all-products page. */
export function getCategoryContent(opts: { category: string; record?: Category; sale: boolean; search: string; content: StoreContent }): CategoryContent {
  const { catalogAll, catalogSale } = opts.content;
  if (opts.search) return { eyebrow: "SEARCH", title: `Results for “${opts.search}”`, tagline: "", image: catalogAll.image };
  if (opts.category) {
    const c = opts.record;
    const name = c?.name ?? opts.category;
    return { eyebrow: c?.eyebrow || name.toUpperCase(), title: c?.heading || name, tagline: c?.tagline ?? "", image: c?.banner || c?.icon || catalogAll.image };
  }
  return opts.sale ? catalogSale : catalogAll;
}
