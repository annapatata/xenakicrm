-- AlterTable
ALTER TABLE "OutgoingEmail" ADD COLUMN     "attachOrderId" TEXT,
ADD COLUMN     "attachmentName" TEXT;

-- AlterTable
ALTER TABLE "ReplyDraft" ADD COLUMN     "attachOrderId" TEXT,
ADD COLUMN     "attachmentName" TEXT;

-- AddForeignKey
ALTER TABLE "ReplyDraft" ADD CONSTRAINT "ReplyDraft_attachOrderId_fkey" FOREIGN KEY ("attachOrderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutgoingEmail" ADD CONSTRAINT "OutgoingEmail_attachOrderId_fkey" FOREIGN KEY ("attachOrderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

