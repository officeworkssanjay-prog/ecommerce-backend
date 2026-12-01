import { pageSeo } from "@/lib/seo";
import { getStoreInfo } from "@/lib/storeContent";
import { PolicyPage, Pending } from "@/components/policy/PolicyPage";
import { RichText } from "@/components/policy/RichText";

export const generateMetadata = () => pageSeo("giftCards");

export default async function GiftCardsPage() {
  const text = (await getStoreInfo()).content.policies.giftCards;
  return <PolicyPage title="Gift Cards" sections={[{ heading: "About gift cards", body: text ? <RichText text={text} /> : <Pending text="This page is being finalised by the store." /> }]} />;
}
