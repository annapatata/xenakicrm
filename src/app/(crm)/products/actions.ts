"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as z from "zod";
import { Prisma } from "@/generated/prisma/client";
import { requireAdmin, requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { checkbox, firstIssue, formToObject, money, optionalText, requiredText, type FormState } from "@/lib/forms";

// Empty = not set; "12,5" is accepted as well as "12.5"
const optionalNumber = (message: string) =>
  z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v.replace(",", ".") : null))
    .refine((v) => v === null || /^\d+(\.\d+)?$/.test(v), { error: message })
    .transform((v) => (v === null ? null : Number(v)));

const ProductSchema = z.object({
  name: requiredText("Συμπληρώστε το όνομα."),
  sku: optionalText,
  description: optionalText,
  category: optionalText,
  type: optionalText,
  series: optionalText,
  retailPrice: money("Μη έγκυρη τιμή λιανικής (π.χ. 45 ή 12,50).").transform(Number),
  wholesalePrice: optionalNumber("Μη έγκυρη τιμή χονδρικής."),
  heightCm: optionalNumber("Μη έγκυρο ύψος."),
  widthCm: optionalNumber("Μη έγκυρο μήκος."),
  depthCm: optionalNumber("Μη έγκυρο πλάτος."),
  productionHeightCm: optionalNumber("Μη έγκυρο κατασκευαστικό ύψος."),
  productionWidthCm: optionalNumber("Μη έγκυρο κατασκευαστικό μήκος."),
  productionDepthCm: optionalNumber("Μη έγκυρο κατασκευαστικό πλάτος."),
  productionNotes: optionalText,
  weightGrams: optionalNumber("Μη έγκυρο βάρος.").transform((v) => (v === null ? null : Math.round(v))),
  finish: optionalText,
  color: optionalText,
  technique: optionalText,
  clay: optionalText,
  firingTemp: optionalNumber("Μη έγκυρη θερμοκρασία.").transform((v) => (v === null ? null : Math.round(v))),
  catalogRef: optionalText,
  packaging: optionalText,
  story: optionalText,
  imageUrl: optionalText,
  websiteUrl: optionalText,
  active: checkbox,
});

async function save(id: string | null, formData: FormData): Promise<FormState> {
  await requireUser();
  const parsed = ProductSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const data = parsed.data;

  let productId = id;
  try {
    if (id) await db.product.update({ where: { id }, data });
    else productId = (await db.product.create({ data })).id;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { error: "Υπάρχει ήδη προϊόν με αυτόν τον κωδικό." };
    }
    throw err;
  }
  revalidatePath("/products");
  redirect(`/products/${productId}`);
}

export async function createProduct(_state: FormState, formData: FormData): Promise<FormState> {
  return save(null, formData);
}

export async function updateProduct(id: string, _state: FormState, formData: FormData): Promise<FormState> {
  return save(id, formData);
}

// Removes the product with its stock and display spots; order lines keep their text, unlinked
export async function deleteProduct(id: string) {
  await requireAdmin();
  await db.product.delete({ where: { id } });
  revalidatePath("/products");
  revalidatePath("/display");
  revalidatePath("/orders", "layout");
  redirect("/products");
}
