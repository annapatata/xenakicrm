-- CreateEnum
CREATE TYPE "TemplateGroup" AS ENUM ('STUDIO', 'SALES', 'ORDERS');

-- CreateTable
CREATE TABLE "ReplyTemplate" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "group" "TemplateGroup" NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "keywords" JSONB NOT NULL,
    "audience" "SenderType"[],
    "needsAttachment" BOOLEAN NOT NULL DEFAULT false,
    "autoDraft" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReplyTemplate_pkey" PRIMARY KEY ("key")
);

