-- AlterTable
ALTER TABLE "ProductVariantItem" ADD COLUMN     "stock" INTEGER;

-- CreateTable
CREATE TABLE "StoreContent" (
    "id" TEXT NOT NULL DEFAULT 'main',
    "data" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoreContent_pkey" PRIMARY KEY ("id")
);
