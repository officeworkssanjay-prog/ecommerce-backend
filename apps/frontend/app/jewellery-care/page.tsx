import type { Metadata } from "next";
import { PolicyPage, Pending } from "@/components/policy/PolicyPage";
import { RichText } from "@/components/policy/RichText";
import { getStoreInfo } from "@/lib/storeContent";

export const metadata: Metadata = { title: "Jewellery Care", description: "Care guidance for your Sawariya Jewels pieces." };

export default async function JewelleryCarePage() {
  const text = (await getStoreInfo()).content.policies.care;
  return <PolicyPage title="Jewellery Care" intro="Our pieces are hand-crafted by skilled artisans." sections={[{ heading: "Care guidance", body: text ? <RichText text={text} /> : <Pending text="Detailed care guidance is being finalised by the store." /> }]} />;
}
