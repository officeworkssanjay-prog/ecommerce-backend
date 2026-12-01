import type { Metadata } from "next";
import { PolicyPage, Pending, InlineLink } from "@/components/policy/PolicyPage";
import { RichText } from "@/components/policy/RichText";
import { formatPrice } from "@/lib/format";
import { getStoreInfo } from "@/lib/storeContent";

export const metadata: Metadata = { title: "Shipping", description: "Shipping charges and order tracking at Sawariya Jewels." };

export default async function ShippingPage() {
  const { content, shipping } = await getStoreInfo();
  return (
    <PolicyPage
      title="Shipping"
      sections={[
        {
          heading: "Shipping charges",
          body:
            shipping.rules.length > 0 ? (
              <ul className="list-disc space-y-1 pl-5">
                {shipping.rules.map((r) => (
                  <li key={r.name}>
                    {r.name}: {Number(r.cost) === 0 ? "free" : formatPrice(r.cost)}
                    {r.type === "min_cost" && Number(r.minCost) > 0 && ` on orders of ${formatPrice(r.minCost)} or more`}
                  </li>
                ))}
              </ul>
            ) : (
              <p>Shipping charges are shown at checkout.</p>
            ),
        },
        {
          heading: "Track your order",
          body: (
            <p>
              Once you have placed an order you can follow it at <InlineLink href="/order-track">Track Order</InlineLink>.
            </p>
          ),
        },
        { heading: "Delivery times", body: content.policies.delivery ? <RichText text={content.policies.delivery} /> : <Pending text="Delivery timelines are being finalised by the store." /> },
      ]}
    />
  );
}
