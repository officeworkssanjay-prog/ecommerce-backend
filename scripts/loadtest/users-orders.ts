/**
 * Load test through the real API: registers users (with an address each), places COD orders,
 * and runs an oversell race on one product. Writes results to scripts/loadtest/.data/.
 *
 *   DATABASE_URL=.../ecommerce_loadtest API=http://localhost:5100 \
 *     npx tsx scripts/loadtest/users-orders.ts [users|orders|oversell|all]
 *
 * The API must run against the same loadtest database with NODE_ENV=test (rate limits off).
 * Every test account uses the password below; it exists only in the loadtest database.
 */
import { PrismaClient } from "@prisma/client";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "fs";
import { join } from "path";

const API = process.env.API || "http://localhost:5100";
const USERS = Number(process.env.USERS || 1000);
const ORDERS = Number(process.env.ORDERS || 10000);
const CONCURRENCY = Number(process.env.CONCURRENCY || 40);
const PASSWORD = "LoadTest#2026";
const DATA = join(__dirname, ".data");

const dbName = (process.env.DATABASE_URL || "").split("/").pop()?.split("?")[0] || "";
if (!dbName.includes("loadtest")) {
  console.error(`Refusing to run: database "${dbName}" is not a loadtest database.`);
  process.exit(1);
}
const prisma = new PrismaClient();
mkdirSync(DATA, { recursive: true });

const pick = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
const between = (min: number, max: number) => Math.floor(min + Math.random() * (max - min + 1));
const FIRST = ["Aarav", "Priya", "Rohan", "Ananya", "Vikram", "Sneha", "Arjun", "Kavya", "Rahul", "Isha", "Karan", "Meera", "Aditya", "Pooja", "Siddharth", "Neha", "Yash", "Riya", "Manish", "Divya"];
const LAST = ["Sharma", "Verma", "Patel", "Gupta", "Singh", "Iyer", "Reddy", "Nair", "Joshi", "Mehta", "Agarwal", "Rao", "Kapoor", "Chopra", "Das", "Bose", "Jain", "Malhotra"];

type Result = { ok: boolean; status: number; ms: number; message?: string; body?: any };

