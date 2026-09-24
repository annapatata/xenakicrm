// Pure billing rules, kept free of DB access so they are easy to test

import { formatPeriod } from "@/lib/format";

export type MonthlyEnrollment = {
  id: string;
  courseName: string;
  sessionLabel: string;
  monthlyPrice: number;
};

export type Charge = {
  type: "MONTHLY_FEE" | "DISCOUNT";
  amount: number;
  description: string;
};

const toCents = (n: number) => Math.round(n * 100);

// One MONTHLY_FEE per monthly enrollment. A student with more than one monthly
// enrollment gets the multi-class discount on the total, as a separate DISCOUNT line.
export function buildMonthlyCharges(
  enrollments: MonthlyEnrollment[],
  period: string,
  discountPercent: number,
): Charge[] {
  const month = formatPeriod(period);
  const charges: Charge[] = enrollments.map((e) => ({
    type: "MONTHLY_FEE",
    amount: e.monthlyPrice,
    description: `Συνδρομή ${month} · ${e.courseName} (${e.sessionLabel})`,
  }));

  if (enrollments.length > 1 && discountPercent > 0) {
    const totalCents = enrollments.reduce((sum, e) => sum + toCents(e.monthlyPrice), 0);
    const discountCents = Math.round((totalCents * discountPercent) / 100);
    charges.push({
      type: "DISCOUNT",
      amount: -discountCents / 100,
      description: `Έκπτωση ${discountPercent}% για ${enrollments.length} τμήματα · ${month}`,
    });
  }
  return charges;
}

// Charges are positive (the student owes), payments and discounts negative
export const LEDGER_SIGN = {
  MONTHLY_FEE: 1,
  LESSON_FEE: 1,
  ANNUAL_REGISTRATION: 1,
  DISCOUNT: -1,
  PAYMENT: -1,
  ADJUSTMENT: 1,
} as const;

export const LEDGER_LABELS: Record<keyof typeof LEDGER_SIGN, string> = {
  MONTHLY_FEE: "Μηνιαία συνδρομή",
  LESSON_FEE: "Μάθημα",
  ANNUAL_REGISTRATION: "Ετήσια εγγραφή",
  DISCOUNT: "Έκπτωση",
  PAYMENT: "Πληρωμή",
  ADJUSTMENT: "Διόρθωση",
};
