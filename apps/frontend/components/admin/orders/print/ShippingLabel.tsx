import { cn } from "@/lib/cn";
import { formatDate, formatMoney } from "@/lib/format";
import { cashToCollect, variantText } from "@/lib/invoice";
import type { PrintOrder, Seller } from "@/lib/types";
import { Barcode } from "./Barcode";

const MAX_ITEMS = 4;

/** Parcel label. `wide` fills the top of an A4 page; otherwise it is sized for a 4×6 inch sticker. */
export function ShippingLabel({ order, seller, wide = false }: { order: PrintOrder; seller: Seller | null; wide?: boolean }) {
  const a = order.orderAddress;
  const cash = cashToCollect(order);
  const tracking = order.trackingNumber || null;
  const lines = order.orderProducts;

  const courier = (
    <div className="px-[3mm] py-[2mm]">
      <div className="flex items-baseline justify-between gap-2 text-[9pt]">
        <span className="font-bold">{order.courierName || "Courier"}</span>
        <span>{tracking ? "AWB" : "Order no."}</span>
      </div>
      <Barcode value={tracking ?? String(order.invoiceId)} height={wide ? "16mm" : "15mm"} />
      <p className="text-center text-[10pt] font-bold tracking-widest">{tracking ?? order.invoiceId}</p>
    </div>
  );

  const payment = (
    <div className="flex items-center justify-between gap-3 bg-black px-[3mm] py-[1.5mm] text-white [print-color-adjust:exact]">
      <span className="text-[13pt] font-bold leading-tight">{cash > 0 ? "COD" : "PREPAID"}</span>
      <span className="text-right text-[11pt] font-bold leading-tight">{cash > 0 ? `Collect ${formatMoney(cash)}` : "Do not collect cash"}</span>
    </div>
  );

  const shipTo = (
    <div className="px-[3mm] py-[2mm]">
      <p className="text-[8pt] font-bold uppercase">Deliver to</p>
      <p className="text-[12pt] font-bold leading-tight [overflow-wrap:anywhere]">{a.name}</p>
      <p className="text-[10pt] leading-snug [overflow-wrap:anywhere]">
        {a.address}, {a.city}, {a.state}, {a.country}
      </p>
      <p className="mt-[1mm] flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-[16pt] font-bold leading-none">{a.zipCode}</span>
        <span className="text-[11pt] font-bold">Ph: {a.phone}</span>
      </p>
    </div>
  );

  const from = (
    <div className="px-[3mm] py-[1.5mm] text-[8pt] leading-snug [overflow-wrap:anywhere]">
      <p>
        <b>From / return to:</b> {seller?.legalName || seller?.siteName}
      </p>
      {seller?.contactAddress && <p className="whitespace-pre-line">{seller.contactAddress}</p>}
      <p>
        {seller?.contactPhone && <>Ph: {seller.contactPhone} </>}
        {seller?.gstin && <>GSTIN: {seller.gstin}</>}
      </p>
    </div>
  );

  const items = (
    <div className="min-h-0 flex-1 overflow-hidden px-[3mm] py-[1.5mm] text-[8pt] leading-snug">
      <p className="flex justify-between gap-2 font-bold">
        <span>Order #{order.invoiceId}</span>
        <span>{formatDate(order.createdAt)}</span>
      </p>
      {order.giftWrap && <p className="font-bold">GIFT WRAP</p>}
      {lines.slice(0, MAX_ITEMS).map((l) => (
        <p key={l.id} className="flex justify-between gap-2">
          <span className="truncate">
            {l.productName}
            {variantText(l.variants) && ` (${variantText(l.variants)})`}
          </span>
          <span className="shrink-0">Qty {l.qty}</span>
        </p>
      ))}
      {lines.length > MAX_ITEMS && <p>+ {lines.length - MAX_ITEMS} more</p>}
    </div>
  );

  const logo = <p className="px-[3mm] py-[1.5mm] text-center font-serif text-[13pt] font-bold leading-tight">{seller?.siteName}</p>;

  return (
    <section aria-label={`Shipping label for order ${order.invoiceId}`} className={cn("border-2 border-black bg-white text-black", wide ? "w-full break-inside-avoid" : "m-[2mm] h-[146mm] w-[96mm] overflow-hidden")}>
      {wide ? (
        <div className="grid grid-cols-2 divide-x divide-black">
          <div className="flex flex-col divide-y divide-black">
            {logo}
            {shipTo}
            {from}
          </div>
          <div className="flex flex-col divide-y divide-black">
            {payment}
            {courier}
            {items}
          </div>
        </div>
      ) : (
        <div className="flex h-full flex-col divide-y divide-black">
          {logo}
          {payment}
          {courier}
          {shipTo}
          {items}
          {from}
        </div>
      )}
    </section>
  );
}
