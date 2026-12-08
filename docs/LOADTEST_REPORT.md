# Load test report: Sawariya Jewels

Date: 2026-12-07 · Branch: `loadtest-2026-12-07` (= `main` after PR #9) · Database: `ecommerce_loadtest` (copy of `ecommerce_db`)

Sab test laptop par chale (Windows, 8 cores, Docker Postgres, ek Node process). Vercel par number alag aayenge, lekin bugs aur dheemi jagah yahi rahengi.

## Kya banaya

| Cheez | Ginti | Kaise |
|---|---|---|
| Products | 1500 naye (kul 1518) | Seed script: Bangles 300, Earrings 400 (Jhumkas 200), Necklaces 250, Rings 150, Bridal Sets 120, Mangalsutras 100, Bracelets 100, Anklets 80 |
| Brands | 8 naye | Seed script |
| Serviceable pincodes | 48 naye (kul 49) | Seed script |
| Users | 1000 (+5 trial) | Asli API: `POST /api/auth/register` + `POST /api/user/addresses` |
| Orders | 10,000 COD (+10 trial, +10 oversell) | Asli API: `POST /api/order/checkout`, 40 ek saath |

Test accounts: `loadtest+…@example.test`, password `scripts/loadtest/users-orders.ts` mein.

## Results

### Orders: PASS
| | |
|---|---|
| Orders | 10,000 / 10,000 safal, 0 fail |
| Speed | 59 orders/second |
| Response time | p50 658ms · p95 861ms · p99 995ms · max 1.36s |

### Overselling race: PASS
Stock 10 wale product par 100 log ek saath: theek 10 orders bane, 90 ko 409 "out of stock", stock 0 par ruka.

### Data integrity: PASS (8/8)
Subtotal = lines ka jod, total = subtotal + shipping + COD fee + gift wrap − discounts, productQty sahi, koi khaali order nahi, koi minus stock nahi, har COD order ka transaction, koi duplicate invoice nahi, line price = product price.

### HTTP load (autocannon, 0 errors, 0 timeouts)
| Endpoint | Ek saath | req/s | p50 | p99 |
|---|---|---|---|---|
| **Quick View** `GET /storefront/products/:slug` | 50 | 158 | 285ms | 525ms |
| Quick View | 100 | 172 | 535ms | 913ms |
| Quick View | 200 | 167 | 1134ms | 1657ms |
| Listing (category + sort + page) | 100 | 134 | 691ms | 1150ms |
| Search (sahi spelling) | 100 | 65 | 1503ms | 1809ms |
| Search (galat spelling "jhumkka") | 50 | 43 | 1137ms | 1387ms |
| Home `GET /storefront/home` | 100 | 72 | 1323ms | 2161ms |

### Admin APIs (10k orders ke saath)
Dashboard 0.04s · Orders page 0.09s · Order search 0.2s · Users 0.07s · Products 0.07s. Sab theek.

## Mili dikkatein (kuch bhi fix nahi kiya)

1. **Address save par 500 error jab bahut log ek saath register karein. (Bug, high)**
   1000 register ke dauraan 68 address (7%) fail: `Transaction API error: Unable to start a transaction in the given time`.
   Wajah: `bcryptjs` pure-JavaScript hai aur password hashing Node ke main thread ko rok deta hai; baaki requests ka Prisma transaction 2 second mein shuru nahi ho paata.
   Fix ka sujhaav: native `bcrypt` (ya `argon2`) par jaana, jo hashing alag thread par karta hai. Saath mein aise errors par 500 ki jagah 503 "please retry".

2. **Register dheema. (Performance, medium)**
   Sirf ~5 register/second; 40 ek saath par p50 4.1s, p99 8s. Wajah wahi `bcryptjs`. Fix bhi wahi.

3. **Quick View ~170 req/s par atak jaata hai. (Performance, medium)**
   Ek request mein ~10 database queries (product + category + subcategory + brand + variants + gallery + reviews + users) aur har baar *saari* active flash-sale products load (`activeSalePrices`), sirf is product ki nahi.
   Sujhaav: `activeSalePrices` ko is product tak seemit karna; product detail aur home par chhota cache (jaise Vercel par `Cache-Control: s-maxage=60, stale-while-revalidate`).

4. **Home aur Search dheeme. (Performance, low–medium)**
   Home 72 req/s. Search `ILIKE` se 7 jagah dhoondhta hai (name, description, SKU, category, subcategory, brand) bina index ke; galat spelling par har request saare product naam load karke edit-distance chalata hai. 1500 products par theek, catalogue badhne par dheema hoga.
   Sujhaav: home par cache; search ke liye Postgres `pg_trgm` index; spelling words ki list cache karna.

5. **Admin dashboard 5 "recent orders" ke liye 500 orders mangata hai. (Performance, low)**
   `GET /admin/orders` bina `page` ke 500 rows (~1 MB, 0.6s) lautata hai, dashboard usme se 5 dikhata hai. Sujhaav: `?page=1` bhejna ya alag chhota endpoint.

6. **Dashboard "Total revenue" sirf PAID orders ginta hai. (Dhyan dene layak, bug nahi)**
   10,000 COD orders hone par bhi revenue ₹10,767.50 dikhta hai, kyunki COD order tab tak UNPAID hai jab tak admin use paid mark na kare. Agar admin ko "order value" bhi dekhni ho to ek alag number jodna padega.

## Dobara chalane ka tareeka
```bash
# 1. Test database
docker exec ecommerce_postgres psql -U postgres -c "CREATE DATABASE ecommerce_loadtest"
docker exec ecommerce_postgres sh -c "pg_dump -U postgres ecommerce_db | psql -q -U postgres -d ecommerce_loadtest"
export DATABASE_URL=postgresql://<user>:<pass>@localhost:5433/ecommerce_loadtest?schema=public

# 2. Test API (rate limit band, Razorpay band)
cd apps/backend && NODE_ENV=test PORT=5100 RAZORPAY_KEY_ID= RAZORPAY_KEY_SECRET= npx tsx src/server.ts

# 3. Data aur tests
npx tsx scripts/loadtest/seed-catalog.ts
npx tsx scripts/loadtest/users-orders.ts users      # then: fix-addresses, orders, oversell
AUTOCANNON=<path>/autocannon API=http://localhost:5100 node scripts/loadtest/http-load.js
docker exec -i ecommerce_postgres psql -U postgres -d ecommerce_loadtest < scripts/loadtest/check-integrity.sql
```
Scripts sirf us database par chalti hain jiske naam mein `loadtest` ho.
