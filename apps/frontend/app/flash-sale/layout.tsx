import type { ReactNode } from "react";
import { pageSeo } from "@/lib/seo";

export const generateMetadata = () => pageSeo("flashSale");

export default function FlashSaleLayout({ children }: { children: ReactNode }) {
  return children;
}
