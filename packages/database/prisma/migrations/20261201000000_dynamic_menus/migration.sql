-- CreateEnum
CREATE TYPE "MenuLocation" AS ENUM ('HEADER', 'FOOTER');
-- CreateTable
CREATE TABLE "MenuItem" (
    "id" TEXT NOT NULL,
    "location" "MenuLocation" NOT NULL,
    "parentId" TEXT,
    "label" TEXT NOT NULL,
    "url" TEXT,
    "highlight" BOOLEAN NOT NULL DEFAULT false,
    "serial" INTEGER NOT NULL DEFAULT 1,
    "status" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MenuItem_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "FooterSetting" (
    "id" TEXT NOT NULL DEFAULT 'main',
    "brandName" TEXT NOT NULL,
    "tagline" TEXT,
    "newsletterTitle" TEXT,
    "newsletterText" TEXT,
    "instagramUrl" TEXT,
    "facebookUrl" TEXT,
    "youtubeUrl" TEXT,
    "copyright" TEXT,
    "paymentMethods" TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FooterSetting_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE INDEX "MenuItem_location_parentId_serial_idx" ON "MenuItem"("location", "parentId", "serial");
-- AddForeignKey
ALTER TABLE "MenuItem" ADD CONSTRAINT "MenuItem_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "MenuItem"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- Menu rules
ALTER TABLE "MenuItem" ADD CONSTRAINT "MenuItem_serial_check" CHECK ("serial" >= 0);
ALTER TABLE "MenuItem" ADD CONSTRAINT "MenuItem_parent_check" CHECK ("parentId" IS NULL OR "parentId" <> "id");

-- Starting content: the links and texts that used to be hard-coded, so the live store looks the same after the upgrade.
INSERT INTO "MenuItem" ("id", "location", "label", "url", "highlight", "serial", "updatedAt")
SELECT gen_random_uuid()::text, 'HEADER'::"MenuLocation", v.label, v.url, v.highlight, v.serial, CURRENT_TIMESTAMP
FROM (VALUES
  ('Bangles', '/products?category=bangles', false, 1),
  ('Necklace', '/products?category=necklaces', false, 2),
  ('Earrings', '/products?category=earrings', false, 3),
  ('Rings', '/products?category=rings', false, 4),
  ('Bridal', '/products?category=bridal-sets', false, 5),
  ('Anklets & Others', '/products?category=anklets', false, 6),
  ('Sale', '/products?sale=true', true, 7)
) AS v(label, url, highlight, serial);

INSERT INTO "MenuItem" ("id", "location", "label", "serial", "updatedAt")
SELECT gen_random_uuid()::text, 'FOOTER'::"MenuLocation", v.label, v.serial, CURRENT_TIMESTAMP
FROM (VALUES ('Shop', 1), ('Discover', 2), ('Help', 3), ('Company', 4)) AS v(label, serial);

INSERT INTO "MenuItem" ("id", "location", "parentId", "label", "url", "serial", "updatedAt")
SELECT gen_random_uuid()::text, p."location", p."id", v.label, v.url, v.serial, CURRENT_TIMESTAMP
FROM (VALUES
  ('HEADER', 'Anklets & Others', 'Anklets', '/products?category=anklets', 1),
  ('HEADER', 'Anklets & Others', 'Mangalsutras', '/products?category=mangalsutras', 2),
  ('HEADER', 'Anklets & Others', 'Bracelets', '/products?category=bracelets', 3),
  ('FOOTER', 'Shop', 'Bangles', '/products?category=bangles', 1),
  ('FOOTER', 'Shop', 'Necklace', '/products?category=necklaces', 2),
  ('FOOTER', 'Shop', 'Earrings', '/products?category=earrings', 3),
  ('FOOTER', 'Shop', 'Rings', '/products?category=rings', 4),
  ('FOOTER', 'Shop', 'Bridal', '/products?category=bridal-sets', 5),
  ('FOOTER', 'Shop', 'Anklets & Others', '/products?category=anklets', 6),
  ('FOOTER', 'Discover', 'New Arrivals', '/products?sort=newest', 1),
  ('FOOTER', 'Discover', 'Bestsellers', '/products?sort=popular', 2),
  ('FOOTER', 'Discover', 'Sale', '/products?sale=true', 3),
  ('FOOTER', 'Discover', 'Gift Cards', '/gift-cards', 4),
  ('FOOTER', 'Help', 'Track Order', '/order-track', 1),
  ('FOOTER', 'Help', 'Returns', '/returns', 2),
  ('FOOTER', 'Help', 'Shipping', '/shipping', 3),
  ('FOOTER', 'Help', 'Jewellery Care', '/jewellery-care', 4),
  ('FOOTER', 'Help', 'FAQs', '/faqs', 5),
  ('FOOTER', 'Company', 'Our Story', '/about', 1),
  ('FOOTER', 'Company', 'Contact', '/contact', 2),
  ('FOOTER', 'Company', 'Careers', '/careers', 3),
  ('FOOTER', 'Company', 'Privacy', '/privacy', 4),
  ('FOOTER', 'Company', 'Terms', '/terms', 5)
) AS v(location, parent, label, url, serial)
JOIN "MenuItem" p ON p."location"::text = v.location AND p."label" = v.parent AND p."parentId" IS NULL;

INSERT INTO "FooterSetting" ("id", "brandName", "tagline", "newsletterTitle", "newsletterText", "instagramUrl", "facebookUrl", "youtubeUrl", "copyright", "paymentMethods", "updatedAt")
VALUES ('main', 'Sawariya Jewels', 'Elegant jewellery, affordable price. Handcrafted with love for the modern Indian woman.', 'Be the First to Know', 'Get early access to new collections and exclusive offers.', 'https://instagram.com', 'https://facebook.com', 'https://youtube.com', 'Sawariya Jewels', ARRAY['UPI', 'VISA', 'Mastercard', 'RuPay', 'COD'], CURRENT_TIMESTAMP);
