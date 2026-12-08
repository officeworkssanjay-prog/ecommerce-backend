/**
 * Load-test catalogue seed: ~1500 products, 8 brands and ~50 serviceable pincodes.
 * Refuses to run unless DATABASE_URL points at a database whose name contains "loadtest".
 *
 *   DATABASE_URL=postgresql://.../ecommerce_loadtest npx tsx scripts/loadtest/seed-catalog.ts
 */
import { PrismaClient, ProductType } from "@prisma/client";

const url = process.env.DATABASE_URL || "";
const dbName = url.split("/").pop()?.split("?")[0] || "";
if (!dbName.includes("loadtest")) {
  console.error(`Refusing to seed: database "${dbName}" is not a loadtest database.`);
  process.exit(1);
}

const prisma = new PrismaClient();

// Seeded random so a re-run makes the same catalogue.
let seed = 20261207;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)];
const between = (min: number, max: number) => Math.floor(min + rand() * (max - min + 1));

/** Products per category, split across its subcategories (weights optional). */
const PLAN: Record<string, { total: number; split?: Record<string, number>; price: [number, number]; image: string }> = {
  Bangles: { total: 300, price: [499, 18000], image: "/images/figma/cat-bangles.png" },
  Earrings: { total: 400, split: { Jhumkas: 200, Studs: 70, Hoops: 60, Chandbalis: 70 }, price: [299, 15000], image: "/images/figma/cat-earrings.png" },
  Necklaces: { total: 250, price: [999, 45000], image: "/images/figma/cat-necklaces.png" },
  Rings: { total: 150, price: [299, 12000], image: "/images/figma/cat-rings.png" },
  "Bridal Sets": { total: 120, price: [4999, 50000], image: "/images/figma/cat-bridal.png" },
  Mangalsutras: { total: 100, price: [1499, 25000], image: "/images/figma/cat-chains.png" },
  Bracelets: { total: 100, price: [499, 9000], image: "/images/figma/bestseller-4.png" },
  Anklets: { total: 80, price: [299, 6000], image: "/images/figma/cat-anklets.png" },
};

