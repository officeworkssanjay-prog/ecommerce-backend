import { HomeSkeleton } from "@/components/ui/Skeletons";

/** Every other route has its own loading shape; this one is shown for the home page. */
export default function Loading() {
  return <HomeSkeleton />;
}
