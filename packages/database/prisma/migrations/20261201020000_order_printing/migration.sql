-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "courierName" TEXT,
ADD COLUMN     "gstPercent" DECIMAL(5,2),
ADD COLUMN     "trackingNumber" TEXT;

-- AlterTable
ALTER TABLE "GeneralSetting" ADD COLUMN     "gstPercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
ADD COLUMN     "gstin" TEXT,
ADD COLUMN     "hsnCode" TEXT,
ADD COLUMN     "legalName" TEXT;
