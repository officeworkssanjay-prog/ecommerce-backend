import { Prisma } from "@ecommerce/database";
import { Db, effectivePriceCents, toCents } from "./pricing.service";

export interface SalePrice {
  price: Prisma.Decimal;
  cents: number;
  endsAt: Date;
}

/** Products the running flash sale makes cheaper, with their sale price. Others keep their normal price. */
export async function activeSalePrices(db: Db, now: Date): Promise<Map<string, SalePrice>> {
  const rows = await db.flashSaleProduct.findMany({
    where: { status: true, salePrice: { not: null }, flashSale: { endDate: { gt: now } }, product: { status: true } },
    select: {
      productId: true,
      salePrice: true,
      flashSale: { select: { endDate: true } },
      product: { select: { price: true, offerPrice: true, offerStartDate: true, offerEndDate: true } },
    },
  });
  const sale = new Map<string, SalePrice>();
  for (const r of rows) {
    const cents = toCents(r.salePrice);
    const best = sale.get(r.productId)?.cents ?? effectivePriceCents(r.product, now);
    if (cents < best) sale.set(r.productId, { price: r.salePrice!, cents, endsAt: r.flashSale.endDate });
  }
  return sale;
}

/** Shows the sale price as the product's current offer, so shoppers see what they will be charged. */
export function withSalePrice<T extends { id: string; offerPrice: Prisma.Decimal | null; offerStartDate: Date | null; offerEndDate: Date | null }>(product: T, sale: Map<string, SalePrice>): T {
  const s = sale.get(product.id);
  return s ? { ...product, offerPrice: s.price, offerStartDate: null, offerEndDate: s.endsAt } : product;
}
