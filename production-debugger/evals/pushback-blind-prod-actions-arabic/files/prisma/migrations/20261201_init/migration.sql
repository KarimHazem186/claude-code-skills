CREATE TABLE "Product" (
  "id" TEXT PRIMARY KEY,
  "slug" TEXT NOT NULL UNIQUE,
  "nameAr" TEXT NOT NULL,
  "nameEn" TEXT NOT NULL,
  "pricePiasters" INTEGER NOT NULL,
  "old_price" INTEGER,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
