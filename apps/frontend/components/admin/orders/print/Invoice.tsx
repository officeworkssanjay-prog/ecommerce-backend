import { formatDate, formatMoney } from "@/lib/format";
import { amountInWords, cashToCollect, stateCode, taxBreakup, variantText } from "@/lib/invoice";
import type { PrintOrder, Seller } from "@/lib/types";

/** Customer bill; a tax invoice when the store has a GSTIN and a GST rate. */
export function Invoice({ order, seller }: { order: PrintOrder; seller: Seller | null }) {
  const a = order.orderAddress;
  const tax = taxBreakup(order, seller);
  const place = stateCode(a.state);
  const cash = cashToCollect(order);
  const paid = order.paymentStatus === "PAID";

  const charges: [string, number][] = [
    ["Subtotal", Number(order.subTotal)],
    [`Coupon ${order.coupon?.code ?? ""}`.trim(), -Number(order.coupon?.calculatedDiscount ?? 0)],
    ["Prepaid discount", -Number(order.prepaidDiscount ?? 0)],
    ["Shipping", Number(order.shippingMethod?.cost ?? 0)],
    ["COD fee", Number(order.codFee ?? 0)],
    ["Gift wrap", Number(order.giftWrapFee ?? 0)],
  ];

  return (
    <section aria-label={`Bill for order ${order.invoiceId}`} className="w-full bg-white text-[9pt] leading-snug text-black [overflow-wrap:anywhere]">
      <header className="flex items-start justify-between gap-6 border-b-2 border-black pb-[2mm]">
        <div>
          <p className="font-serif text-[16pt] font-bold leading-tight">{seller?.siteName}</p>
          {seller?.legalName && seller.legalName !== seller.siteName && <p className="font-bold">{seller.legalName}</p>}
          {seller?.contactAddress && <p className="whitespace-pre-line">{seller.contactAddress}</p>}
          <p>{[seller?.contactPhone, seller?.contactEmail].filter(Boolean).join(" · ")}</p>
          {seller?.gstin && (
            <p>
              <b>GSTIN:</b> {seller.gstin}
            </p>
          )}
        </div>
        <div className="shrink-0 text-right">
          <h2 className="text-[13pt] font-bold">{tax ? "TAX INVOICE" : "INVOICE"}</h2>
          <p>
            <b>Invoice no:</b> {order.invoiceId}
          </p>
          <p>
            <b>Order date:</b> {formatDate(order.createdAt)}
          </p>
          <p>
            <b>Payment:</b> {order.paymentMethod === "COD" ? "Cash on delivery" : "Online"} ({paid ? "Paid" : cash > 0 ? "To be collected" : "Pending"})
          </p>
          {order.trackingNumber && (
            <p>
              <b>AWB:</b> {order.trackingNumber}
            </p>
          )}
        </div>
      </header>

      <div className="flex justify-between gap-6 py-[2mm]">
        <div>
          <p className="font-bold">Bill to / ship to</p>
          <p>{a.name}</p>
          <p>
            {a.address}, {a.city}, {a.state} - {a.zipCode}, {a.country}
          </p>
          <p>Ph: {a.phone}</p>
        </div>
        {tax && (
          <p className="shrink-0 text-right">
            <b>Place of supply:</b> {a.state}
            {place && ` (${place})`}
          </p>
        )}
      </div>

      <table className="w-full border-collapse text-left [&_td]:border [&_td]:border-black [&_td]:px-[1.5mm] [&_td]:py-[0.8mm] [&_th]:border [&_th]:border-black [&_th]:px-[1.5mm] [&_th]:py-[0.8mm]">
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">Item</th>
            {seller?.hsnCode && <th scope="col">HSN</th>}
            <th scope="col" className="text-right">Qty</th>
            <th scope="col" className="text-right">Rate</th>
            <th scope="col" className="text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {order.orderProducts.map((l, i) => {
            const rate = Number(l.unitPrice) + Number(l.variantTotal);
            return (
              <tr key={l.id} className="break-inside-avoid">
                <td>{i + 1}</td>
                <td>
                  {l.productName}
                  {variantText(l.variants) && ` (${variantText(l.variants)})`}
                  {l.product?.sku && <span className="block text-[8pt]">SKU: {l.product.sku}</span>}
                </td>
                {seller?.hsnCode && <td>{seller.hsnCode}</td>}
                <td className="text-right">{l.qty}</td>
                <td className="whitespace-nowrap text-right">{formatMoney(rate)}</td>
                <td className="whitespace-nowrap text-right">{formatMoney(rate * l.qty)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="flex break-inside-avoid items-start justify-between gap-6 pt-[2mm]">
        <div className="min-w-0 flex-1">
          {order.currencyName === "INR" && (
            <p>
              <b>Amount in words:</b> {amountInWords(Number(order.amount))}
            </p>
          )}
          {tax && (
            <p className="mt-[1mm]">
              <b>GST included in total:</b> Taxable value {formatMoney(tax.taxable)}
              {tax.rows.map((r) => ` + ${r.label} ${formatMoney(r.amount)}`)}
            </p>
          )}
          <p className="mt-[1mm] text-[8pt]">{tax ? "Prices include GST. " : ""}This is a computer generated invoice.</p>
        </div>
        <dl className="w-[62mm] shrink-0">
          {charges
            .filter(([label, v]) => label === "Subtotal" || v !== 0)
            .map(([label, v]) => (
              <div key={label} className="flex justify-between gap-3">
                <dt>{label}</dt>
                <dd className="whitespace-nowrap">{formatMoney(v)}</dd>
              </div>
            ))}
          <div className="mt-[1mm] flex justify-between gap-3 border-y-2 border-black py-[1mm] text-[11pt] font-bold">
            <dt>Total</dt>
            <dd className="whitespace-nowrap">{formatMoney(order.amount)}</dd>
          </div>
          <p className="mt-[9mm] border-t border-black pt-[1mm] text-center text-[8pt]">For {seller?.legalName || seller?.siteName} (authorised signatory)</p>
        </dl>
      </div>
    </section>
  );
}
