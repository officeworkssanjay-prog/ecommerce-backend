import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Skeleton } from "./States";

/** Placeholders shaped like the storefront pages they stand in for. Admin ones live in components/admin/AdminSkeletons. */

const times = (n: number, render: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => render(i));

/** Announces loading once to screen readers; the shapes inside are decorative. */
export function SkeletonRegion({ label = "Loading…", className, children }: { label?: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-busy className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

const container = "mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8";
const dark = "bg-white/10";

/** Any page without a more specific skeleton. */
export function PageSkeleton() {
  return (
    <SkeletonRegion className={cn(container, "flex-1 space-y-8 py-10")}>
      <div className="space-y-3">
        <Skeleton className="h-9 w-64 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-56 w-full" />
      <div className="space-y-3">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="h-4 w-3/4" />
      </div>
    </SkeletonRegion>
  );
}

export function ProductCardSkeleton() {
  return (
    <div aria-hidden className="space-y-3">
      <Skeleton className="aspect-[4/5] w-full rounded-none" />
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="h-5 w-1/3" />
      <Skeleton className="h-11 w-full" />
    </div>
  );
}

export const PRODUCT_GRID_CLASS = "grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-3 lg:gap-x-6";

export function ProductGridSkeleton({ count = 6, className }: { count?: number; className?: string }) {
  return (
    <SkeletonRegion label="Loading products…" className={cn(PRODUCT_GRID_CLASS, className)}>
      {times(count, (i) => (
        <ProductCardSkeleton key={i} />
      ))}
    </SkeletonRegion>
  );
}

export function SubCategoryChipsSkeleton() {
  return (
    <div aria-hidden className="bg-white">
      <div className="mx-auto flex max-w-7xl gap-3 overflow-hidden px-4 py-4 sm:px-6 lg:px-8">
        {times(5, (i) => (
          <Skeleton key={i} className="h-[38px] w-28 shrink-0 rounded-full" />
        ))}
      </div>
    </div>
  );
}

/** Banner, filters and grid of the catalogue page. */
export function ProductsPageSkeleton() {
  return (
    <SkeletonRegion label="Loading jewellery…">
      <div className={cn(container, "py-4")}>
        <Skeleton className="h-4 w-32" />
      </div>
      <div className="bg-ink-deep">
        <div className={cn(container, "flex min-h-64 flex-col justify-center gap-4 py-12 sm:min-h-[340px]")}>
          <Skeleton className={cn("h-3 w-32", dark)} />
          <Skeleton className={cn("h-11 w-80 max-w-full", dark)} />
          <Skeleton className={cn("h-4 w-64 max-w-full", dark)} />
        </div>
      </div>
      <div className={cn(container, "py-8")}>
        <div className="mb-6 flex items-center justify-between gap-4">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-10 w-40" />
        </div>
        <div className="grid gap-8 lg:grid-cols-[260px_1fr]">
          <div className="hidden space-y-4 lg:block">
            {times(4, (i) => (
              <Skeleton key={i} className="h-28 w-full" />
            ))}
          </div>
          <div className={PRODUCT_GRID_CLASS}>
            {times(6, (i) => (
              <ProductCardSkeleton key={i} />
            ))}
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

export function ProductDetailSkeleton() {
  return (
    <SkeletonRegion label="Loading product…" className={cn(container, "space-y-6 py-6")}>
      <Skeleton className="h-4 w-64 max-w-full" />
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-2 lg:gap-14">
        {/* One photo, like a product without extra photos: the page can't know how many there are yet. */}
        <Skeleton className="aspect-[4/5] w-full rounded-none" />
        <div>
          <Skeleton className="mt-2 h-3 w-24" />
          <Skeleton className="mt-4 h-10 w-4/5" />
          <Skeleton className="mt-3 h-4 w-full" />
          <Skeleton className="mt-8 h-8 w-32" />
          <Skeleton className="mt-2 h-3 w-28" />
          <div className="mt-6 flex items-center gap-4">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-9 w-28" />
          </div>
          <div className="mt-6 flex gap-3">
            <Skeleton className="h-12 flex-1" />
            <Skeleton className="h-12 flex-1" />
            <Skeleton className="h-12 w-12 shrink-0" />
          </div>
          <Skeleton className="mt-8 h-4 w-32" />
          <div className="mt-3 flex gap-2">
            <Skeleton className="h-10 flex-1" />
            <Skeleton className="h-10 w-24" />
          </div>
          <div className="mt-6 grid grid-cols-3 gap-3">
            {times(3, (i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
          <div className="mt-6 divide-y divide-sand border-t border-sand">
            {times(3, (i) => (
              <div key={i} className="flex items-center justify-between py-5">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-4 w-4" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/** Hero, trust strip, category circles and a product row. */
export function HomeSkeleton() {
  return (
    <SkeletonRegion label="Loading the collection…">
      <div className="flex min-h-[560px] items-center bg-ink-deep sm:min-h-[680px] lg:h-[760px]">
        <div className="mx-auto w-full max-w-[1340px] px-14 sm:px-20">
          <div className="max-w-2xl space-y-6">
            <Skeleton className={cn("h-8 w-44 rounded-full", dark)} />
            <Skeleton className={cn("h-14 w-full", dark)} />
            <Skeleton className={cn("h-14 w-3/4", dark)} />
            <Skeleton className={cn("h-5 w-2/3", dark)} />
            <div className="flex gap-4 pt-2">
              <Skeleton className={cn("h-12 w-36", dark)} />
              <Skeleton className={cn("h-12 w-44", dark)} />
            </div>
          </div>
        </div>
      </div>
      <div className="border-b border-sand bg-cream">
        <div className={cn(container, "grid grid-cols-2 gap-6 py-8 lg:grid-cols-4")}>
          {times(4, (i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      </div>
      <div className="bg-white py-16 sm:py-20">
        <div className={container}>
          <Skeleton className="h-9 w-64 max-w-full" />
          <div className="mt-8 grid grid-cols-4 gap-4 sm:gap-6 lg:grid-cols-8">
            {times(8, (i) => (
              <div key={i} className="flex flex-col items-center gap-3">
                <Skeleton className="aspect-square w-full max-w-[120px] rounded-full" />
                <Skeleton className="h-3 w-2/3" />
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className={cn(container, "grid grid-cols-2 gap-4 py-16 lg:grid-cols-4 lg:gap-6")}>
        {times(4, (i) => (
          <ProductCardSkeleton key={i} />
        ))}
      </div>
    </SkeletonRegion>
  );
}

export function FlashSaleSkeleton() {
  return (
    <SkeletonRegion label="Loading flash sale…" className={cn(container, "space-y-12 py-10")}>
      <Skeleton className="h-64 w-full rounded-3xl" />
      <div className="space-y-6">
        <Skeleton className="h-8 w-64 max-w-full" />
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {times(4, (i) => (
            <ProductCardSkeleton key={i} />
          ))}
        </div>
      </div>
    </SkeletonRegion>
  );
}

function BlogCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-3xl border border-sand bg-white">
      <Skeleton className="aspect-[16/10] w-full rounded-none" />
      <div className="space-y-3 p-6">
        <Skeleton className="h-3 w-1/2" />
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-2/3" />
      </div>
    </div>
  );
}

export function BlogCardsSkeleton() {
  return (
    <SkeletonRegion label="Loading articles…" className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
      {times(6, (i) => (
        <BlogCardSkeleton key={i} />
      ))}
    </SkeletonRegion>
  );
}

/** Category pills and cards of the journal. */
export function BlogListSkeleton() {
  return (
    <div className="space-y-10">
      <div className="flex flex-wrap gap-2">
        {times(4, (i) => (
          <Skeleton key={i} className="h-8 w-28 rounded-xl" />
        ))}
      </div>
      <BlogCardsSkeleton />
    </div>
  );
}

export function BlogsPageSkeleton() {
  return (
    <div className={cn(container, "space-y-10 py-10")}>
      <Skeleton className="h-52 w-full rounded-3xl" />
      <BlogListSkeleton />
    </div>
  );
}

export function ArticleSkeleton() {
  return (
    <SkeletonRegion label="Loading article…" className="mx-auto w-full max-w-4xl space-y-10 px-4 py-10 sm:px-6 lg:px-8">
      <Skeleton className="h-4 w-36" />
      <div className="space-y-4">
        <Skeleton className="h-6 w-28 rounded-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-4 w-56" />
      </div>
      <Skeleton className="aspect-[16/9] w-full rounded-3xl" />
      <div className="space-y-3">
        {times(6, (i) => (
          <Skeleton key={i} className={cn("h-4", i % 3 === 2 ? "w-2/3" : "w-full")} />
        ))}
      </div>
    </SkeletonRegion>
  );
}

export function AuthSkeleton({ fields = 2 }: { fields?: number }) {
  return (
    <SkeletonRegion className="flex min-h-[75vh] items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6 rounded-3xl border border-sand bg-white p-8 shadow-card sm:p-10">
        <div className="flex flex-col items-center gap-3">
          <Skeleton className="h-12 w-12 rounded-2xl" />
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-3 w-56" />
        </div>
        {times(fields, (i) => (
          <FieldSkeleton key={i} />
        ))}
        <Skeleton className="h-12 w-full" />
      </div>
    </SkeletonRegion>
  );
}

/** A label above an input. */
export function FieldSkeleton({ className, hint }: { className?: string; hint?: boolean }) {
  return (
    <div aria-hidden className={cn("space-y-2", className)}>
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-10 w-full" />
      {hint && <Skeleton className="h-3 w-48 max-w-full" />}
    </div>
  );
}

/** White card holding a heading and a short form. */
export function FormCardSkeleton({ fields = 3 }: { fields?: number }) {
  return (
    <div aria-hidden className="space-y-5 rounded-2xl border border-sand bg-white p-6">
      <Skeleton className="h-6 w-40" />
      {times(fields, (i) => (
        <FieldSkeleton key={i} />
      ))}
      <Skeleton className="h-10 w-32" />
    </div>
  );
}

/** The profile form (photo upload, email, name, phone) and the change-password form. */
function ProfileCardsSkeleton() {
  return (
    <>
      <div aria-hidden className="space-y-4 rounded-3xl border border-sand bg-white p-6">
        <Skeleton className="h-7 w-24" />
        <div className="space-y-1.5">
          <Skeleton className="h-3 w-28" />
          <div className="flex items-center gap-4 rounded-md border border-dashed border-sand p-3">
            <Skeleton className="h-20 w-20 shrink-0" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-8 w-32" />
              <Skeleton className="h-3 w-48 max-w-full" />
            </div>
          </div>
        </div>
        <FieldSkeleton hint />
        <FieldSkeleton />
        <FieldSkeleton hint />
        <Skeleton className="h-10 w-36" />
      </div>
      <div aria-hidden className="space-y-4 rounded-3xl border border-sand bg-white p-6">
        <Skeleton className="h-7 w-44" />
        <FieldSkeleton />
        <FieldSkeleton hint />
        <FieldSkeleton />
        <Skeleton className="h-10 w-44" />
      </div>
    </>
  );
}

export function ProfileSkeleton() {
  return (
    <SkeletonRegion label="Loading your profile…" className="grid gap-6 lg:grid-cols-2">
      <ProfileCardsSkeleton />
    </SkeletonRegion>
  );
}

export function AddressCardsSkeleton() {
  return (
    <SkeletonRegion label="Loading your addresses…" className="grid gap-4 sm:grid-cols-2">
      {times(2, (i) => (
        <div key={i} className="space-y-3 rounded-2xl border border-sand bg-white p-5">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-3 w-2/3" />
          <div className="flex gap-2">
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-8 w-20" />
          </div>
        </div>
      ))}
    </SkeletonRegion>
  );
}

export function OrderRowsSkeleton() {
  return (
    <SkeletonRegion label="Loading your orders…" className="space-y-4">
      {times(3, (i) => (
        <div key={i} className="flex flex-wrap items-center justify-between gap-4 rounded-sm border border-sand bg-white p-5">
          <div className="space-y-2">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-3 w-56" />
            <div className="flex gap-2 pt-1">
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
          </div>
          <Skeleton className="h-8 w-28" />
        </div>
      ))}
    </SkeletonRegion>
  );
}

export function ReviewCardsSkeleton() {
  return (
    <SkeletonRegion label="Loading your reviews…" className="space-y-4">
      {times(3, (i) => (
        <div key={i} className="space-y-3 rounded-2xl border border-sand bg-white p-5">
          <div className="flex items-center justify-between gap-4">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-4 w-full" />
        </div>
      ))}
    </SkeletonRegion>
  );
}

/** Selectable cards inside a checkout step (addresses, delivery options). */
export function OptionCardsSkeleton({ label, count = 2 }: { label: string; count?: number }) {
  return (
    <SkeletonRegion label={label} className="space-y-3">
      {times(count, (i) => (
        <div key={i} className="flex items-start gap-3 rounded-md border border-sand bg-white p-4">
          <Skeleton className="h-4 w-4 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-3/4" />
          </div>
        </div>
      ))}
      <Skeleton className="h-11 w-40" />
    </SkeletonRegion>
  );
}

export function CheckoutSkeleton() {
  return (
    <SkeletonRegion label="Loading checkout…" className={cn(container, "space-y-6 py-8 lg:py-10")}>
      <div className="space-y-3">
        <Skeleton className="h-3 w-36" />
        <Skeleton className="h-10 w-[28rem] max-w-full" />
      </div>
      <Skeleton className="h-8 w-full" />
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-10">
        <div className="space-y-4 lg:col-span-8">
          <Skeleton className="h-48 w-full" />
          {times(3, (i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
        <Skeleton className="order-first h-16 w-full lg:order-none lg:col-span-4 lg:h-80" />
      </div>
    </SkeletonRegion>
  );
}

export function OrderConfirmationSkeleton() {
  return (
    <SkeletonRegion label="Loading your order…" className="mx-auto w-full max-w-5xl space-y-8 px-4 py-12 sm:px-6 lg:py-16">
      <div className="flex flex-col items-center gap-3">
        <Skeleton className="h-14 w-14 rounded-full" />
        <Skeleton className="h-3 w-48" />
        <Skeleton className="h-10 w-72 max-w-full" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <Skeleton className="h-48 w-full" />
      <Skeleton className="h-64 w-full" />
    </SkeletonRegion>
  );
}

export function TrackOrderSkeleton() {
  return (
    <SkeletonRegion className="mx-auto w-full max-w-5xl space-y-10 px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-col items-center gap-3">
        <Skeleton className="h-3 w-48" />
        <Skeleton className="h-10 w-72 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="mx-auto h-28 w-full max-w-2xl" />
    </SkeletonRegion>
  );
}

/** Alternating chat bubbles. */
export function ChatSkeleton({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label} className="space-y-3 p-4">
      {["w-3/5", "ml-auto w-2/5", "w-1/2", "ml-auto w-3/5"].map((c) => (
        <Skeleton key={c} className={cn("h-14 rounded-2xl", c)} />
      ))}
    </SkeletonRegion>
  );
}

/** Stands in for a price while the server calculates it. */
export function PriceSkeleton({ className }: { className?: string }) {
  return (
    <span className="inline-block align-middle">
      <span className="sr-only">Calculating…</span>
      <Skeleton className={cn("h-5 w-16", className)} />
    </span>
  );
}

/** One cart line: photo, name and price, options, quantity stepper and remove link. */
export function CartLineSkeleton({ compact }: { compact?: boolean }) {
  return (
    <li aria-hidden className={cn("flex gap-4", compact ? "py-4" : "rounded-md border border-sand bg-white p-4 sm:p-5")}>
      <Skeleton className={cn("shrink-0", compact ? "h-20 w-20" : "h-24 w-24 sm:h-[90px] sm:w-[90px]")} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start justify-between gap-3">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-5 w-16" />
        </div>
        <Skeleton className="h-4 w-24" />
        <div className="mt-auto flex items-center justify-between gap-3 pt-2">
          <Skeleton className={compact ? "h-8 w-24" : "h-10 w-28"} />
          <Skeleton className="h-4 w-14" />
        </div>
      </div>
    </li>
  );
}

/** Steps, heading, cart lines and the order summary of /cart, shown until the saved cart is read. */
export function CartPageSkeleton() {
  return (
    <SkeletonRegion label="Loading your cart…" className="mx-auto max-w-7xl space-y-6 px-4 py-10 pb-28 sm:px-6 lg:px-8 lg:pb-10">
      <Skeleton className="h-4 w-44" />
      <div className="flex items-baseline justify-between gap-4">
        <Skeleton className="h-9 w-64 max-w-full sm:h-10" />
        <Skeleton className="h-5 w-16" />
      </div>
      <Skeleton className="h-12 w-full" />
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <ul className="space-y-3">
            {times(2, (i) => (
              <CartLineSkeleton key={i} />
            ))}
          </ul>
          <Skeleton className="h-4 w-72 max-w-full" />
          <div className="flex items-center justify-between">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-20" />
          </div>
        </div>
        <div className="lg:col-span-4">
          <div className="space-y-5 rounded-md bg-parchment p-6">
            <Skeleton className="h-7 w-40" />
            <Skeleton className="h-10 w-full" />
            <div className="space-y-3 border-t border-sand pt-4">
              {times(3, (i) => (
                <div key={i} className="flex justify-between">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-4 w-16" />
                </div>
              ))}
              <div className="flex justify-between pt-2">
                <Skeleton className="h-6 w-20" />
                <Skeleton className="h-6 w-24" />
              </div>
            </div>
            <Skeleton className="hidden h-12 w-full lg:block" />
            <Skeleton className="mx-auto h-4 w-40" />
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/** The shared top of /account pages: back link, title, description and an action button. */
export function AccountHeaderSkeleton({ action = true }: { action?: boolean }) {
  return (
    <div aria-hidden className="flex flex-wrap items-end justify-between gap-4">
      <div className="space-y-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-9 w-64 max-w-full" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      {action && <Skeleton className="h-10 w-32" />}
    </div>
  );
}

const accountPage = "mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6 lg:px-8";

/** /account: header, the four section cards and the profile forms. */
export function AccountOverviewSkeleton() {
  return (
    <SkeletonRegion label="Loading your account…" className={accountPage}>
      <AccountHeaderSkeleton />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {times(4, (i) => (
          <div key={i} className="space-y-2 rounded-2xl border border-sand bg-white p-5">
            <Skeleton className="mb-3 h-6 w-6" />
            <Skeleton className="h-6 w-28" />
            <Skeleton className="h-3 w-full" />
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <ProfileCardsSkeleton />
      </div>
    </SkeletonRegion>
  );
}

/** Any /account/* list page while its code loads: header and list cards. */
export function AccountListSkeleton() {
  return (
    <SkeletonRegion label="Loading…" className={accountPage}>
      <AccountHeaderSkeleton />
      <div className="space-y-4">
        {times(3, (i) => (
          <div key={i} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-sand bg-white p-5">
            <div className="space-y-2">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-3 w-56" />
            </div>
            <Skeleton className="h-8 w-28" />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** /account/wishlist while its code loads: header and the grid of saved pieces. */
export function AccountWishlistSkeleton() {
  return (
    <SkeletonRegion label="Loading your wishlist…" className={accountPage}>
      <AccountHeaderSkeleton action={false} />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {times(3, (i) => (
          <div key={i} className="space-y-3 rounded-sm border border-sand bg-white p-4">
            <Skeleton className="aspect-square w-full" />
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-11 w-full" />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** Policy and help pages (FAQs, terms, shipping …): breadcrumb, title, intro and sections. */
export function PolicyPageSkeleton() {
  return (
    <SkeletonRegion className="bg-cream">
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:py-16">
        <Skeleton className="mb-6 h-5 w-40" />
        <Skeleton className="h-9 w-72 max-w-full sm:h-10" />
        <div className="mt-4 space-y-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
        </div>
        <div className="mt-10 space-y-8">
          {times(4, (i) => (
            <div key={i} className="space-y-3">
              <Skeleton className="h-7 w-56 max-w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          ))}
        </div>
      </div>
    </SkeletonRegion>
  );
}

/** The brand story block (home section and /about): photo, eyebrow, heading, text and figures. */
export function BrandStorySkeleton({ cta = true }: { cta?: boolean }) {
  return (
    <SkeletonRegion className="bg-cream py-16 sm:py-20">
      <div className={cn(container, "grid items-center gap-10 lg:grid-cols-2 lg:gap-16")}>
        <Skeleton className="aspect-[4/3] w-full rounded-2xl" />
        <div>
          <Skeleton className="h-3 w-28" />
          <Skeleton className="mt-3 h-9 w-4/5 sm:h-10" />
          <div className="mt-5 max-w-xl space-y-2">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
          <div className="mt-8 flex flex-wrap gap-x-10 gap-y-4">
            {times(3, (i) => (
              <div key={i} className="space-y-2">
                <Skeleton className="h-9 w-16" />
                <Skeleton className="h-3 w-20" />
              </div>
            ))}
          </div>
          {cta && <Skeleton className="mt-8 h-11 w-36" />}
        </div>
      </div>
    </SkeletonRegion>
  );
}

/** /contact: heading, the dark details panel and the form card. */
export function ContactSkeleton() {
  return (
    <SkeletonRegion className={cn(container, "space-y-12 py-12")}>
      <div className="mx-auto flex max-w-2xl flex-col items-center gap-3">
        <Skeleton className="h-6 w-28 rounded-full" />
        <Skeleton className="h-9 w-80 max-w-full sm:h-10" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
        <div className="space-y-6 rounded-3xl bg-ink-deep p-8 lg:col-span-5">
          <Skeleton className={cn("h-7 w-48", dark)} />
          <Skeleton className={cn("h-3 w-full", dark)} />
          <div className="space-y-4 pt-2">
            {times(4, (i) => (
              <div key={i} className="flex items-start gap-3">
                <Skeleton className={cn("h-4 w-4 shrink-0", dark)} />
                <div className="flex-1 space-y-2">
                  <Skeleton className={cn("h-3 w-24", dark)} />
                  <Skeleton className={cn("h-3 w-40", dark)} />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-6 rounded-3xl border border-sand bg-white p-8 sm:p-10 lg:col-span-7">
          <Skeleton className="h-6 w-48" />
          <div className="grid gap-5 sm:grid-cols-2">
            <FieldSkeleton />
            <FieldSkeleton />
          </div>
          <FieldSkeleton />
          <div className="space-y-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-32 w-full" />
          </div>
          <Skeleton className="h-12 w-40" />
        </div>
      </div>
    </SkeletonRegion>
  );
}

/** "You may also like" on a product page: eyebrow, heading and four product cards. */
export function RelatedProductsSkeleton() {
  return (
    <SkeletonRegion label="Loading products…" className={cn(container, "py-14")}>
      <Skeleton className="h-3 w-28" />
      <Skeleton className="mt-3 h-9 w-64 max-w-full" />
      <div className="mt-8 grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4 lg:gap-x-6">
        {times(4, (i) => (
          <ProductCardSkeleton key={i} />
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** "Recently viewed": heading and small cards (photo, name, price), one per remembered product. */
export function RecentlyViewedSkeleton({ count = 6 }: { count?: number }) {
  return (
    <SkeletonRegion label="Loading recently viewed…" className={cn(container, "pb-14")}>
      <Skeleton className="h-8 w-48" />
      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
        {times(Math.max(1, Math.min(count, 6)), (i) => (
          <div key={i} aria-hidden>
            <Skeleton className="aspect-[4/5] w-full rounded-none" />
            <Skeleton className="mt-2 h-4 w-3/4" />
            <Skeleton className="mt-1 h-4 w-1/3" />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** Dark "Complete the look" band: three photos, heading, product rows, total and button. */
export function CompleteTheLookSkeleton() {
  return (
    <SkeletonRegion label="Loading…" className="bg-ink-deep py-14">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-2 lg:gap-14 lg:px-8">
        <div className="grid grid-cols-3 gap-3">
          {times(3, (i) => (
            <Skeleton key={i} className={cn("aspect-[4/5] w-full rounded-none", dark)} />
          ))}
        </div>
        <div className="space-y-5">
          <div>
            <Skeleton className={cn("h-3 w-28", dark)} />
            <Skeleton className={cn("mt-3 h-9 w-64 max-w-full", dark)} />
            <Skeleton className={cn("mt-3 h-4 w-52", dark)} />
          </div>
          <div className="divide-y divide-white/10 border-y border-white/10">
            {times(3, (i) => (
              <div key={i} className="flex items-center gap-3 py-3">
                <Skeleton className={cn("h-4 w-4", dark)} />
                <Skeleton className={cn("h-5 flex-1", dark)} />
                <Skeleton className={cn("h-5 w-16", dark)} />
              </div>
            ))}
          </div>
          <div className="flex justify-between">
            <Skeleton className={cn("h-5 w-36", dark)} />
            <Skeleton className={cn("h-7 w-24", dark)} />
          </div>
          <Skeleton className={cn("h-12 w-full", dark)} />
        </div>
      </div>
    </SkeletonRegion>
  );
}
