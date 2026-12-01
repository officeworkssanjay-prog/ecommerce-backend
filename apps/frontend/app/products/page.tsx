import { Suspense } from "react";
import { ProductsPageSkeleton } from "@/components/ui/Skeletons";
import { ProductsView } from "@/components/catalog/ProductsView";

export const metadata = {
  title: "Shop Jewellery",
  description: "Browse necklaces, bangles, earrings, rings and bridal sets from Sawariya Jewels.",
};

export default function ProductsPage() {
  return (
    <Suspense fallback={<ProductsPageSkeleton />}>
      <ProductsView />
    </Suspense>
  );
}
