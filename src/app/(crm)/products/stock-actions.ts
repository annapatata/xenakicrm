"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { UserError, firstIssue, formToObject, optionalText, type FormState } from "@/lib/forms";
import { countStock, moveStock } from "@/lib/stock";
import { NEXT_STAGE, STAGE_LABELS } from "@/lib/stock-labels";

const stage = z.enum(["WET", "BISQUE", "FINISHED"], { error: "Επιλέξτε στάδιο." });
const quantity = z.coerce
  .number({ error: "Μη έγκυρη ποσότητα." })
  .int({ error: "Η ποσότητα πρέπει να είναι ακέραιος." })
  .min(1, { error: "Η ποσότητα πρέπει να είναι τουλάχιστον 1." });

function toState(err: unknown): FormState {
  if (err instanceof UserError) return { error: err.message };
  throw err;
}

function refresh(productId: string) {
  revalidatePath(`/products/${productId}`);
  revalidatePath("/products");
}

// New pieces (+), or pieces that broke / were sold (−)
const ChangeSchema = z.object({
  type: z.enum(["PRODUCED", "LOSS", "SOLD", "ADJUSTMENT"]),
  direction: z.enum(["in", "out"]).optional(),
  stage,
  color: optionalText,
  quantity,
  notes: optionalText,
});

export async function changeStock(productId: string, _state: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = ChangeSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const d = parsed.data;
  const incoming = d.type === "PRODUCED" || (d.type === "ADJUSTMENT" && d.direction !== "out");
  const slot = { stage: d.stage, color: d.color ?? "" };
  try {
    await db.$transaction((tx) =>
      moveStock(tx, {
        productId,
        type: d.type,
        quantity: d.quantity,
        ...(incoming ? { to: slot } : { from: slot }),
        notes: d.notes,
        userName: user.name,
      }),
    );
  } catch (err) {
    return toState(err);
  }
  refresh(productId);
  return { ok: "Καταχωρίστηκε." };
}

// Wet -> bisque, or bisque -> finished in a chosen color (e.g. a bisque Achinos becomes Achinos Μπλε)
const AdvanceSchema = z.object({
  fromStage: z.enum(["WET", "BISQUE"], { error: "Επιλέξτε στάδιο." }),
  toColor: optionalText,
  quantity,
  notes: optionalText,
});

export async function advanceStock(productId: string, _state: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = AdvanceSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const d = parsed.data;
  const toStage = NEXT_STAGE[d.fromStage]!;
  try {
    await db.$transaction((tx) =>
      moveStock(tx, {
        productId,
        type: "ADVANCED",
        quantity: d.quantity,
        from: { stage: d.fromStage, color: "" },
        to: { stage: toStage, color: d.toColor ?? "" },
        notes: d.notes,
        userName: user.name,
      }),
    );
  } catch (err) {
    return toState(err);
  }
  refresh(productId);
  return { ok: `${d.quantity} τεμ. πέρασαν σε «${STAGE_LABELS[toStage]}${d.toColor ? ` ${d.toColor}` : ""}».` };
}

const CountSchema = z.object({
  stage,
  color: optionalText,
  counted: z.coerce
    .number({ error: "Μη έγκυρη ποσότητα." })
    .int({ error: "Η ποσότητα πρέπει να είναι ακέραιος." })
    .min(0, { error: "Η ποσότητα δεν μπορεί να είναι αρνητική." }),
  notes: optionalText,
});

export async function countStockAction(productId: string, _state: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = CountSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const d = parsed.data;
  const diff = await db.$transaction((tx) =>
    countStock(tx, {
      productId,
      slot: { stage: d.stage, color: d.color ?? "" },
      counted: d.counted,
      notes: d.notes,
      userName: user.name,
    }),
  );
  refresh(productId);
  return { ok: diff === 0 ? "Η απογραφή συμφωνεί." : `Διορθώθηκε κατά ${diff > 0 ? "+" : ""}${diff}.` };
}
