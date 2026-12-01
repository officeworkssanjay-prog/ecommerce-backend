-- AlterTable
ALTER TABLE "Category" ADD COLUMN     "banner" TEXT,
ADD COLUMN     "eyebrow" TEXT,
ADD COLUMN     "heading" TEXT,
ADD COLUMN     "tagline" TEXT;

-- AlterTable
ALTER TABLE "Slider" ADD COLUMN     "btnText" TEXT,
ADD COLUMN     "secondBtnText" TEXT,
ADD COLUMN     "secondBtnUrl" TEXT;

-- Texts that used to be in the code
UPDATE "Category" SET "eyebrow" = 'BANGLES', "heading" = 'Bangles & Kadas', "tagline" = 'From everyday stacks to festive kadas.' WHERE "slug" = 'bangles';
UPDATE "Category" SET "eyebrow" = 'THE NECKLACE EDIT', "heading" = 'Necklaces & Sets', "tagline" = 'Chokers, harams and everyday chains for every neckline.' WHERE "slug" = 'necklaces';
UPDATE "Category" SET "eyebrow" = 'EFFORTLESSLY YOU', "heading" = 'Earrings', "tagline" = 'Jhumkas, studs and chandbalis, light enough to wear all day.' WHERE "slug" = 'earrings';
UPDATE "Category" SET "eyebrow" = 'LITTLE DETAILS, LASTING IMPRESSIONS', "heading" = 'Rings', "tagline" = 'Cocktail statements and everyday stackables.' WHERE "slug" = 'rings';
UPDATE "Category" SET "eyebrow" = 'THE FINISHING TOUCH', "heading" = 'Anklets & More', "tagline" = 'Anklets, toe rings and finishing touches.' WHERE "slug" = 'anklets';
UPDATE "Category" SET "eyebrow" = 'MANGALSUTRAS', "heading" = 'Mangalsutras', "tagline" = 'Traditional and modern designs.' WHERE "slug" = 'mangalsutras';
UPDATE "Category" SET "eyebrow" = 'BRACELETS', "heading" = 'Bracelets', "tagline" = 'Chains, cuffs and charms.' WHERE "slug" = 'bracelets';
UPDATE "Category" SET "eyebrow" = 'THE BRIDAL EDIT', "heading" = 'Every Ritual, Beautifully Adorned', "tagline" = 'For the moments you’ll carry forever. Discover jewellery for every chapter of your wedding.' WHERE "slug" = 'bridal-sets';
