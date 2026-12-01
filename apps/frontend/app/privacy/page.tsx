import { pageSeo } from "@/lib/seo";
import { PolicyPage, Pending } from "@/components/policy/PolicyPage";
import { RichText } from "@/components/policy/RichText";
import { getStoreInfo } from "@/lib/storeContent";

export const generateMetadata = () => pageSeo("privacy");

export default async function PrivacyPage() {
  const text = (await getStoreInfo()).content.policies.privacy;
  return <PolicyPage title="Privacy Policy" sections={[{ heading: "Your privacy", body: text ? <RichText text={text} /> : <Pending text="Our privacy policy is being finalised by the store." /> }]} />;
}
