import { Badge } from "@/components/ui";
import type { OrderStatus } from "@/generated/prisma/enums";

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: "Σε αναμονή",
  PAID: "Πληρωμένη",
  SHIPPED: "Απεστάλη",
  COMPLETED: "Ολοκληρώθηκε",
  CANCELLED: "Ακυρώθηκε",
};

const TONES = { PENDING: "amber", PAID: "blue", SHIPPED: "blue", COMPLETED: "green", CANCELLED: "gray" } as const;

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge tone={TONES[status]}>{ORDER_STATUS_LABELS[status]}</Badge>;
}
