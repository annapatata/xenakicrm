"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as z from "zod";
import { Prisma } from "@/generated/prisma/client";
import { requireAdmin, requireUser } from "@/lib/dal";
import { currentSchema, db } from "@/lib/db";
import { parseDateInput } from "@/lib/format";
import { dateInput, firstIssue, formToObject, money, optionalDate, optionalText, type FormState } from "@/lib/forms";
import { depositCents, lineTotalCents, orderTotalsCents } from "@/lib/orders";
import { getSetting } from "@/lib/settings";

const STATUSES = ["QUOTE", "CONFIRMED", "READY", "SHIPPED", "CANCELLED"] as const;

const ItemSchema = z.object({
  productId: z.string().nullable(),
  description: z.string().trim().min(1, { error: "Κάθε είδος χρειάζεται περιγραφή." }),
  color: z.string().trim().nullable().transform((v) => v || null),
  finish: z.string().trim().nullable().transform((v) => v || null),
  quantity: z.coerce.number().int({ error: "Η ποσότητα πρέπει να είναι ακέραιος." }).min(1, { error: "Η ποσότητα πρέπει να είναι τουλάχιστον 1." }),
  unitPrice: z.coerce.number().min(0, { error: "Η τιμή δεν μπορεί να είναι αρνητική." }),
  // Percent, 0-100
  discount: z.coerce.number().min(0, { error: "Μη έγκυρη έκπτωση." }).max(100, { error: "Μη έγκυρη έκπτωση." }),
});

const optionalInt = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? Number(v) : null))
  .refine((v) => v === null || (Number.isInteger(v) && v >= 0), { error: "Μη έγκυρος αριθμός ημερών." });

