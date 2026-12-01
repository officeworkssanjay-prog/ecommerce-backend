import { pageSeo } from "@/lib/seo";
import { PolicyPage, Pending } from "@/components/policy/PolicyPage";
import { RichText } from "@/components/policy/RichText";
import { getStoreInfo } from "@/lib/storeContent";

export const generateMetadata = () => pageSeo("care");

export default async function JewelleryCarePage() {
  const { careIntro, care: text } = (await getStoreInfo()).content.policies;
  return <PolicyPage title="Jewellery Care" intro={careIntro} sections={[{ heading: "Care guidance", body: text ? <RichText text={text} /> : <Pending text="Detailed care guidance is being finalised by the store." /> }]} />;
}
