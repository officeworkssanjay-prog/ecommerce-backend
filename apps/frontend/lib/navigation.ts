import { connection } from "next/server";
import type { Navigation } from "./types";

const EMPTY: Navigation = { header: [], footer: { columns: [], settings: null } };

/**
 * Header menu and footer for the root layout, read on every request so admin edits show at once.
 * If the API is unreachable the menus are simply hidden; the page itself reports the problem.
 */
export async function getNavigation(): Promise<Navigation> {
  await connection();
  const origin = process.env.BACKEND_ORIGIN || "http://localhost:1994";
  try {
    const res = await fetch(`${origin}/api/storefront/navigation`, { cache: "no-store", signal: AbortSignal.timeout(3000) });
    if (!res.ok) return EMPTY;
    const { data } = (await res.json()) as { data?: Navigation };
    return data ?? EMPTY;
  } catch {
    return EMPTY;
  }
}
