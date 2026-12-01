import type { NavLink } from "@/lib/types";

/** How well a menu link matches the current URL: -1 = no match, otherwise the number of query params it pins down. */
function matchScore(url: string | null, pathname: string, params: { get(name: string): string | null }): number {
  if (!url?.startsWith("/")) return -1;
  const [path, query = ""] = url.split("#")[0].split("?");
  if (path !== pathname) return -1;
  const wanted = [...new URLSearchParams(query)];
  return wanted.every(([key, value]) => params.get(key) === value) ? wanted.length : -1;
}

/** Id of the header item for the current page: the most specific link wins, then a highlighted one (e.g. Sale). */
export function activeNavId(items: NavLink[], pathname: string, params: { get(name: string): string | null }): string | null {
  let best: { id: string; score: number } | null = null;
  for (const item of items) {
    const raw = Math.max(...[item, ...(item.children ?? [])].map((l) => matchScore(l.url, pathname, params)));
    if (raw < 0) continue;
    const score = raw + (item.highlight ? 0.5 : 0);
    if (!best || score > best.score) best = { id: item.id, score };
  }
  return best?.id ?? null;
}
