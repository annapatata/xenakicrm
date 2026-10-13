-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "productionDepthCm" DECIMAL(6,1),
ADD COLUMN     "productionHeightCm" DECIMAL(6,1),
ADD COLUMN     "productionNotes" TEXT,
ADD COLUMN     "productionWidthCm" DECIMAL(6,1);

