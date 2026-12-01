import { pageSeo } from "@/lib/seo";
import { PolicyPage } from "@/components/policy/PolicyPage";
import { RichText } from "@/components/policy/RichText";
import { getStoreInfo } from "@/lib/storeContent";

export const generateMetadata = () => pageSeo("faqs");

export default async function FaqsPage() {
  const { content } = await getStoreInfo();
  return <PolicyPage title="Frequently Asked Questions" sections={content.faqs.items.map((f) => ({ heading: f.question, body: <RichText text={f.answer} /> }))} />;
}
