-- Adds "Home" as the first header item, unless the store already has a link to the home page.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "MenuItem" WHERE "location" = 'HEADER' AND "parentId" IS NULL AND "url" = '/') THEN
    UPDATE "MenuItem" SET "serial" = "serial" + 1 WHERE "location" = 'HEADER' AND "parentId" IS NULL;
    INSERT INTO "MenuItem" ("id", "location", "label", "url", "serial", "updatedAt")
    VALUES (gen_random_uuid()::text, 'HEADER', 'Home', '/', 1, CURRENT_TIMESTAMP);
  END IF;
END $$;
