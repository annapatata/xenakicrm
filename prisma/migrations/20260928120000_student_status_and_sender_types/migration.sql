-- CreateEnum
CREATE TYPE "StudentStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'INTERESTED');

-- CreateEnum
CREATE TYPE "SenderType" AS ENUM ('STUDENT', 'POSSIBLE_STUDENT', 'BUYER', 'POSSIBLE_BUYER', 'ACCOUNTING', 'SUPPLIER', 'POSSIBLE_SPAM', 'SPAM');

-- Student.active -> Student.status (keeps existing active/inactive values)
ALTER TABLE "Student"
ADD COLUMN     "contactedAt" TIMESTAMP(3),
ADD COLUMN     "status" "StudentStatus" NOT NULL DEFAULT 'ACTIVE';
UPDATE "Student" SET "status" = 'INACTIVE' WHERE "active" = false;
ALTER TABLE "Student" DROP COLUMN "active";

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "senderType" "SenderType";

-- CreateTable
CREATE TABLE "SenderRule" (
    "email" TEXT NOT NULL,
    "type" "SenderType" NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SenderRule_pkey" PRIMARY KEY ("email")
);

-- CreateIndex
CREATE INDEX "Message_senderType_receivedAt_idx" ON "Message"("senderType", "receivedAt");

-- CreateIndex
CREATE INDEX "Student_status_idx" ON "Student"("status");

-- Sender type for mail already in the CRM (new mail is typed when it arrives)
UPDATE "Message" m SET "senderType" = CASE
    WHEN s."status" = 'INTERESTED' THEN 'POSSIBLE_STUDENT'::"SenderType"
    WHEN s."id" IS NOT NULL THEN 'STUDENT'::"SenderType"
    WHEN m2."buyerId" IS NOT NULL THEN 'BUYER'::"SenderType"
    WHEN l."type" IN ('POSSIBLE_BUYER', 'COLLABORATOR') THEN 'POSSIBLE_BUYER'::"SenderType"
    WHEN EXISTS (SELECT 1 FROM unnest(m2."reasons") r WHERE r LIKE 'μαζική%') THEN 'POSSIBLE_SPAM'::"SenderType"
    WHEN COALESCE(m2."subject", '') ~* '(τιμολογ|φπα|ααδε|gsis|myoffice|my office|mydata|λογιστ|invoice)' THEN 'ACCOUNTING'::"SenderType"
    WHEN COALESCE(m2."subject", '') ~* '(παραγγελ|συνεργασ|b2b|προσφορ)' THEN 'POSSIBLE_BUYER'::"SenderType"
    WHEN l."type" = 'POSSIBLE_STUDENT' THEN 'POSSIBLE_STUDENT'::"SenderType"
    WHEN m2."categories" && ARRAY['SCHEDULE', 'CLASS_INFO', 'PRICES', 'WHEEL', 'CHILDREN', 'TRIAL_REQUEST']::"MessageCategory"[] THEN 'POSSIBLE_STUDENT'::"SenderType"
    WHEN m2."categories" && ARRAY['PRODUCT_INQUIRY', 'ORDER', 'COLLABORATION']::"MessageCategory"[] THEN 'POSSIBLE_BUYER'::"SenderType"
    ELSE NULL
END
FROM "Message" m2
LEFT JOIN "Student" s ON s."id" = m2."studentId"
LEFT JOIN "Lead" l ON l."id" = m2."leadId"
WHERE m2."id" = m."id";
