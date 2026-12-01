import { z } from "zod";
import { prisma } from "@ecommerce/database";

export interface PincodePlace {
  city: string;
  state: string;
}
/** `found: null` means India Post could not be reached; the form is then filled in by hand. */
export type PlaceResult = { found: true; place: PincodePlace } | { found: false | null; place: null };

const TIMEOUT_MS = 8000;
const MISS_MS = 60 * 60 * 1000;
const FAIL_MS = 30 * 1000;
const MAX_REMEMBERED = 2000;

const name = z.string().trim().min(2).max(60);
const AnswerSchema = z
  .array(z.object({ Status: z.enum(["Success", "Error", "404"]), PostOffice: z.array(z.object({ District: name, State: name, DeliveryStatus: z.string().nullish() })).nullable() }))
  .nonempty();

/** Pincodes without a place, and failed requests, are not asked again for a while. */
const misses = new Map<string, { until: number; found: false | null }>();
const running = new Map<string, Promise<PlaceResult>>();

function remember(pincode: string, found: false | null): PlaceResult {
  if (misses.size >= MAX_REMEMBERED) misses.delete(misses.keys().next().value as string);
  misses.set(pincode, { found, until: Date.now() + (found === null ? FAIL_MS : MISS_MS) });
  return { found, place: null };
}

async function ask(pincode: string): Promise<PlaceResult> {
  let offices;
  try {
    const res = await fetch(`https://api.postalpincode.in/pincode/${pincode}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return remember(pincode, null);
    offices = AnswerSchema.parse(await res.json())[0].PostOffice ?? [];
  } catch (err) {
    const { message, cause } = err as Error;
    console.warn("Pincode lookup failed:", (cause as Error | undefined)?.message ?? message.slice(0, 200));
    return remember(pincode, null);
  }
  if (offices.length === 0) return remember(pincode, false);
  // A pincode can span districts: take the one most delivering offices are in.
  const delivering = offices.filter((o) => o.DeliveryStatus === "Delivery");
  const counts = new Map<string, { n: number; place: PincodePlace }>();
  for (const o of delivering.length ? delivering : offices) {
    const key = `${o.District}|${o.State}`;
    const entry = counts.get(key) ?? { n: 0, place: { city: o.District, state: o.State } };
    entry.n++;
    counts.set(key, entry);
  }
  const { place } = [...counts.values()].sort((a, b) => b.n - a.n)[0];
  await prisma.pincodePlace.upsert({ where: { pincode }, create: { pincode, ...place }, update: place });
  return { found: true, place };
}

/** City (district) and state of a pincode. Only the pincode itself leaves the store. */
export async function findPlace(pincode: string): Promise<PlaceResult> {
  const saved = await prisma.pincodePlace.findUnique({ where: { pincode }, select: { city: true, state: true } });
  if (saved) return { found: true, place: saved };
  const miss = misses.get(pincode);
  if (miss && miss.until > Date.now()) return { found: miss.found, place: null };
  let task = running.get(pincode);
  if (!task) {
    task = ask(pincode).finally(() => running.delete(pincode));
    running.set(pincode, task);
  }
  return task;
}