const OrderSchema = z.object({
  buyerId: z.string().min(1, { error: "Επιλέξτε αγοραστή." }),
  orderDate: dateInput,
  status: z.enum(STATUSES),
  saleType: z.enum(["WHOLESALE", "RETAIL"]),
  vatRate: z.enum(["0.24", "0"]).transform(Number),
  productionDays: optionalInt,
  deliveryDate: optionalDate,
  deliveryTerms: optionalText,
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

// Studio order numbers are sequential (e.g. 252909 -> 252910)
async function nextOrderNumber(tx: Prisma.TransactionClient): Promise<string> {
  const table = Prisma.raw(`"${await currentSchema()}"."Order"`);
  const rows = await tx.$queryRaw<{ max: number | null }[]>`
    SELECT MAX(number::int) AS max FROM ${table} WHERE number ~ '^[0-9]+$'`;
  return String((rows[0]?.max ?? 0) + 1);
}

function refresh(orderId: string, buyerId: string) {
  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/orders");
  revalidatePath(`/buyers/${buyerId}`);
}

// The order form (new or edit) as order fields and lines; totals are always computed here,
// never taken from the browser
async function parseOrderForm(formData: FormData) {
  const parsed = OrderSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const { items, vatRate, orderDate, deliveryDate, ...rest } = parsed.data;

  const productIds = items.map((i) => i.productId).filter((id): id is string => Boolean(id));
  const found = await db.product.count({ where: { id: { in: productIds } } });
  if (found !== new Set(productIds).size) return { error: "Κάποιο προϊόν δεν βρέθηκε." };

  const lines = items.map((i) => ({ ...i, cents: lineTotalCents(i.quantity, i.unitPrice, i.discount / 100) }));
  const totals = orderTotalsCents(lines.map((l) => l.cents), vatRate);
  const depositPercent = await getSetting("order_deposit_percent");

  return {
    data: {
      ...rest,
      orderDate: parseDateInput(orderDate),
      deliveryDate: deliveryDate ? parseDateInput(deliveryDate) : null,
      vatRate,
      netTotal: totals.net / 100,
      vatAmount: totals.vat / 100,
      total: totals.total / 100,
      depositAmount: depositCents(totals.total, depositPercent) / 100,
    },
    items: lines.map((l) => ({
      productId: l.productId || null,
      description: l.description,
      color: l.color,
      finish: l.finish,
      quantity: l.quantity,
      unitPrice: Math.round(l.unitPrice * 100) / 100,
      discountPercent: l.discount / 100,
      lineTotal: l.cents / 100,
    })),
  };
}

export async function createOrder(_state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const form = await parseOrderForm(formData);
  if ("error" in form) return { error: form.error };

  const order = await db.$transaction(async (tx) =>
    tx.order.create({
      data: { ...form.data, number: await nextOrderNumber(tx), items: { create: form.items } },
    }),
  );
  revalidatePath("/orders");
  revalidatePath(`/buyers/${order.buyerId}`);
  redirect(`/orders/${order.id}`);
}

// Replaces the order's buyer, lines, dates etc.; number, payments, invoice and notes stay
export async function updateOrder(orderId: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const form = await parseOrderForm(formData);
  if ("error" in form) return { error: form.error };

  const before = await db.order.findUnique({ where: { id: orderId }, select: { buyerId: true } });
  if (!before) return { error: "Η παραγγελία δεν βρέθηκε." };

  const order = await db.order.update({
    where: { id: orderId },
    data: { ...form.data, items: { deleteMany: {}, create: form.items } },
  });
  refresh(orderId, order.buyerId);
  if (before.buyerId !== order.buyerId) revalidatePath(`/buyers/${before.buyerId}`);
  revalidatePath("/products", "layout");
  redirect(`/orders/${orderId}`);
}

const DetailsSchema = z.object({
  status: z.enum(STATUSES),
  deliveryDate: optionalDate,
  invoiceNumber: optionalText,
  invoiceDate: optionalDate,
  myDataMark: optionalText,
  deliveryTerms: optionalText,
  notes: optionalText,
  customerNotes: optionalText,
});

export async function updateOrderDetails(orderId: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const parsed = DetailsSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const d = parsed.data;

  const order = await db.order.update({
    where: { id: orderId },
    data: {
      ...d,
      deliveryDate: d.deliveryDate ? parseDateInput(d.deliveryDate) : null,
      invoiceDate: d.invoiceDate ? parseDateInput(d.invoiceDate) : null,
    },
  });
  refresh(orderId, order.buyerId);
  return { ok: "Αποθηκεύτηκε." };
}

const PaymentSchema = z.object({
  amount: money("Μη έγκυρο ποσό (π.χ. 150 ή 99,50)."),
  date: dateInput,
  method: z.enum(["BANK", "CASH", "CARD", "OTHER"]),
  notes: optionalText,
});

export async function addPayment(orderId: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const parsed = PaymentSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const p = parsed.data;
  if (Number(p.amount) <= 0) return { error: "Το ποσό πρέπει να είναι θετικό." };

  const payment = await db.orderPayment.create({
    data: { orderId, amount: Number(p.amount), date: parseDateInput(p.date), method: p.method, notes: p.notes },
    include: { order: { select: { buyerId: true } } },
  });
  refresh(orderId, payment.order.buyerId);
  return { ok: "Η πληρωμή καταχωρίστηκε." };
}

// ---------------------------------------------------------------------------
// Post-it notes (pending tasks on an order, e.g. "να εκδοθεί τιμολόγιο")
// ---------------------------------------------------------------------------

export async function addOrderNote(orderId: string, _state: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const text = String(formData.get("text") ?? "").trim();
  if (!text) return { error: "Γράψτε τη σημείωση." };

  const note = await db.orderNote.create({
    data: { orderId, text, createdBy: user.name },
    include: { order: { select: { buyerId: true } } },
  });
  refresh(orderId, note.order.buyerId);
  revalidatePath("/");
  return { ok: "Προστέθηκε." };
}

// Marks a note done, or reopens it
export async function setOrderNoteDone(noteId: string, done: boolean) {
  const user = await requireUser();
  const note = await db.orderNote.update({
    where: { id: noteId },
    data: done ? { doneAt: new Date(), doneBy: user.name } : { doneAt: null, doneBy: null },
    include: { order: { select: { buyerId: true } } },
  });
  refresh(note.orderId, note.order.buyerId);
  revalidatePath("/");
}

export async function deleteOrderNote(noteId: string) {
  await requireUser();
  const note = await db.orderNote.delete({
    where: { id: noteId },
    include: { order: { select: { buyerId: true } } },
  });
  refresh(note.orderId, note.order.buyerId);
  revalidatePath("/");
}

// Removes the order with its lines and payments (e.g. test or fake orders from the old Excel)
export async function deleteOrder(orderId: string) {
  await requireAdmin();
  const order = await db.order.delete({ where: { id: orderId } });
  revalidatePath("/orders");
  revalidatePath(`/buyers/${order.buyerId}`);
  revalidatePath("/products", "layout");
  redirect("/orders");
}

export async function deletePayment(paymentId: string) {
  await requireAdmin();
  const payment = await db.orderPayment.delete({
    where: { id: paymentId },
    include: { order: { select: { buyerId: true } } },
  });
  refresh(payment.orderId, payment.order.buyerId);
}
