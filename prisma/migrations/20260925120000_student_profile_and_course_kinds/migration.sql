-- CreateEnum
CREATE TYPE "ReferralSource" AS ENUM ('FRIEND', 'WEBSITE', 'INSTAGRAM', 'FACEBOOK', 'EXHIBITION', 'OTHER');

-- CreateEnum
CREATE TYPE "StudentGoal" AS ENUM ('ART_THERAPY', 'HOBBY', 'PROFESSIONAL', 'LOVE_OF_ART', 'CREATIVE_TIME', 'NONE');

-- CreateEnum
CREATE TYPE "ShowWorkConsent" AS ENUM ('YES', 'MAYBE', 'NO');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "CourseKind" ADD VALUE 'SEMINAR';
ALTER TYPE "CourseKind" ADD VALUE 'SCHOOL_GROUP';
ALTER TYPE "CourseKind" ADD VALUE 'GROUP';
ALTER TYPE "CourseKind" ADD VALUE 'DROP_IN';

-- DropForeignKey
ALTER TABLE "TrialLesson" DROP CONSTRAINT "TrialLesson_sessionId_fkey";

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "allergies" TEXT,
ADD COLUMN     "area" TEXT,
ADD COLUMN     "emergencyName" TEXT,
ADD COLUMN     "emergencyPhone" TEXT,
ADD COLUMN     "emergencyPhone2" TEXT,
ADD COLUMN     "experience" TEXT,
ADD COLUMN     "goal" "StudentGoal",
ADD COLUMN     "legacyId" TEXT,
ADD COLUMN     "occupation" TEXT,
ADD COLUMN     "phone2" TEXT,
ADD COLUMN     "referralSource" "ReferralSource",
ADD COLUMN     "seasons" TEXT[],
ADD COLUMN     "showWork" "ShowWorkConsent",
ADD COLUMN     "socialHandle" TEXT;

-- AlterTable
ALTER TABLE "TrialLesson" ALTER COLUMN "sessionId" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Student_legacyId_key" ON "Student"("legacyId");

-- CreateIndex
CREATE INDEX "Student_seasons_idx" ON "Student" USING GIN ("seasons");

-- AddForeignKey
ALTER TABLE "TrialLesson" ADD CONSTRAINT "TrialLesson_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ClassSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

