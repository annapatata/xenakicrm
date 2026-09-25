-- CreateEnum
CREATE TYPE "SaleType" AS ENUM ('WHOLESALE', 'RETAIL');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('BANK', 'CASH', 'CARD', 'OTHER');

-- AlterEnum
BEGIN;
CREATE TYPE "OrderStatus_new" AS ENUM ('QUOTE', 'CONFIRMED', 'READY', 'SHIPPED', 'CANCELLED');
ALTER TABLE "public"."Order" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Order" ALTER COLUMN "status" TYPE "OrderStatus_new" USING ("status"::text::"OrderStatus_new");
ALTER TYPE "OrderStatus" RENAME TO "OrderStatus_old";
ALTER TYPE "OrderStatus_new" RENAME TO "OrderStatus";
DROP TYPE "public"."OrderStatus_old";
ALTER TABLE "Order" ALTER COLUMN "status" SET DEFAULT 'QUOTE';
COMMIT;

-- AlterTable
ALTER TABLE "Buyer" DROP COLUMN "firstName",
DROP COLUMN "lastName",
ADD COLUMN     "businessType" TEXT,
ADD COLUMN     "category" TEXT,
ADD COLUMN     "city" TEXT,
ADD COLUMN     "companyName" TEXT,
ADD COLUMN     "contactPerson" TEXT,
ADD COLUMN     "country" TEXT,
ADD COLUMN     "email2" TEXT,
ADD COLUMN     "legacyKey" TEXT,
ADD COLUMN     "name" TEXT NOT NULL,
ADD COLUMN     "occupation" TEXT,
ADD COLUMN     "phone2" TEXT,
ADD COLUMN     "purpose" TEXT,
ADD COLUMN     "saleType" "SaleType",
ADD COLUMN     "shippingInfo" TEXT,
ADD COLUMN     "source" TEXT,
ADD COLUMN     "taxOffice" TEXT,
ADD COLUMN     "vatNumber" TEXT,
ADD COLUMN     "vatRate" DECIMAL(4,2) NOT NULL DEFAULT 0.24;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "deliveryDate" DATE,
ADD COLUMN     "deliveryTerms" TEXT,
ADD COLUMN     "depositAmount" DECIMAL(10,2),
ADD COLUMN     "invoiceDate" TIMESTAMP(3),
ADD COLUMN     "invoiceNumber" TEXT,
ADD COLUMN     "myDataMark" TEXT,
ADD COLUMN     "netTotal" DECIMAL(10,2) NOT NULL,
ADD COLUMN     "number" TEXT,
ADD COLUMN     "productionDays" INTEGER,
ADD COLUMN     "saleType" "SaleType" NOT NULL DEFAULT 'WHOLESALE',
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL,
ADD COLUMN     "vatAmount" DECIMAL(10,2) NOT NULL,
ADD COLUMN     "vatRate" DECIMAL(4,2) NOT NULL DEFAULT 0.24,
ALTER COLUMN "status" SET DEFAULT 'QUOTE';

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "color" TEXT,
ADD COLUMN     "discountPercent" DECIMAL(5,4) NOT NULL DEFAULT 0,
ADD COLUMN     "finish" TEXT,
ADD COLUMN     "lineTotal" DECIMAL(10,2) NOT NULL;

-- AlterTable
ALTER TABLE "Product" DROP COLUMN "price",
ADD COLUMN     "catalogRef" TEXT,
ADD COLUMN     "clay" TEXT,
ADD COLUMN     "color" TEXT,
ADD COLUMN     "depthCm" DECIMAL(6,1),
ADD COLUMN     "description" TEXT,
ADD COLUMN     "finish" TEXT,
ADD COLUMN     "firingTemp" INTEGER,
ADD COLUMN     "heightCm" DECIMAL(6,1),
ADD COLUMN     "packaging" TEXT,
ADD COLUMN     "retailPrice" DECIMAL(10,2) NOT NULL,
ADD COLUMN     "series" TEXT,
ADD COLUMN     "story" TEXT,
ADD COLUMN     "technique" TEXT,
ADD COLUMN     "type" TEXT,
ADD COLUMN     "weightGrams" INTEGER,
ADD COLUMN     "wholesalePrice" DECIMAL(10,2),
ADD COLUMN     "widthCm" DECIMAL(6,1);

-- CreateTable
CREATE TABLE "OrderPayment" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "date" DATE NOT NULL,
    "method" "PaymentMethod" NOT NULL DEFAULT 'BANK',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderPayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OrderPayment_orderId_idx" ON "OrderPayment"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "Buyer_legacyKey_key" ON "Buyer"("legacyKey");

-- CreateIndex
CREATE INDEX "Buyer_name_idx" ON "Buyer"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Order_number_key" ON "Order"("number");

-- CreateIndex
CREATE INDEX "Order_status_idx" ON "Order"("status");

-- CreateIndex
CREATE INDEX "Product_category_idx" ON "Product"("category");

-- AddForeignKey
ALTER TABLE "OrderPayment" ADD CONSTRAINT "OrderPayment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

