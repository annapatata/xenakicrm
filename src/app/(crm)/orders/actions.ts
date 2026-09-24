"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as z from "zod";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { parseDateInput } from "@/lib/format";
import { dateInput, firstIssue, formToObject, optionalText, type FormState } from "@/lib/forms";

const STATUSES = ["PENDING", "PAID", "SHIPPED", "COMPLETED", "CANCELLED"] as const;

const ItemSchema = z.object({
  productId: z.string().nullable(),
  description: z.string().trim().min(1, { error: "Κάθε είδος χρειάζεται περιγραφή." }),
  quantity: z.coerce.number().int({ error: "Η ποσότητα πρέπει να είναι ακέραιος." }).min(1, { error: "Η ποσότητα πρέπει να είναι τουλάχιστον 1." }),
  unitPrice: z.coerce.number().min(0, { error: "Η τιμή δεν μπορεί να είναι αρνητική." }),
});

const OrderSchema = z.object({
  buyerId: z.string().min(1, { error: "Επιλέξτε αγοραστή." }),
  orderDate: dateInput,
  status: z.enum(STATUSES),
  notes: optionalText,
  items: z
    .string()
    .transform((s, ctx) => {
      try {
        return JSON.parse(s) as unknown;
      } catch {
        ctx.addIssue({ code: "custom", message: "Μη έγκυρα είδη." });
        return z.NEVER;
      }
    })
    .pipe(z.array(ItemSchema).min(1, { error: "Προσθέστε τουλάχιστον ένα είδος." })),
});

export async function createOrder(_state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const parsed = OrderSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const { buyerId, orderDate, status, notes, items } = parsed.data;

  const productIds = items.map((i) => i.productId).filter((id): id is string => Boolean(id));
  const found = await db.product.count({ where: { id: { in: productIds } } });
  if (found !== new Set(productIds).size) return { error: "Κάποιο προϊόν δεν βρέθηκε." };

  // Total is always computed here, never taken from the browser
  const totalCents = items.reduce((sum, i) => sum + i.quantity * Math.round(i.unitPrice * 100), 0);

  const order = await db.order.create({
    data: {
      buyerId,
      orderDate: parseDateInput(orderDate),
      status,
      notes,
      total: totalCents / 100,
      items: {
        create: items.map((i) => ({
          productId: i.productId || null,
          description: i.description,
          quantity: i.quantity,
          unitPrice: Math.round(i.unitPrice * 100) / 100,
        })),
      },
    },
  });
  revalidatePath("/orders");
  revalidatePath(`/buyers/${buyerId}`);
  redirect(`/orders/${order.id}`);
}

export async function updateOrderStatus(orderId: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const status = z.enum(STATUSES).safeParse(formData.get("status"));
  if (!status.success) return { error: "Μη έγκυρη κατάσταση." };

  const order = await db.order.update({ where: { id: orderId }, data: { status: status.data } });
  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/orders");
  revalidatePath(`/buyers/${order.buyerId}`);
  return { ok: "Αποθηκεύτηκε." };
}
