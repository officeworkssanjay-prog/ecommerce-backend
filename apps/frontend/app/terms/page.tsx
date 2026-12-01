import { pageSeo } from "@/lib/seo";
import { PolicyPage, Pending } from "@/components/policy/PolicyPage";
import { RichText } from "@/components/policy/RichText";
import { getStoreInfo } from "@/lib/storeContent";

export const generateMetadata = () => pageSeo("terms");

export default async function TermsPage() {
  const text = (await getStoreInfo()).content.policies.terms;
  return <PolicyPage title="Terms & Conditions" sections={[{ heading: "Terms of use", body: text ? <RichText text={text} /> : <Pending text="Our terms and conditions are being finalised by the store." /> }]} />;
}
