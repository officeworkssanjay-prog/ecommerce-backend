import { pageSeo } from "@/lib/seo";
import { getStoreInfo } from "@/lib/storeContent";
import { PolicyPage, Pending } from "@/components/policy/PolicyPage";
import { RichText } from "@/components/policy/RichText";

export const generateMetadata = () => pageSeo("careers");

export default async function CareersPage() {
  const text = (await getStoreInfo()).content.policies.careers;
  return <PolicyPage title="Careers" sections={[{ heading: "Open positions", body: text ? <RichText text={text} /> : <Pending text="This page is being finalised by the store." /> }]} />;
}
