import { Skeleton } from "@/components/ui/States";
import { SkeletonRegion } from "@/components/ui/Skeletons";
import type { Place, PlaceState } from "./usePincodePlace";

const same = (a: string | null | undefined, b: string) => (a ?? "").trim().toLowerCase() === b.toLowerCase();

interface Props {
  state: PlaceState;
  city?: string | null;
  stateName?: string | null;
  onUse: (place: Place) => void;
}

/** Line under the pincode: why nothing was filled in, or a button when the form says something else. */
export function PlaceNote({ state, city, stateName, onUse }: Props) {
  if (state.status === "idle") return null;
  if (state.status === "loading") {
    return (
      <SkeletonRegion label="Finding city and state…">
        <Skeleton className="h-4 w-44" />
      </SkeletonRegion>
    );
  }
  if (state.status !== "found") {
    return (
      <p role="status" className="text-xs text-ink/60">
        {state.status === "missing" ? "Pincode not found." : "City and state could not be looked up."} Please enter them yourself.
      </p>
    );
  }
  const { place } = state;
  if (same(city, place.city) && same(stateName, place.state)) return null;
  return (
    <p role="status" className="text-xs text-ink/70">
      This pincode is in {place.city}, {place.state}.{" "}
      <button type="button" onClick={() => onUse(place)} className="font-semibold text-gold-dark underline">
        Use this
      </button>
    </p>
  );
}
