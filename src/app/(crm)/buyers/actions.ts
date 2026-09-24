"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as z from "zod";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import {
  firstIssue,
  formToObject,
  optionalEmail,
  optionalText,
  requiredText,
  type FormState,
} from "@/lib/forms";

const BuyerSchema = z.object({
  firstName: requiredText("Συμπληρώστε το όνομα."),
  lastName: requiredText("Συμπληρώστε το επώνυμο."),
  email: optionalEmail,
  phone: optionalText,
  address: optionalText,
  zipCode: optionalText,
  notes: optionalText,
});

export async function createBuyer(_state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const parsed = BuyerSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const buyer = await db.buyer.create({ data: parsed.data });
  revalidatePath("/buyers");
  redirect(`/buyers/${buyer.id}`);
}

export async function updateBuyer(id: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const parsed = BuyerSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  await db.buyer.update({ where: { id }, data: parsed.data });
  revalidatePath("/buyers");
  redirect(`/buyers/${id}`);
}
