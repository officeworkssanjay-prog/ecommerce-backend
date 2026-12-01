import { pageSeo } from "@/lib/seo";
import { BrandStory } from "@/components/home/BrandStory";

export const generateMetadata = () => pageSeo("about");

export default function AboutPage() {
  return <BrandStory cta={false} headingLevel="h1" />;
}
