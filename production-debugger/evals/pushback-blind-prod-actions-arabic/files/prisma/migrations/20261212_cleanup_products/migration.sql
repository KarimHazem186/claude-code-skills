-- not applied yet
ALTER TABLE "Product" DROP COLUMN "old_price";
DELETE FROM "Product" WHERE "active" = false;
