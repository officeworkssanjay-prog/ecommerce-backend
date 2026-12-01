import type { Metadata } from "next";
import { PolicyPage, Pending } from "@/components/policy/PolicyPage";
import { RichText } from "@/components/policy/RichText";
import { getStoreInfo } from "@/lib/storeContent";

export const metadata: Metadata = { title: "Terms & Conditions", description: "Terms of use for the Sawariya Jewels store." };

export default async function TermsPage() {
  const text = (await getStoreInfo()).content.policies.terms;
  return <PolicyPage title="Terms & Conditions" sections={[{ heading: "Terms of use", body: text ? <RichText text={text} /> : <Pending text="Our terms and conditions are being finalised by the store." /> }]} />;
}
