# Hosting progress: Sawariya Jewels

Last updated: 2026-12-03

Yeh file batati hai ki app ko local chalane aur online host (Vercel + Neon) karne ka kaam kahan tak pahuncha hai.

---

## 1. Local par app chalana

### Tareeka
```bash
# 1. Docker Desktop chalu kariye, phir database container start kariye
docker start ecommerce_postgres        # Postgres, port 5433

# 2. Project folder mein
npm run dev
```

| Kya | Link |
|---|---|
| Website (store) | http://localhost:3000 |
| Admin panel | http://localhost:3000/admin |
| API | http://localhost:5000 |

Seed accounts (sirf development ke liye):

| Role | Email | Password |
|---|---|---|
| Admin | `admin@sawariyajewels.com` | `admin123` |
| Buyer | `collector@gmail.com` | `user123` |

### 2026-12-03 ko aayi dikkat aur uska hal
- **Dikkat:** app start nahi ho raha tha, kyunki database (Docker container) band tha aur Docker ka engine start nahi ho raha tha.
- **Wajah:** C: drive lagbhag full hai (sirf ~2 GB free, 99% bhari). Docker Desktop ka auto-update jagah ki kami se fail hua (*"Insufficient disk space for update. Available: 2120 MB, Required: 3464 MB"*). Docker har start par "Update Failed" dialog dikhakar ruk jaata hai.
- **Hal:** dialog mein **Continue** dabaya, phir `docker start ecommerce_postgres` aur `npm run dev`. Database ne pichla adhoora shutdown khud recover kar liya aur koi data nahi gaya.
- **Pakka hal (abhi baaki hai):** C: drive par kam se kam 5–10 GB jagah khaali karni hai. Tab tak Docker har baar yahi dialog dikhayega.

---

## 2. Hosting ke liye code mein badlav (ho chuka hai ✅)

**Commit:** `0d494f5` "feat: prepare backend and frontend for Vercel hosting". Yeh branch `sanjay-2026-12-02` par GitHub mein push ho chuka hai. Commit se pehle backend aur frontend dono ka typecheck chala, koi error nahi aaya.

| File | Badlav |
|---|---|
| `apps/backend/vercel.json` | Vercel build setting: Prisma generate, phir `database` aur `shared-types` packages build |
| `apps/frontend/vercel.json` | Vercel build setting: frontend build (turbo) |
| `apps/backend/src/app.ts` | `export default app`, taaki Vercel Express app ko function ki tarah chala sake |
| `apps/backend/src/config/env.ts` | Nayi setting `BLOB_READ_WRITE_TOKEN` |
| `apps/backend/src/controllers/upload.controller.ts` | Token ho toh images **Vercel Blob** mein save hoti hain, warna local `uploads` folder mein |
| `apps/backend/package.json` | Naya package `@vercel/blob` |
| Upload limit (backend + frontend) | 5MB se **4MB**, kyunki Vercel 4.5MB se badi request nahi leta |

---

## 3. Hosting plan (abhi baaki hai ⏳)

```
Browser ──► Frontend (Vercel) ── /api/* ──► Backend API (Vercel) ──► Neon Postgres
                                                  └── images ──► Vercel Blob
```

### Step 1: Neon database ⏳ (user karega)
1. https://neon.tech par sign up kariye.
2. **Create project**: name `sawariya-jewels`, Postgres **16**, region **AWS Asia Pacific (Singapore)**.
3. **Connect** se do connection string copy kariye:
   - **Pooled** (host mein `-pooler`): Vercel ke liye
   - **Direct** (pooling off): migrations ke liye
4. Yeh URL kisi se share mat kariye, inme password hai.

### Step 2: Tables aur data ⏳
```bash
npm run db:generate
npm run db:migrate:deploy      # DATABASE_URL = Neon direct URL
```
Data ke liye ek option chunna hai:
- **A.** `npm run db:seed`: naya sample data
- **B.** Local Docker database ka data `pg_dump` se Neon mein copy karna

Local uploaded photos (`apps/backend/uploads`) Vercel par nahi jaayengi. Live hone ke baad un products ki photos admin se dobara upload karni hongi.

### Step 3: Backend on Vercel ⏳
- Repo import kariye. Project name `sawariya-api`, **Root Directory `apps/backend`**.
- Environment variables:

| Naam | Value |
|---|---|
| `DATABASE_URL` | Neon pooled URL + `&pgbouncer=true&connection_limit=1` |
| `JWT_SECRET` | 32+ random characters (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) |
| `FRONTEND_URL` | Step 5 mein bharna hai |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | optional. Inke bina sirf Cash on Delivery chalega. |

- Deploy kariye. Phir **Storage → Blob** banakar project se jodiye (`BLOB_READ_WRITE_TOKEN` apne aap jud jaata hai) aur **Redeploy** kariye.
- Check: `https://<backend>.vercel.app/api/storefront/products` par JSON aana chahiye.
- Note: Express wala backend asli Vercel par abhi tak test nahi hua hai. Build fail ho toh build log dekhiye.

### Step 4: Frontend on Vercel ⏳
- Wahi repo dobara import kariye. Project name `sawariya`, **Root Directory `apps/frontend`**.

| Naam | Value |
|---|---|
| `BACKEND_ORIGIN` | `https://<backend>.vercel.app` (aakhir mein `/` nahi) |
| `NEXT_PUBLIC_CURRENCY_CODE` | `INR` |
| `NEXT_PUBLIC_LOCALE` | `en-IN` |

### Step 5: Dono ko jodna ⏳
- Backend mein `FRONTEND_URL = https://<frontend>.vercel.app` daaliye, phir Redeploy kariye.

### Step 6: Live check ⏳
- Home page, products aur product detail page
- Admin login aur photo upload (Blob mein jaani chahiye)
- Test order (Cash on Delivery)
- **Admin password badalna** (seed wala `admin123` hata dena hai)

### Baad mein (optional)
- Apna domain: Vercel → frontend project → Settings → Domains
- Razorpay live keys

---

## 4. Agla kaam
1. C: drive par jagah khaali kariye.
2. Neon project banakar dono connection URL dijiye.
3. Data ke liye option A (sample) ya B (local data) chuniye.
4. Branch `sanjay-2026-12-02` ko `main` mein merge kariye, ya Vercel mein yahi branch chuniye.
