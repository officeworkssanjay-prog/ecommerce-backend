import type { Metadata } from "next";
import { DEFAULT_STORE_CONTENT } from "@ecommerce/shared-types";
import type { SeoPage } from "@ecommerce/shared-types";
import { getStoreInfo } from "./storeContent";
import { fillText } from "./storeText";

/** Browser-tab title and search description of a page (Admin → Store content → Search engines). */
export async function pageSeo(id: SeoPage): Promise<Metadata> {
  const store = await getStoreInfo();
  const page = store.content.seo.items.find((p) => p.id === id) ?? DEFAULT_STORE_CONTENT.seo.items.find((p) => p.id === id)!;
  return { title: fillText(page.title, store) || undefined, description: fillText(page.description, store) || undefined };
}