async function call(method: string, path: string, body?: unknown, token?: string): Promise<Result> {
  const t0 = performance.now();
  try {
    const res = await fetch(API + path, {
      method,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json: any = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, ms: performance.now() - t0, message: json?.message, body: json };
  } catch (e: any) {
    return { ok: false, status: 0, ms: performance.now() - t0, message: `network: ${e?.cause?.code || e?.message}` };
  }
}

/** Runs tasks with a fixed number in flight; prints progress every 10%. */
async function pool<T>(count: number, label: string, task: (i: number) => Promise<T>): Promise<T[]> {
  const out: T[] = new Array(count);
  let next = 0, done = 0;
  const step = Math.max(1, Math.floor(count / 10));
  const worker = async () => {
    while (next < count) {
      const i = next++;
      out[i] = await task(i);
      if (++done % step === 0) console.log(`  ${label}: ${done}/${count}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, count) }, worker));
  return out;
}

function summarize(name: string, results: Result[], wallMs: number) {
  const ms = results.map((r) => r.ms).sort((a, b) => a - b);
  const p = (q: number) => Math.round(ms[Math.min(ms.length - 1, Math.floor(q * ms.length))]);
  const errors: Record<string, number> = {};
  for (const r of results.filter((r) => !r.ok)) {
    const key = `${r.status} ${r.message ?? ""}`.slice(0, 120);
    errors[key] = (errors[key] || 0) + 1;
  }
  const s = {
    name,
    total: results.length,
    ok: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
    wallSeconds: Math.round(wallMs / 100) / 10,
    perSecond: Math.round((results.length / wallMs) * 10000) / 10,
    p50: p(0.5), p95: p(0.95), p99: p(0.99), max: Math.round(ms[ms.length - 1] ?? 0),
    concurrency: CONCURRENCY,
    errors,
  };
  console.log(JSON.stringify(s, null, 2));
  return s;
}

const save = (file: string, data: unknown) => writeFileSync(join(DATA, file), JSON.stringify(data, null, 2));
const load = (file: string) => JSON.parse(readFileSync(join(DATA, file), "utf8"));

// ---------- users ----------
async function users() {
  console.log(`Registering ${USERS} users (concurrency ${CONCURRENCY})`);
  const pins = await prisma.serviceablePincode.findMany({ where: { status: true, codAvailable: true } });
  const stamp = Date.now().toString(36);
  const regResults: Result[] = [];
  const addrResults: Result[] = [];
  const t0 = performance.now();
  const accounts = await pool(USERS, "users", async (i) => {
    const name = `${pick(FIRST)} ${pick(LAST)}`;
    const email = `loadtest+${stamp}-${i}@example.test`;
    const reg = await call("POST", "/api/auth/register", { name, email, password: PASSWORD });
    regResults.push(reg);
    if (!reg.ok) return null;
    const token = reg.body.token as string;
    const pin = pick(pins);
    const addr = await call("POST", "/api/user/addresses", {
      name, email, phone: `9${between(100000000, 999999999)}`, country: "India",
      state: pin.state, city: pin.city, zipCode: pin.pincode,
      address: `${between(1, 400)}, ${pick(["MG Road", "Station Road", "Gandhi Nagar", "Civil Lines", "Sector " + between(1, 60)])}`,
      addressType: "home", isDefault: true,
    }, token);
    addrResults.push(addr);
    if (!addr.ok) return null;
    return { email, token, addressId: addr.body.data?.id as string };
  });
  const wall = performance.now() - t0;
  const good = accounts.filter(Boolean);
  save("users.json", good);
  const summary = { register: summarize("register", regResults, wall), address: summarize("address", addrResults, wall), usable: good.length };
  save("result-users.json", summary);
  if (good.length && !good[0]!.addressId) throw new Error("Address response had no id; check the response shape");
}

// ---------- retry addresses for users whose address failed ----------
async function fixAddresses() {
  const missing = await prisma.user.findMany({ where: { email: { startsWith: "loadtest+" }, addresses: { none: {} } }, select: { email: true, name: true } });
  console.log(`${missing.length} test users have no address; logging in and adding one`);
  const pins = await prisma.serviceablePincode.findMany({ where: { status: true, codAvailable: true } });
  const accounts = existsSync(join(DATA, "users.json")) ? (load("users.json") as { email: string; token: string; addressId: string }[]) : [];
  const results: Result[] = [];
  const t0 = performance.now();
  await pool(missing.length, "addresses", async (i) => {
    const u = missing[i];
    const login = await call("POST", "/api/auth/login", { email: u.email, password: PASSWORD });
    results.push(login);
    if (!login.ok) return;
    const pin = pick(pins);
    const addr = await call("POST", "/api/user/addresses", {
      name: u.name, email: u.email, phone: `9${between(100000000, 999999999)}`, country: "India",
      state: pin.state, city: pin.city, zipCode: pin.pincode, address: `${between(1, 400)}, Station Road`, addressType: "home", isDefault: true,
    }, login.body.token);
    results.push(addr);
    if (addr.ok) accounts.push({ email: u.email, token: login.body.token, addressId: addr.body.data.id });
  });
  summarize("fix-addresses (login + address)", results, performance.now() - t0);
  save("users.json", accounts);
  console.log(`users.json now has ${accounts.length} usable accounts`);
}

// ---------- orders ----------
async function catalogue() {
  const products = await prisma.product.findMany({
    where: { sku: { startsWith: "LT-" }, status: true, qty: { gt: 0 } },
    select: { id: true, variants: { select: { items: { select: { id: true } } } } },
  });
  return products;
}

async function orders() {
  const accounts = load("users.json") as { token: string; addressId: string }[];
  const products = await catalogue();
  console.log(`Placing ${ORDERS} COD orders from ${accounts.length} users over ${products.length} products (concurrency ${CONCURRENCY})`);
  const t0 = performance.now();
  const results = await pool(ORDERS, "orders", async () => {
    const user = pick(accounts);
    const lines = Array.from({ length: between(1, 4) }, () => {
      const p = pick(products);
      const opts = p.variants[0]?.items;
      return {
        productId: p.id,
        qty: between(1, 3),
        ...(opts?.length && Math.random() < 0.6 ? { variants: { Size: pick(opts).id } } : {}),
      };
    });
    return call("POST", "/api/order/checkout", {
      items: lines, addressId: user.addressId, paymentMethod: "COD", giftWrap: Math.random() < 0.1,
    }, user.token);
  });
  const summary = summarize("checkout", results, performance.now() - t0);
  save("result-orders.json", summary);
}

// ---------- oversell race ----------
async function oversell() {
  const accounts = load("users.json") as { token: string; addressId: string }[];
  const target = await prisma.product.findFirst({ where: { sku: { startsWith: "LT-NEC-" }, variants: { none: {} }, qty: { gt: 0 } } });
  if (!target) throw new Error("No product for the oversell test");
  const STOCK = 10, BUYERS = 100;
  await prisma.product.update({ where: { id: target.id }, data: { qty: STOCK } });
  console.log(`Oversell race: ${BUYERS} buyers at once for "${target.name}" with ${STOCK} in stock`);
  const t0 = performance.now();
  const results = await Promise.all(
    Array.from({ length: BUYERS }, (_, i) => {
      const u = accounts[i % accounts.length];
      return call("POST", "/api/order/checkout", { items: [{ productId: target.id, qty: 1 }], addressId: u.addressId, paymentMethod: "COD" }, u.token);
    })
  );
  const after = await prisma.product.findUniqueOrThrow({ where: { id: target.id } });
  const placed = await prisma.orderProduct.aggregate({ where: { productId: target.id, order: { createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) } } }, _sum: { qty: true } });
  const summary = {
    ...summarize("oversell", results, performance.now() - t0),
    product: target.name, startStock: STOCK, stockAfter: after.qty,
    passed: results.filter((r) => r.ok).length === STOCK && after.qty === 0,
    unitsOrderedInLast10Min: placed._sum.qty,
  };
  console.log(`Result: ${summary.ok} orders succeeded, stock now ${after.qty} -> ${summary.passed ? "PASS" : "FAIL"}`);
  save("result-oversell.json", summary);
}

async function main() {
  const mode = process.argv[2] || "all";
  if (mode === "users" || mode === "all") await users();
  if (mode === "fix-addresses") await fixAddresses();
  if (mode === "orders" || mode === "all") await orders();
  if (mode === "oversell" || mode === "all") await oversell();
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
