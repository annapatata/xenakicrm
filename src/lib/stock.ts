import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { StockMovementType, StockStage } from "@/generated/prisma/enums";
import { UserError } from "@/lib/forms";
import { STAGE_LABELS, stockColor } from "@/lib/stock-labels";

type Client = Prisma.TransactionClient;
type Slot = { stage: StockStage; color: string };

async function adjust(tx: Client, productId: string, slot: Slot, delta: number) {
  const color = stockColor(slot.stage, slot.color);
  const where = { productId_stage_color: { productId, stage: slot.stage, color } };
  const current = await tx.productStock.findUnique({ where });
  const next = (current?.quantity ?? 0) + delta;
  if (next < 0) {
    const label = `${STAGE_LABELS[slot.stage]}${color ? ` ${color}` : ""}`;
    throw new UserError(`Δεν υπάρχουν αρκετά κομμάτια (${label}: ${current?.quantity ?? 0}).`);
  }
  await tx.productStock.upsert({
    where,
    update: { quantity: next },
    create: { productId, stage: slot.stage, color, quantity: next },
  });
}

// Moves `quantity` pieces out of `from` and/or into `to`, and records the movement.
// Produced pieces only have `to`, losses and sales only `from`, a stage change has both.
export async function moveStock(
  tx: Client,
  input: {
    productId: string;
    type: StockMovementType;
    quantity: number;
    from?: Slot;
    to?: Slot;
    notes?: string | null;
    userName?: string | null;
  },
) {
  const { productId, type, quantity, from, to } = input;
  if (!Number.isInteger(quantity) || quantity <= 0) throw new UserError("Η ποσότητα πρέπει να είναι θετικός ακέραιος.");
  if (from) await adjust(tx, productId, from, -quantity);
  if (to) await adjust(tx, productId, to, quantity);
  await tx.stockMovement.create({
    data: {
      productId,
      type,
      quantity,
      fromStage: from?.stage ?? null,
      fromColor: from ? stockColor(from.stage, from.color) : null,
      toStage: to?.stage ?? null,
      toColor: to ? stockColor(to.stage, to.color) : null,
      notes: input.notes ?? null,
      userName: input.userName ?? null,
    },
  });
}

// Physical count: sets the quantity and records the difference as a COUNT movement
export async function countStock(
  tx: Client,
  input: { productId: string; slot: Slot; counted: number; notes?: string | null; userName?: string | null },
) {
  const color = stockColor(input.slot.stage, input.slot.color);
  const current = await tx.productStock.findUnique({
    where: { productId_stage_color: { productId: input.productId, stage: input.slot.stage, color } },
  });
  const diff = input.counted - (current?.quantity ?? 0);
  if (diff === 0) return 0;
  const slot = { stage: input.slot.stage, color };
  await moveStock(tx, {
    productId: input.productId,
    type: "COUNT",
    quantity: Math.abs(diff),
    ...(diff > 0 ? { to: slot } : { from: slot }),
    notes: input.notes,
    userName: input.userName,
  });
  return diff;
}
