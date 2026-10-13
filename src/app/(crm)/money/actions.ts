"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { requireAdmin } from "@/lib/dal";
import { db } from "@/lib/db";
import { parseDateInput } from "@/lib/format";
import { dateInput, firstIssue, formToObject, money, optionalText, requiredText, type FormState } from "@/lib/forms";

const EntrySchema = z.object({
  direction: z.enum(["INCOME", "EXPENSE"]),
  amount: money("Μη έγκυρο ποσό (π.χ. 90 ή 12,50).").transform(Number),
  date: dateInput,
  category: requiredText("Συμπληρώστε κατηγορία."),
  description: optionalText,
  method: z.enum(["BANK", "CASH", "CARD", "OTHER"]),
});

export async function addMoneyEntry(_state: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const parsed = EntrySchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const e = parsed.data;
  if (e.amount === 0) return { error: "Το ποσό δεν μπορεί να είναι 0." };
  await db.moneyEntry.create({ data: { ...e, date: parseDateInput(e.date), createdBy: user.name } });
  revalidatePath("/money");
  return { ok: e.direction === "EXPENSE" ? "Το έξοδο καταχωρήθηκε." : "Το έσοδο καταχωρήθηκε." };
}

export async function deleteMoneyEntry(id: string) {
  await requireAdmin();
  await db.moneyEntry.delete({ where: { id } });
  revalidatePath("/money");
}
