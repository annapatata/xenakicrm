"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as z from "zod";
import { Prisma } from "@/generated/prisma/client";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { checkbox, firstIssue, formToObject, money, optionalText, requiredText, type FormState } from "@/lib/forms";

const ProductSchema = z.object({
  name: requiredText("Συμπληρώστε το όνομα."),
  sku: optionalText,
  category: optionalText,
  price: money("Μη έγκυρη τιμή (π.χ. 45 ή 12,50)."),
  imageUrl: optionalText,
  websiteUrl: optionalText,
  active: checkbox,
});

async function save(id: string | null, formData: FormData): Promise<FormState> {
  await requireUser();
  const parsed = ProductSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const data = { ...parsed.data, price: Number(parsed.data.price) };

  try {
    if (id) await db.product.update({ where: { id }, data });
    else await db.product.create({ data });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { error: "Υπάρχει ήδη προϊόν με αυτόν τον κωδικό (SKU)." };
    }
    throw err;
  }
  revalidatePath("/products");
  redirect("/products");
}

export async function createProduct(_state: FormState, formData: FormData): Promise<FormState> {
  return save(null, formData);
}

export async function updateProduct(id: string, _state: FormState, formData: FormData): Promise<FormState> {
  return save(id, formData);
}
