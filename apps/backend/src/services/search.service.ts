import { Prisma } from "@ecommerce/database";
import type { Db } from "./pricing.service";

const splitTerms = (search: string) => search.trim().split(/\s+/).filter(Boolean);
/** "bangles" also finds "Bangle". */
const stem = (term: string) => (term.length > 4 && /[^s]s$/i.test(term) ? term.slice(0, -1) : term);

/** Every word must appear somewhere: name, description, SKU, category or brand. */
export function searchWhere(search: string): Prisma.ProductWhereInput[] {
  return splitTerms(search).map((term) => {
    const has = { contains: stem(term), mode: "insensitive" as const };
    return {
      OR: [
        { name: has },
        { shortDescription: has },
        { sku: has },
        { category: { name: has } },
        { subCategory: { name: has } },
        { childCategory: { name: has } },
        { brand: { name: has } },
      ],
    };
  });
}

/** Edit distance where swapping two neighbouring letters counts as one mistake. */
export function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** Replaces misspelt words by the closest word used in the catalogue; null when there is nothing to correct. */
export async function correctSpelling(db: Db, search: string): Promise<string | null> {
  const active = { where: { status: true }, select: { name: true } } as const;
  const lists = await Promise.all([db.product.findMany(active), db.category.findMany(active), db.subCategory.findMany(active), db.childCategory.findMany(active), db.brand.findMany(active)]);
  const counts = new Map<string, number>();
  for (const { name } of lists.flat()) for (const w of name.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []) counts.set(w, (counts.get(w) ?? 0) + 1);
  const words = [...counts.keys()];

  let changed = false;
  const fixed = splitTerms(search.toLowerCase()).map((term) => {
    const base = stem(term);
    if (base.length < 4 || /\d/.test(base) || words.some((w) => w.includes(base))) return term;
    const limit = base.length < 6 ? 1 : 2;
    let best: { word: string; distance: number } | null = null;
    for (const word of words) {
      if (Math.abs(word.length - base.length) > limit) continue;
      const distance = editDistance(base, word);
      if (distance > limit) continue;
      if (!best || distance < best.distance || (distance === best.distance && counts.get(word)! > counts.get(best.word)!)) best = { word, distance };
    }
    if (!best) return term;
    changed = true;
    return best.word;
  });
  return changed ? fixed.join(" ") : null;
}
