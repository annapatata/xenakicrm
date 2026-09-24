/*
  Warnings:

  - You are about to drop the `Makeup` table. If the table is not empty, all the data it contains will be lost.

*/
-- CreateEnum
CREATE TYPE "AttendeeRole" AS ENUM ('REGULAR', 'MAKEUP', 'EVENT');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('EXPECTED', 'PRESENT', 'ABSENT');

-- DropForeignKey
ALTER TABLE "Makeup" DROP CONSTRAINT "Makeup_makeupSessionId_fkey";

-- DropForeignKey
ALTER TABLE "Makeup" DROP CONSTRAINT "Makeup_originalSessionId_fkey";

-- DropForeignKey
ALTER TABLE "Makeup" DROP CONSTRAINT "Makeup_studentId_fkey";

-- DropTable
DROP TABLE "Makeup";

-- CreateTable
CREATE TABLE "Lesson" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT,
    "courseTypeId" TEXT,
    "title" TEXT,
    "date" DATE NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "capacity" INTEGER NOT NULL,
    "cancelled" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lesson_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonAttendee" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "role" "AttendeeRole" NOT NULL,
    "status" "AttendanceStatus" NOT NULL DEFAULT 'EXPECTED',
    "makeupForId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LessonAttendee_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Lesson_date_idx" ON "Lesson"("date");

-- CreateIndex
CREATE UNIQUE INDEX "Lesson_sessionId_date_key" ON "Lesson"("sessionId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "LessonAttendee_makeupForId_key" ON "LessonAttendee"("makeupForId");

-- CreateIndex
CREATE INDEX "LessonAttendee_studentId_idx" ON "LessonAttendee"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "LessonAttendee_lessonId_studentId_key" ON "LessonAttendee"("lessonId", "studentId");

-- AddForeignKey
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ClassSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_courseTypeId_fkey" FOREIGN KEY ("courseTypeId") REFERENCES "CourseType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonAttendee" ADD CONSTRAINT "LessonAttendee_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonAttendee" ADD CONSTRAINT "LessonAttendee_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonAttendee" ADD CONSTRAINT "LessonAttendee_makeupForId_fkey" FOREIGN KEY ("makeupForId") REFERENCES "LessonAttendee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written CHECK constraints (Prisma cannot express these in schema.prisma)
ALTER TABLE "Lesson"
  ADD CONSTRAINT "Lesson_time_check" CHECK ("startMinute" >= 0 AND "endMinute" <= 1440 AND "startMinute" < "endMinute"),
  ADD CONSTRAINT "Lesson_capacity_check" CHECK ("capacity" > 0),
  -- One-off events (no weekly class) must have a title
  ADD CONSTRAINT "Lesson_event_title_check" CHECK ("sessionId" IS NOT NULL OR "title" IS NOT NULL);

ALTER TABLE "LessonAttendee"
  -- A makeup always points to the absence it replaces, and only makeups do
  ADD CONSTRAINT "LessonAttendee_makeup_link_check" CHECK (("role" = 'MAKEUP') = ("makeupForId" IS NOT NULL));
