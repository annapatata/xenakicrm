-- CreateEnum
CREATE TYPE "MessageCategory" AS ENUM ('SCHEDULE', 'CLASS_INFO', 'PRICES', 'WHEEL', 'CHILDREN', 'TRIAL_REQUEST', 'PRODUCT_INQUIRY', 'ORDER', 'COLLABORATION');

-- CreateEnum
CREATE TYPE "MessageStatus" AS ENUM ('NEW', 'DRAFTED', 'REPLIED', 'IGNORED');

-- CreateEnum
CREATE TYPE "DraftStatus" AS ENUM ('DRAFT', 'SENT', 'DISCARDED');

-- CreateTable
CREATE TABLE "Message" (
    "id" TEXT NOT NULL,
    "channel" "Channel" NOT NULL,
    "externalId" TEXT NOT NULL,
    "mailbox" TEXT,
    "uid" INTEGER,
    "fromEmail" TEXT,
    "fromName" TEXT,
    "toEmail" TEXT,
    "subject" TEXT,
    "bodyText" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "inReplyTo" TEXT,
    "references" TEXT,
    "isStudio" BOOLEAN NOT NULL,
    "categories" "MessageCategory"[],
    "reasons" TEXT[],
    "manuallyClassified" BOOLEAN NOT NULL DEFAULT false,
    "status" "MessageStatus" NOT NULL DEFAULT 'NEW',
    "studentId" TEXT,
    "buyerId" TEXT,
    "leadId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReplyDraft" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "toEmail" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "template" TEXT,
    "status" "DraftStatus" NOT NULL DEFAULT 'DRAFT',
    "sentAt" TIMESTAMP(3),
    "sentBy" TEXT,
    "sentMessageId" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReplyDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MailSyncState" (
    "mailbox" TEXT NOT NULL,
    "uidValidity" BIGINT NOT NULL,
    "lastUid" INTEGER NOT NULL,
    "lastSyncAt" TIMESTAMP(3) NOT NULL,
    "lastError" TEXT,

    CONSTRAINT "MailSyncState_pkey" PRIMARY KEY ("mailbox")
);

-- CreateIndex
CREATE INDEX "Message_isStudio_receivedAt_idx" ON "Message"("isStudio", "receivedAt");

-- CreateIndex
CREATE INDEX "Message_fromEmail_idx" ON "Message"("fromEmail");

-- CreateIndex
CREATE UNIQUE INDEX "Message_channel_externalId_key" ON "Message"("channel", "externalId");

-- CreateIndex
CREATE INDEX "ReplyDraft_messageId_idx" ON "ReplyDraft"("messageId");

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "Buyer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReplyDraft" ADD CONSTRAINT "ReplyDraft_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;
