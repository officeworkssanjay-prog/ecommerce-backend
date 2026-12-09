-- CreateEnum
CREATE TYPE "ShipmentStatus" AS ENUM ('NEW', 'AWB_ASSIGNED', 'PICKUP_SCHEDULED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'UNDELIVERED', 'RTO_INITIATED', 'RTO_DELIVERED', 'DELIVERED', 'CANCELED', 'LOST');

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "breadthCm" DECIMAL(6,1),
ADD COLUMN     "heightCm" DECIMAL(6,1),
ADD COLUMN     "lengthCm" DECIMAL(6,1),
ADD COLUMN     "weightGrams" INTEGER;

-- CreateTable
CREATE TABLE "Shipment" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'SHIPROCKET',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "providerOrderId" TEXT,
    "providerShipmentId" TEXT,
    "awb" TEXT,
    "courierId" INTEGER,
    "courierName" TEXT,
    "status" "ShipmentStatus" NOT NULL DEFAULT 'NEW',
    "providerStatus" TEXT,
    "weightGrams" INTEGER NOT NULL,
    "lengthCm" DECIMAL(6,1) NOT NULL,
    "breadthCm" DECIMAL(6,1) NOT NULL,
    "heightCm" DECIMAL(6,1) NOT NULL,
    "shippingCharge" DECIMAL(12,2),
    "labelUrl" TEXT,
    "manifestUrl" TEXT,
    "trackUrl" TEXT,
    "pickupScheduledAt" TIMESTAMP(3),
    "pickupToken" TEXT,
    "etd" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "returnedAt" TIMESTAMP(3),
    "ndrReason" TEXT,
    "ndrAttempts" INTEGER NOT NULL DEFAULT 0,
    "ndrAction" TEXT,
    "ndrActionAt" TIMESTAMP(3),
    "codRemittedAt" TIMESTAMP(3),
    "codRemittedAmount" DECIMAL(12,2),
    "codRemittanceRef" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "lastEventAt" TIMESTAMP(3),
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Shipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShipmentEvent" (
    "id" TEXT NOT NULL,
    "shipmentId" TEXT NOT NULL,
    "status" "ShipmentStatus",
    "providerStatus" TEXT NOT NULL,
    "activity" TEXT,
    "location" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "source" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShipmentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShippingSetting" (
    "id" TEXT NOT NULL DEFAULT 'main',
    "provider" TEXT NOT NULL DEFAULT 'MANUAL',
    "pickupLocation" TEXT,
    "pickupPincode" TEXT,
    "defaultWeightGrams" INTEGER NOT NULL DEFAULT 250,
    "packagingWeightGrams" INTEGER NOT NULL DEFAULT 100,
    "defaultLengthCm" DECIMAL(6,1) NOT NULL DEFAULT 15,
    "defaultBreadthCm" DECIMAL(6,1) NOT NULL DEFAULT 12,
    "defaultHeightCm" DECIMAL(6,1) NOT NULL DEFAULT 6,
    "autoShipOnReady" BOOLEAN NOT NULL DEFAULT false,
    "checkServiceability" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShippingSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IntegrationToken" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntegrationToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PincodeServiceability" (
    "pincode" TEXT NOT NULL,
    "prepaid" BOOLEAN NOT NULL,
    "cod" BOOLEAN NOT NULL,
    "deliveryDays" INTEGER,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PincodeServiceability_pkey" PRIMARY KEY ("pincode")
);

-- CreateIndex
CREATE UNIQUE INDEX "Shipment_awb_key" ON "Shipment"("awb");

-- CreateIndex
CREATE INDEX "Shipment_orderId_idx" ON "Shipment"("orderId");

-- CreateIndex
CREATE INDEX "Shipment_status_active_idx" ON "Shipment"("status", "active");

-- CreateIndex
CREATE INDEX "Shipment_lastSyncedAt_idx" ON "Shipment"("lastSyncedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ShipmentEvent_dedupeKey_key" ON "ShipmentEvent"("dedupeKey");

-- CreateIndex
CREATE INDEX "ShipmentEvent_shipmentId_occurredAt_idx" ON "ShipmentEvent"("shipmentId", "occurredAt");

-- AddForeignKey
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShipmentEvent" ADD CONSTRAINT "ShipmentEvent_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "Shipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- An order has at most one shipment in progress at a time.
CREATE UNIQUE INDEX "Shipment_orderId_active_key" ON "Shipment"("orderId") WHERE "active";

-- Parcel sizes must be positive when given.
ALTER TABLE "Product" ADD CONSTRAINT "Product_parcel_positive" CHECK (
  ("weightGrams" IS NULL OR "weightGrams" > 0) AND ("lengthCm" IS NULL OR "lengthCm" > 0) AND
  ("breadthCm" IS NULL OR "breadthCm" > 0) AND ("heightCm" IS NULL OR "heightCm" > 0)
);
