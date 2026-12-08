/**
 * HTTP load test with autocannon: Quick View (product detail), product listing, search, home.
 * Each request picks a random product/category, so the database is really hit rather than one cached row.
 *
 *   AUTOCANNON=/path/to/node_modules/autocannon DATABASE_URL=.../ecommerce_loadtest \
 *     API=http://localhost:5100 node scripts/loadtest/http-load.js
 *
 * Results go to scripts/loadtest/.data/result-http.json.
 */
const { PrismaClient } = require("@prisma/client");
const { writeFileSync, mkdirSync } = require("fs");
const { join } = require("path");
const autocannon = require(process.env.AUTOCANNON || "autocannon");

const API = process.env.API || "http://localhost:5100";
const SITE = process.env.SITE || "";
const SHORT = Number(process.env.SECONDS || 30);
const LONG = Number(process.env.QV_SECONDS || 60);

const dbName = (process.env.DATABASE_URL || "").split("/").pop().split("?")[0];
if (!dbName.includes("loadtest")) {
  console.error(`Refusing to run: database "${dbName}" is not a loadtest database.`);
  process.exit(1);
}

const pick = (a) => a[Math.floor(Math.random() * a.length)];

function run(title, url, connections, duration, nextPath) {
  return new Promise((resolve, reject) => {
    const inst = autocannon(
      {
        url,
        connections,
        duration,
        timeout: 20,
        requests: nextPath ? [{ setupRequest: (req) => ({ ...req, path: nextPath() }) }] : undefined,
      },
      (err, r) => {
        if (err) return reject(err);
        const out = {
          title,
          connections,
          seconds: duration,
          requests: r.requests.total,
          perSecond: Math.round(r.requests.average),
          p50: r.latency.p50,
          p90: r.latency.p90,
          p99: r.latency.p99,
          max: r.latency.max,
          status2xx: r["2xx"],
          non2xx: r.non2xx,
          errors: r.errors,
          timeouts: r.timeouts,
        };
        console.log(`${title.padEnd(42)} c=${String(connections).padStart(3)}  ${String(out.perSecond).padStart(5)} req/s  p50 ${out.p50}ms  p99 ${out.p99}ms  non2xx ${out.non2xx}  errors ${out.errors}  timeouts ${out.timeouts}`);
        resolve(out);
      }
    );
    autocannon.track(inst, { renderProgressBar: false, renderResultsTable: false, renderLatencyTable: false });
  });
}

async function main() {
  const prisma = new PrismaClient();
  const products = await prisma.product.findMany({ where: { status: true }, select: { slug: true } });
  const cats = await prisma.category.findMany({ where: { status: true }, select: { slug: true } });
  await prisma.$disconnect();
  const slugs = products.map((p) => p.slug);
  const words = ["jhumka", "kundan", "bangle", "polki", "ring", "choker", "pearl", "temple", "payal", "kada"];
  console.log(`${slugs.length} products, ${cats.length} categories\n`);

  const quickView = () => `/api/storefront/products/${encodeURIComponent(pick(slugs))}`;
  const listing = () => `/api/storefront/products?category=${pick(cats).slug}&page=${1 + Math.floor(Math.random() * 5)}&sort=${pick(["recommended", "newest", "price_low", "price_high", "popular"])}`;
  const search = () => `/api/storefront/products?search=${pick(words)}`;

  const results = [];
  for (const c of [50, 100, 200]) results.push(await run("Quick View  GET /storefront/products/:slug", API, c, LONG, quickView));
  results.push(await run("Listing     GET /storefront/products?category", API, 100, SHORT, listing));
  results.push(await run("Search      GET /storefront/products?search", API, 100, SHORT, search));
  results.push(await run("Home        GET /storefront/home", API, 100, SHORT, () => "/api/storefront/home"));
  if (SITE) results.push(await run("Store page  GET / (Next.js)", SITE, 20, SHORT, () => "/"));

  mkdirSync(join(__dirname, ".data"), { recursive: true });
  writeFileSync(join(__dirname, ".data", "result-http.json"), JSON.stringify(results, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
