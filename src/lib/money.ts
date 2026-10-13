import "server-only";
import type { PaymentMethod } from "@/generated/prisma/enums";
import { monthBounds, periodOf, shiftPeriod } from "@/lib/dates";
import { db } from "@/lib/db";
import { fullName } from "@/lib/format";

// Suggested in the category box; any other text is accepted too
export const EXPENSE_CATEGORIES = [
  "Πρώτες ύλες",
  "Ενοίκιο",
  "Ρεύμα / Νερό",
  "Μισθοδοσία",
  "Εξοπλισμός",
  "Συσκευασία / Αποστολές",
  "Διαφήμιση",
  "Λογιστής / Φόροι",
  "Λοιπά",
];
export const INCOME_CATEGORIES = ["Bazaar / Έκθεση", "Workshop", "Λοιπά"];

// Income from the two places money is already recorded, plus the manual entries
export type Source = "STUDENTS" | "ORDERS" | "OTHER";
export const SOURCE_LABELS: Record<Source, string> = {
  STUDENTS: "Μαθήματα",
  ORDERS: "Παραγγελίες",
  OTHER: "Άλλα έσοδα",
};

export type Transaction = {
  id: string;
  date: Date;
  // Positive = money in, negative = money out
  amount: number;
  source: Source | "EXPENSE";
  label: string;
  description: string | null;
  method: PaymentMethod | null;
  href: string | null;
  // Only manual entries can be deleted here
  manual: boolean;
};

async function transactionsBetween(start: Date, end: Date): Promise<Transaction[]> {
  const range = { gte: start, lte: end };
  const [studentPayments, orderPayments, entries] = await Promise.all([
    db.balanceEntry.findMany({
      where: { type: "PAYMENT", date: range },
      include: { student: { select: { id: true, firstName: true, lastName: true } } },
    }),
    db.orderPayment.findMany({
      where: { date: range },
      include: { order: { select: { id: true, number: true, buyer: { select: { name: true } } } } },
    }),
    db.moneyEntry.findMany({ where: { date: range } }),
  ]);

  const all: Transaction[] = [
    ...studentPayments.map((p) => ({
      id: p.id,
      date: p.date,
      // Payments are stored negative in the student ledger (they lower what is owed)
      amount: -Number(p.amount),
      source: "STUDENTS" as const,
      label: fullName(p.student),
      description: p.description,
      method: null,
      href: `/students/${p.student.id}`,
      manual: false,
    })),
    ...orderPayments.map((p) => ({
      id: p.id,
      date: p.date,
      amount: Number(p.amount),
      source: "ORDERS" as const,
      label: `${p.order.buyer.name}${p.order.number ? ` · #${p.order.number}` : ""}`,
      description: p.notes,
      method: p.method,
      href: `/orders/${p.order.id}`,
      manual: false,
    })),
    ...entries.map((e) => ({
      id: e.id,
      date: e.date,
      amount: e.direction === "INCOME" ? Number(e.amount) : -Number(e.amount),
      source: e.direction === "INCOME" ? ("OTHER" as const) : ("EXPENSE" as const),
      label: e.category,
      description: e.description,
      method: e.method,
      href: null,
      manual: true,
    })),
  ];
  return all.sort((a, b) => b.date.getTime() - a.date.getTime() || b.amount - a.amount);
}

export type MonthSummary = {
  period: string;
  income: number;
  expenses: number;
  profit: number;
  incomeBySource: Record<Source, number>;
  expensesByCategory: [string, number][];
};

const cents = (n: number) => Math.round(n * 100) / 100;

function summarize(period: string, transactions: Transaction[]): MonthSummary {
  const incomeBySource: Record<Source, number> = { STUDENTS: 0, ORDERS: 0, OTHER: 0 };
  const byCategory = new Map<string, number>();
  let income = 0;
  let expenses = 0;
  for (const t of transactions) {
    if (t.source === "EXPENSE") {
      expenses -= t.amount;
      byCategory.set(t.label, (byCategory.get(t.label) ?? 0) - t.amount);
    } else {
      income += t.amount;
      incomeBySource[t.source] += t.amount;
    }
  }
  for (const k of Object.keys(incomeBySource) as Source[]) incomeBySource[k] = cents(incomeBySource[k]);
  return {
    period,
    income: cents(income),
    expenses: cents(expenses),
    profit: cents(income - expenses),
    incomeBySource,
    expensesByCategory: [...byCategory].map(([c, v]) => [c, cents(v)] as [string, number]).sort((a, b) => b[1] - a[1]),
  };
}

export async function getMonth(period: string) {
  const { start, end } = monthBounds(period);
  const transactions = await transactionsBetween(start, end);
  return { transactions, summary: summarize(period, transactions) };
}

// The `months` months ending with `period`, newest first
export async function getMonthlyOverview(period: string, months: number): Promise<MonthSummary[]> {
  const first = shiftPeriod(period, -(months - 1));
  const transactions = await transactionsBetween(monthBounds(first).start, monthBounds(period).end);
  return Array.from({ length: months }, (_, i) => {
    const p = shiftPeriod(period, -i);
    return summarize(p, transactions.filter((t) => periodOf(t.date) === p));
  });
}
