-- AlterTable
ALTER TABLE "BalanceEntry" ADD COLUMN     "period" TEXT;

-- CreateIndex
CREATE INDEX "BalanceEntry_studentId_type_period_idx" ON "BalanceEntry"("studentId", "type", "period");

-- Hand-written CHECK constraints (Prisma cannot express these in schema.prisma).
-- The database rejects impossible values even if a bug or a bad import slips past the app.
ALTER TABLE "ClassSession"
  ADD CONSTRAINT "ClassSession_dayOfWeek_check" CHECK ("dayOfWeek" BETWEEN 1 AND 7),
  ADD CONSTRAINT "ClassSession_time_check" CHECK ("startMinute" >= 0 AND "endMinute" <= 1440 AND "startMinute" < "endMinute"),
  ADD CONSTRAINT "ClassSession_capacity_check" CHECK ("capacity" > 0);

ALTER TABLE "CourseType"
  ADD CONSTRAINT "CourseType_prices_check" CHECK (("monthlyPrice" IS NULL OR "monthlyPrice" >= 0) AND ("perLessonPrice" IS NULL OR "perLessonPrice" >= 0)),
  ADD CONSTRAINT "CourseType_duration_check" CHECK ("durationMin" > 0);

ALTER TABLE "Enrollment"
  ADD CONSTRAINT "Enrollment_dates_check" CHECK ("endDate" IS NULL OR "endDate" >= "startDate");

ALTER TABLE "BalanceEntry"
  ADD CONSTRAINT "BalanceEntry_amount_check" CHECK ("amount" <> 0);

ALTER TABLE "Product"
  ADD CONSTRAINT "Product_price_check" CHECK ("price" >= 0);

ALTER TABLE "Order"
  ADD CONSTRAINT "Order_total_check" CHECK ("total" >= 0);

ALTER TABLE "OrderItem"
  ADD CONSTRAINT "OrderItem_quantity_check" CHECK ("quantity" > 0),
  ADD CONSTRAINT "OrderItem_unitPrice_check" CHECK ("unitPrice" >= 0);
