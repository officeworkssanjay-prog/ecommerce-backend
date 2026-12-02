"use client";

import { useCallback, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowRight, Eye } from "lucide-react";
import type { Product } from "@/lib/types";
import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { cn } from "@/lib/cn";
import { Modal } from "@/components/ui/Modal";
import { ErrorState, Skeleton } from "@/components/ui/States";
import { ProductPurchase } from "@/components/product/ProductPurchase";
import { useWishlist } from "./useWishlist";

/** The card's wishlist state for this product, so the heart in the popup and on the card always agree. */
export interface QuickViewWishlist {
  saved: boolean;
  busy: boolean;
  toggle: () => void;
}

interface DialogProps {
  slug: string;
  name: string;
  onClose: () => void;
  wishlist: QuickViewWishlist;
}

/** For cards shown without a wishlist heart: the popup keeps its own. */
function DialogWithOwnWishlist(props: Omit<DialogProps, "wishlist"> & { productId: string }) {
  const own = useWishlist();
  return <QuickViewDialog {...props} wishlist={{ saved: own.has(props.productId), busy: own.busyId === props.productId, toggle: () => own.toggle(props.productId) }} />;
}

/** Photos, options, quantity and add to cart for one product, without leaving the list. */
function QuickViewDialog({ slug, name, onClose, wishlist }: DialogProps) {
  const { data: product, loading, message, reload } = useApi(async () => (await api.get<Product>(`/storefront/products/${encodeURIComponent(slug)}`)).data, [slug]);
  const [shown, setShown] = useState(0);
  const images = product ? [...new Set([product.thumbImage, ...(product.imageGallery ?? []).map((g) => g.image)].filter(Boolean))] : [];
  const href = `/products/${slug}`;

  return (
    <Modal open onClose={onClose} title={product?.name ?? name} size="xl">
      {loading && !product ? (
        <div role="status" aria-busy className="grid gap-6 md:grid-cols-2">
          <span className="sr-only">Loading product…</span>
          <Skeleton className="aspect-[4/5] w-full rounded-md" />
          <div aria-hidden className="space-y-5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-9 w-36" />
            <Skeleton className="h-3 w-28" />
            <div className="flex items-center gap-4">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-10 w-28" />
            </div>
            <div className="flex gap-3">
              <Skeleton className="h-12 flex-1" />
              <Skeleton className="h-12 flex-1" />
              <Skeleton className="h-12 w-12" />
            </div>
            <Skeleton className="h-4 w-36" />
          </div>
        </div>
      ) : !product ? (
        <ErrorState message={message} onRetry={reload} />
      ) : (
        <div className="content-reveal grid gap-6 md:grid-cols-2">
          <div className="space-y-3">
            <div className="aspect-[4/5] overflow-hidden rounded-md bg-parchment">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={images[shown] ?? product.thumbImage} alt={product.name} className="h-full w-full object-cover" />
            </div>
            {images.length > 1 && (
              <ul className="flex gap-2 overflow-x-auto pb-1" aria-label="Photos">
                {images.map((src, i) => (
                  <li key={src} className="shrink-0">
                    <button
                      type="button"
                      onClick={() => setShown(i)}
                      aria-label={`Show photo ${i + 1} of ${images.length}`}
                      aria-pressed={shown === i}
                      className={cn("block h-16 w-14 overflow-hidden rounded border", shown === i ? "border-gold" : "border-sand opacity-70 hover:opacity-100")}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src} alt="" className="h-full w-full object-cover" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-5">
            <div className="space-y-2">
              {product.category?.name && <p className="text-[11px] font-medium uppercase tracking-[0.25em] text-gold-dark">{product.category.name}</p>}
              {product.shortDescription && <p className="text-sm leading-relaxed text-ink/70">{product.shortDescription}</p>}
            </div>
            <ProductPurchase
              product={product}
              wishlisted={wishlist.saved}
              wishlistBusy={wishlist.busy}
              onToggleWishlist={wishlist.toggle}
              inQuickView
              onAdded={onClose}
            />
            <Link href={href} onClick={onClose} className="inline-flex items-center gap-1.5 text-sm font-semibold text-gold-dark hover:underline">
              View full details <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </div>
      )}
    </Modal>
  );
}

/**
 * "Quick view" button for a product card. Opens the popup above everything (rendered at the end of
 * the page, so no card styling can clip or cover it).
 */
export function QuickViewButton({ product, className, wishlist }: { product: Pick<Product, "id" | "slug" | "name">; className?: string; wishlist?: QuickViewWishlist }) {
  const [open, setOpen] = useState(false);
  // Stable, so the dialog's focus handling does not restart on every render.
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`Quick view: ${product.name}`}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-2 text-xs font-semibold text-ink shadow-md transition hover:bg-gold hover:text-ink-deep",
          className
        )}
      >
        <Eye className="h-3.5 w-3.5" aria-hidden />
        Quick view
      </button>
      {open &&
        createPortal(
          wishlist ? (
            <QuickViewDialog slug={product.slug} name={product.name} onClose={close} wishlist={wishlist} />
          ) : (
            <DialogWithOwnWishlist slug={product.slug} name={product.name} productId={product.id} onClose={close} />
          ),
          document.body
        )}
    </>
  );
}
