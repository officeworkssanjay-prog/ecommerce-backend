"use client";

import type { Product } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/States";
import { PRODUCT_GRID_CLASS, ProductGridSkeleton } from "@/components/ui/Skeletons";
import { ProductCard } from "./ProductCard";
import type { useWishlist } from "./useWishlist";

type Wishlist = ReturnType<typeof useWishlist>;

export function ProductGrid({ products, wishlist }: { products: Product[]; wishlist: Wishlist }) {
  return (
    <ul className={PRODUCT_GRID_CLASS}>
      {products.map((p) => (
        <li key={p.id}>
          <ProductCard product={p} wishlisted={wishlist.has(p.id)} wishlistBusy={wishlist.busyId === p.id} onToggleWishlist={wishlist.toggle} />
        </li>
      ))}
    </ul>
  );
}

export function EmptyResults({ onReset, bestsellers, bestsellersLoading, wishlist }: { onReset: () => void; bestsellers: Product[]; bestsellersLoading?: boolean; wishlist: Wishlist }) {
  return (
    <div className="space-y-10 py-8">
      <div className="flex flex-col items-center gap-4 text-center">
        <h2 className="font-serif text-2xl text-ink">No pieces match these filters</h2>
        <p className="max-w-md text-sm text-ink/60">Try widening your price range or clearing a filter.</p>
        <Button onClick={onReset}>Reset filters</Button>
      </div>
      {bestsellersLoading && bestsellers.length === 0 && (
        <div className="space-y-5">
          <Skeleton className="mx-auto h-7 w-32" />
          <ProductGridSkeleton count={3} />
        </div>
      )}
      {bestsellers.length > 0 && (
        <section aria-labelledby="bestsellers-heading" className="space-y-5">
          <h3 id="bestsellers-heading" className="text-center font-serif text-xl text-ink">
            Bestsellers
          </h3>
          <ProductGrid products={bestsellers} wishlist={wishlist} />
        </section>
      )}
    </div>
  );
}
