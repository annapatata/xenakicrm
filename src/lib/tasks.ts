import "server-only";
import type { TaskPriority } from "@/generated/prisma/enums";
import { isoWeekday } from "@/lib/dates";
import { db } from "@/lib/db";
import { parseDateInput, todayInput } from "@/lib/format";

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  HIGH: "🔴 Υψηλή",
  NORMAL: "Κανονική",
  LOW: "Χαμηλή",
};

export const PRIORITY_ORDER: Record<TaskPriority, number> = { HIGH: 0, NORMAL: 1, LOW: 2 };

// Task categories from the studio's own Excel task list (ΚΑΤΗΓΟΡΙΕΣ ΕΡΓΑΣΙΩΝ)
export const TASK_CATEGORIES = [
  "ΕΡΓΑΣΤΗΡΙΟ",
  "ΨΗΣΙΜΟ",
  "ΔΙΑΚΟΣΜΗΣΗ",
  "ΠΑΡΑΓΓΕΛΙΕΣ",
  "ΑΠΟΣΤΟΛΕΣ",
  "ΠΩΛΗΣΕΙΣ",
  "ΜΑΘΗΜΑΤΑ",
  "ΠΕΛΑΤΕΣ",
  "ΕΠΙΚΟΙΝΩΝΙΑ",
  "MARKETING",
  "ΠΡΟΜΗΘΕΙΕΣ",
  "ΠΛΗΡΩΜΕΣ",
  "ΕΞΟΔΑ",
  "ΔΙΟΙΚΗΤΙΚΑ",
  "ΣΥΝΤΗΡΗΣΗ",
  "ΑΛΛΑ",
];

// Repeating tasks are turned into real tasks for a day the first time that day is looked at.
// Past days are left alone so the history shows what was actually planned.
export async function ensureRecurringTasks(day: Date) {
  if (day < parseDateInput(todayInput())) return;
  const weekday = isoWeekday(day);
  const recurring = await db.recurringTask.findMany({ where: { active: true } });
  const due = recurring.filter((r) => r.weekdays.length === 0 || r.weekdays.includes(weekday));
  if (due.length === 0) return;
  await db.task.createMany({
    data: due.map((r) => ({
      text: r.text,
      priority: r.priority,
      category: r.category,
      dueDate: day,
      recurringTaskId: r.id,
      createdBy: r.createdBy,
    })),
    skipDuplicates: true,
  });
}

// Unfinished tasks for today and earlier (shown as a badge in the menu)
export async function countOpenTasks(): Promise<number> {
  const today = parseDateInput(todayInput());
  await ensureRecurringTasks(today);
  return db.task.count({ where: { doneAt: null, dueDate: { lte: today } } });
}
