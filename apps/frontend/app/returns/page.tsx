import type { Metadata } from "next";
import { PolicyPage, Pending } from "@/components/policy/PolicyPage";
import { RichText } from "@/components/policy/RichText";
import { getStoreInfo } from "@/lib/storeContent";

export const metadata: Metadata = { title: "Returns", description: "Returns and refunds information for Sawariya Jewels orders." };

export default async function ReturnsPage() {
  const text = (await getStoreInfo()).content.policies.returns;
  return <PolicyPage title="Returns" sections={[{ heading: "Returns and refunds", body: text ? <RichText text={text} /> : <Pending text="Our returns and refunds policy is being finalised by the store." /> }]} />;
}