const STYLES = ["Kundan", "Polki", "Meenakari", "Temple", "Antique", "Oxidised", "Pearl", "American Diamond", "Jadau", "Rose Gold", "Filigree", "Ruby", "Emerald", "Rajwadi", "Moissanite", "Lakshmi", "Peacock", "Floral"];
const FINISH = ["Gold Plated", "Matte Gold", "Silver Tone", "Two Tone", "Antique Gold", "Rhodium"];
const NOUN: Record<string, string> = {
  "Bangle Sets": "Bangle Set", Cuffs: "Cuff Bangle", Kadas: "Kada", Kids: "Kids Set", Openable: "Openable Bangle",
  Jhumkas: "Jhumka", Studs: "Stud Earrings", Hoops: "Hoop Earrings", Chandbalis: "Chandbali",
  Chokers: "Choker", Layered: "Layered Necklace", Long: "Long Haar", Pendants: "Pendant",
  Adjustable: "Adjustable Ring", Bands: "Band Ring", "Solitaire Look": "Solitaire Ring", Statement: "Cocktail Ring",
  "Jadau Chokers": "Jadau Choker Set", "Maang Tikka": "Maang Tikka", "Necklace Sets": "Bridal Necklace Set",
  Short: "Short Mangalsutra", Chain: "Chain Bracelet", Charm: "Charm Bracelet", Cuff: "Cuff Bracelet",
  Payal: "Payal", Single: "Single Anklet",
};
const BRANDS = ["Sawariya Heritage", "Rajputana Craft", "Kanak Kala", "Moti Mahal", "Shringaar House", "Navratna Studio", "Chandni Chowk Atelier", "Swarn Rekha"];
const PINCODES: [string, string, string][] = [
  ["110001", "New Delhi", "Delhi"], ["400001", "Mumbai", "Maharashtra"], ["560001", "Bengaluru", "Karnataka"],
  ["600001", "Chennai", "Tamil Nadu"], ["700001", "Kolkata", "West Bengal"], ["500001", "Hyderabad", "Telangana"],
  ["411001", "Pune", "Maharashtra"], ["380001", "Ahmedabad", "Gujarat"], ["302001", "Jaipur", "Rajasthan"],
  ["226001", "Lucknow", "Uttar Pradesh"], ["452001", "Indore", "Madhya Pradesh"], ["462001", "Bhopal", "Madhya Pradesh"],
  ["800001", "Patna", "Bihar"], ["160017", "Chandigarh", "Chandigarh"], ["141001", "Ludhiana", "Punjab"],
  ["143001", "Amritsar", "Punjab"], ["682001", "Kochi", "Kerala"], ["695001", "Thiruvananthapuram", "Kerala"],
  ["641001", "Coimbatore", "Tamil Nadu"], ["625001", "Madurai", "Tamil Nadu"], ["530001", "Visakhapatnam", "Andhra Pradesh"],
  ["520001", "Vijayawada", "Andhra Pradesh"], ["751001", "Bhubaneswar", "Odisha"], ["781001", "Guwahati", "Assam"],
  ["834001", "Ranchi", "Jharkhand"], ["492001", "Raipur", "Chhattisgarh"], ["248001", "Dehradun", "Uttarakhand"],
  ["395003", "Surat", "Gujarat"], ["390001", "Vadodara", "Gujarat"], ["360001", "Rajkot", "Gujarat"],
  ["440001", "Nagpur", "Maharashtra"], ["422001", "Nashik", "Maharashtra"], ["431001", "Aurangabad", "Maharashtra"],
  ["403001", "Panaji", "Goa"], ["570001", "Mysuru", "Karnataka"], ["575001", "Mangaluru", "Karnataka"],
  ["282001", "Agra", "Uttar Pradesh"], ["221001", "Varanasi", "Uttar Pradesh"], ["208001", "Kanpur", "Uttar Pradesh"],
  ["250001", "Meerut", "Uttar Pradesh"], ["324001", "Kota", "Rajasthan"], ["313001", "Udaipur", "Rajasthan"],
  ["342001", "Jodhpur", "Rajasthan"], ["180001", "Jammu", "Jammu and Kashmir"], ["171001", "Shimla", "Himachal Pradesh"],
  ["121001", "Faridabad", "Haryana"], ["122001", "Gurugram", "Haryana"], ["201301", "Noida", "Uttar Pradesh"],
];
const GALLERY = ["/images/figma/bestseller-1.png", "/images/figma/bestseller-2.png", "/images/figma/bestseller-3.png", "/images/figma/bestseller-4.png"];

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const round = (n: number) => Math.round(n / 10) * 10 - 1; // ₹1,299 style prices

