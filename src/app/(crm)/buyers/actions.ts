"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as z from "zod";
import { requireAdmin, requireUser } from "@/lib/dal";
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
  name: requiredText("Συμπληρώστε το όνομα."),
  companyName: optionalText,
  contactPerson: optionalText,
  saleType: z
    .enum(["WHOLESALE", "RETAIL", ""])
    .optional()
    .transform((v) => (v ? v : null)),
  businessType: optionalText,
  category: optionalText,
  purpose: optionalText,
  occupation: optionalText,
  source: optionalText,
  email: optionalEmail,
  email2: optionalEmail,
  phone: optionalText,
  phone2: optionalText,
  address: optionalText,
  city: optionalText,
  zipCode: optionalText,
  country: optionalText,
  vatNumber: optionalText,
  taxOffice: optionalText,
  vatRate: z.enum(["0.24", "0"], { error: "Μη έγκυρος ΦΠΑ." }).transform(Number),
  shippingInfo: optionalText,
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

// Removes the buyer together with their orders (lines, payments, notes); emails stay, unlinked
export async function deleteBuyer(id: string) {
  await requireAdmin();
  await db.$transaction([db.order.deleteMany({ where: { buyerId: id } }), db.buyer.delete({ where: { id } })]);
  revalidatePath("/buyers");
  revalidatePath("/orders");
  revalidatePath("/products", "layout");
  redirect("/buyers");
}
