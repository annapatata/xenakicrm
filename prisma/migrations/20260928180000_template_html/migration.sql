-- AlterTable
ALTER TABLE "ReplyDraft" ADD COLUMN     "html" TEXT;

-- AlterTable
ALTER TABLE "ReplyTemplate" ADD COLUMN     "html" TEXT;

-- CreateTable
CREATE TABLE "TemplateImage" (
    "id" TEXT NOT NULL,
    "templateKey" TEXT NOT NULL,
    "cid" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "TemplateImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TemplateImage_templateKey_cid_key" ON "TemplateImage"("templateKey", "cid");

-- AddForeignKey
ALTER TABLE "TemplateImage" ADD CONSTRAINT "TemplateImage_templateKey_fkey" FOREIGN KEY ("templateKey") REFERENCES "ReplyTemplate"("key") ON DELETE CASCADE ON UPDATE CASCADE;