async function main() {
  console.log(`Seeding catalogue into ${dbName}`);

  // Brands
  const brandIds: string[] = [];
  for (const [i, name] of BRANDS.entries()) {
    const slug = `lt-${slugify(name)}`;
    const b = await prisma.brand.upsert({ where: { slug }, update: {}, create: { name, slug, isFeatured: i < 5 } });
    brandIds.push(b.id);
  }

  // Pincodes
  for (const [pincode, city, state] of PINCODES) {
    await prisma.serviceablePincode.upsert({
      where: { pincode },
      update: {},
      create: { pincode, city, state, deliveryDays: between(2, 7), codAvailable: true },
    });
  }

  // Products
  const categories = await prisma.category.findMany({ include: { subCategories: true } });
  let created = 0;
  for (const [catName, plan] of Object.entries(PLAN)) {
    const cat = categories.find((c) => c.name === catName);
    if (!cat) throw new Error(`Category not found: ${catName}`);
    const subs = cat.subCategories;
    const split = plan.split ?? Object.fromEntries(subs.map((s, i) => [s.name, Math.floor(plan.total / subs.length) + (i < plan.total % subs.length ? 1 : 0)]));

    const usedCodes = new Set<string>();
    for (const [subName, count] of Object.entries(split)) {
      const sub = subs.find((s) => s.name === subName);
      if (!sub) throw new Error(`Subcategory not found: ${catName} > ${subName}`);
      // 3-letter code; on a clash within the category (Chain / Charm) use first two letters + last letter
      const s = slugify(subName).replace(/-/g, "");
      let code = s.slice(0, 3);
      if (usedCodes.has(code)) code = s.slice(0, 2) + s.slice(-1);
      usedCodes.add(code);
      const prefix = `LT-${slugify(catName).slice(0, 3).toUpperCase()}-${code.toUpperCase()}`;

      const rows = [];
      for (let n = 1; n <= count; n++) {
        const name = `${pick(STYLES)} ${pick(FINISH)} ${NOUN[subName] ?? subName}`;
        const price = round(between(plan.price[0], plan.price[1]));
        const onOffer = rand() < 0.5;
        const r = rand();
        const productType: ProductType | null = r < 0.1 ? "NEW_ARRIVAL" : r < 0.15 ? "FEATURED_PRODUCT" : r < 0.2 ? "TOP_PRODUCT" : r < 0.25 ? "BEST_PRODUCT" : null;
        rows.push({
          categoryId: cat.id,
          subCategoryId: sub.id,
          brandId: pick(brandIds),
          name,
          slug: `${slugify(name)}-${slugify(prefix)}-${n}`,
          sku: `${prefix}-${String(n).padStart(4, "0")}`,
          thumbImage: plan.image,
          qty: rand() < 0.03 ? 0 : between(200, 600), // a few sold out, the rest plenty for 10k orders
          price,
          offerPrice: onOffer ? round(price * (0.7 + rand() * 0.2)) : null,
          productType,
          shortDescription: `Handcrafted ${name.toLowerCase()} for festive and everyday wear.`,
          longDescription: `A load-test product. ${name} in the ${catName} > ${subName} collection, finished by hand.`,
        });
      }
      await prisma.product.createMany({ data: rows, skipDuplicates: true });
      created += rows.length;
    }
  }

  // Gallery images, plus size variants on bangles and rings
  const ltProducts = await prisma.product.findMany({
    where: { sku: { startsWith: "LT-" } },
    select: { id: true, sku: true, imageGallery: { select: { id: true } }, variants: { select: { id: true } } },
  });
  const gallery = ltProducts.filter((p) => p.imageGallery.length === 0).flatMap((p) => [
    { productId: p.id, image: pick(GALLERY) },
    { productId: p.id, image: pick(GALLERY) },
  ]);
  await prisma.productImageGallery.createMany({ data: gallery });

  let variants = 0;
  for (const p of ltProducts) {
    if (p.variants.length) continue;
    const isBangle = p.sku!.startsWith("LT-BAN-") && !p.sku!.includes("-KID-");
    const isRing = p.sku!.startsWith("LT-RIN-") && !p.sku!.includes("-ADJ-");
    if (!isBangle && !isRing) continue;
    if (rand() < 0.5) continue; // half of them get sizes
    const sizes = isBangle ? ["2.4", "2.6", "2.8"] : ["10", "12", "14", "16"];
    await prisma.productVariant.create({
      data: {
        productId: p.id,
        name: "Size",
        items: { create: sizes.map((s, i) => ({ name: s, isDefault: i === 0, price: i === sizes.length - 1 ? 100 : 0 })) },
      },
    });
    variants++;
  }

  const counts = await prisma.$queryRaw<{ name: string; n: bigint }[]>`
    select c.name, count(p.id) as n from "Category" c left join "Product" p on p."categoryId" = c.id group by c.name order by c.name`;
  console.log(`Created ${created} products, ${gallery.length} gallery images, ${variants} size variants.`);
  console.table(counts.map((c) => ({ category: c.name, products: Number(c.n) })));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
