-- CreateTable
CREATE TABLE "DisplayItem" (
    "id" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT,

    CONSTRAINT "DisplayItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DisplayItem_productId_idx" ON "DisplayItem"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "DisplayItem_section_productId_key" ON "DisplayItem"("section", "productId");

-- AddForeignKey
ALTER TABLE "DisplayItem" ADD CONSTRAINT "DisplayItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
