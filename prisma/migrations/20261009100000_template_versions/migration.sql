-- CreateTable
CREATE TABLE "ReplyTemplateVersion" (
    "id" TEXT NOT NULL,
    "templateKey" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "html" TEXT,
    "replacedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReplyTemplateVersion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReplyTemplateVersion_templateKey_createdAt_idx" ON "ReplyTemplateVersion"("templateKey", "createdAt");

-- AddForeignKey
ALTER TABLE "ReplyTemplateVersion" ADD CONSTRAINT "ReplyTemplateVersion_templateKey_fkey" FOREIGN KEY ("templateKey") REFERENCES "ReplyTemplate"("key") ON DELETE CASCADE ON UPDATE CASCADE;

