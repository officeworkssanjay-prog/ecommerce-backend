import type { z } from "zod";
import type { CreateProductAdminSchema } from "@ecommerce/shared-types";
import type { Product } from "@/lib/types";

export type ProductValues = z.input<typeof CreateProductAdminSchema>;
export type ProductOutput = z.output<typeof CreateProductAdminSchema>;

export const MAX_PHOTOS = 8;

/** Product photos are shown in a 4:5 frame in the shop (product cards and the product page). */
export const PRODUCT_PHOTO_FRAME = { aspect: 4 / 5, ratioLabel: "4:5", frameName: "Product card" };
export const PRODUCT_PHOTO_HINT = "Best as a 4:5 portrait, about 1200 × 1500 px. PNG, JPEG, WebP or GIF, up to 4MB";
export const MAX_GROUPS = 5;
export const MAX_ITEMS = 30;

export const newItem = (isDefault = false) => ({ name: "", price: 0, isDefault, stock: "" as unknown as number | null });
export const newGroup = () => ({ name: "", items: [newItem(true)] });

export const galleryOf = (p: Product) => (p.imageGallery ?? []).map((g) => g.image);

/** The saved option groups in the shape the form edits and submits. */
export const variantsOf = (p: Product) =>
  (p.variants ?? []).map((g) => ({
    id: g.id,
    name: g.name,
    items: g.items.map((i) => ({ id: i.id, name: i.name, price: Number(i.price), isDefault: i.isDefault, stock: i.stock ?? null })),
  }));

/** Ids of groups and values that are switched off, so shoppers do not see them. */
export const hiddenOptionIds = (p: Product | null) =>
  new Set((p?.variants ?? []).flatMap((g) => [g, ...g.items]).filter((row) => row.status === false).map((row) => row.id));

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Photos and options are sent only when they changed, so an edit of other fields never touches them. */
export function changedOnly(values: ProductOutput, product: Product): Partial<ProductOutput> {
  const saved = new Map((product.variants ?? []).flatMap((g) => g.items.map((i) => [i.id, i.stock ?? null] as const)));
  const { qty, ...rest } = values;
  return {
    ...rest,
    // Stock is sent only when edited here, so orders placed meanwhile are not undone.
    ...(qty !== product.qty && { qty }),
    gallery: same(values.gallery, galleryOf(product)) ? undefined : values.gallery,
    variants: same(values.variants, variantsOf(product))
      ? undefined
      : values.variants?.map((g) => ({ ...g, items: g.items.map((i) => ({ ...i, stock: i.id && saved.get(i.id) === (i.stock ?? null) ? undefined : i.stock })) })),
  };
}

/** Message of a react-hook-form error: its own, the one of a field array (`root`), or of one of the given keys. */
export function errorText(error: unknown, ...keys: string[]): string | undefined {
  const e = error as Record<string, { message?: unknown } | undefined> | undefined;
  for (const value of [e, e?.root, ...keys.map((k) => e?.[k])]) {
    if (typeof value?.message === "string") return value.message;
  }
  return undefined;
}
