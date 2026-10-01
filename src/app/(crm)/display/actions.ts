"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { DISPLAY_SECTIONS } from "@/lib/display";
import type { FormState } from "@/lib/forms";

function refresh(productId: string) {
  revalidatePath("/display");
  revalidatePath(`/products/${productId}`);
}

// The product is typed by name or code (picked from the suggestions)
export async function addDisplayItem(section: string, _state: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!DISPLAY_SECTIONS.includes(section)) return { error: "Άγνωστη ενότητα." };
  const name = String(formData.get("product") ?? "").trim();
  if (!name) return { error: "Γράψτε το προϊόν." };

  const product = await db.product.findFirst({
    where: { OR: [{ sku: { equals: name, mode: "insensitive" } }, { name: { equals: name, mode: "insensitive" } }] },
    select: { id: true, name: true },
  });
  if (!product) return { error: `Δεν βρέθηκε προϊόν «${name}».` };

  const existing = await db.displayItem.count({ where: { section, productId: product.id } });
  if (existing > 0) return { error: `Το ${product.name} είναι ήδη στο ${section}.` };

  await db.displayItem.create({ data: { section, productId: product.id, createdBy: user.name } });
  refresh(product.id);
  return { ok: `Προστέθηκε: ${product.name}` };
}

export async function removeDisplayItem(itemId: string) {
  await requireUser();
  const item = await db.displayItem.delete({ where: { id: itemId } });
  refresh(item.productId);
}
