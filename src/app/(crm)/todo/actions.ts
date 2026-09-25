"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { requireUser } from "@/lib/dal";
import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { parseDateInput, todayInput } from "@/lib/format";
import { dateInput, firstIssue, formToObject, optionalText, requiredText, type FormState } from "@/lib/forms";

const priority = z.enum(["HIGH", "NORMAL", "LOW"]);

function refresh() {
  revalidatePath("/todo");
  // The menu badge counts open tasks
  revalidatePath("/", "layout");
}

const TaskSchema = z.object({
  text: requiredText("Γράψτε την εργασία."),
  dueDate: dateInput,
  priority,
  category: optionalText,
});

export async function addTask(_state: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = TaskSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const t = parsed.data;
  await db.task.create({ data: { ...t, dueDate: parseDateInput(t.dueDate), createdBy: user.name } });
  refresh();
  return { ok: "Προστέθηκε." };
}

export async function setTaskDone(taskId: string, done: boolean) {
  const user = await requireUser();
  await db.task.update({
    where: { id: taskId },
    data: done ? { doneAt: new Date(), doneBy: user.name } : { doneAt: null, doneBy: null },
  });
  refresh();
}

// Postpones an unfinished task to the day after today (or after its own date, if that is later).
// Repeating tasks can't be postponed: they come back by themselves on their next day.
export async function postponeTask(taskId: string) {
  await requireUser();
  const task = await db.task.findUniqueOrThrow({ where: { id: taskId } });
  if (task.recurringTaskId) return;
  const today = parseDateInput(todayInput());
  const from = task.dueDate > today ? task.dueDate : today;
  await db.task.update({ where: { id: taskId }, data: { dueDate: addDays(from, 1) } });
  refresh();
}

export async function deleteTask(taskId: string) {
  await requireUser();
  await db.task.delete({ where: { id: taskId } });
  refresh();
}

const RecurringSchema = z.object({
  text: requiredText("Γράψτε την εργασία."),
  priority,
  category: optionalText,
});

export async function addRecurringTask(_state: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = RecurringSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  // No weekday ticked = every day
  const weekdays = formData
    .getAll("weekdays")
    .map(Number)
    .filter((d) => Number.isInteger(d) && d >= 1 && d <= 7);
  await db.recurringTask.create({ data: { ...parsed.data, weekdays, createdBy: user.name } });
  refresh();
  return { ok: "Η επαναλαμβανόμενη εργασία προστέθηκε." };
}

export async function setRecurringActive(id: string, active: boolean) {
  await requireUser();
  await db.recurringTask.update({ where: { id }, data: { active } });
  refresh();
}

// Future unfinished copies go too; done and past ones stay as history
export async function deleteRecurringTask(id: string) {
  await requireUser();
  await db.$transaction([
    db.task.deleteMany({ where: { recurringTaskId: id, doneAt: null, dueDate: { gte: parseDateInput(todayInput()) } } }),
    db.recurringTask.delete({ where: { id } }),
  ]);
  refresh();
}
