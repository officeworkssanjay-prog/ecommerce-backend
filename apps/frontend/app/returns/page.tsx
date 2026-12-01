import { pageSeo } from "@/lib/seo";
import { PolicyPage, Pending } from "@/components/policy/PolicyPage";
import { RichText } from "@/components/policy/RichText";
import { getStoreInfo } from "@/lib/storeContent";

export const generateMetadata = () => pageSeo("returns");

export default async function ReturnsPage() {
  const text = (await getStoreInfo()).content.policies.returns;
  return <PolicyPage title="Returns" sections={[{ heading: "Returns and refunds", body: text ? <RichText text={text} /> : <Pending text="Our returns and refunds policy is being finalised by the store." /> }]} />;
}
