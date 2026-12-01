import { pageSeo } from "@/lib/seo";
import { Suspense } from "react";
import { ProductsPageSkeleton } from "@/components/ui/Skeletons";
import { ProductsView } from "@/components/catalog/ProductsView";

export const generateMetadata = () => pageSeo("products");

export default function ProductsPage() {
  return (
    <Suspense fallback={<ProductsPageSkeleton />}>
      <ProductsView />
    </Suspense>
  );
}
