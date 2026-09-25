import { Badge } from "@/components/ui";
import type { OrderStatus } from "@/generated/prisma/enums";
import { ORDER_STATUS_LABELS } from "@/lib/orders";

const TONES = { QUOTE: "gray", CONFIRMED: "amber", READY: "blue", SHIPPED: "green", CANCELLED: "gray" } as const;

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge tone={TONES[status]}>{ORDER_STATUS_LABELS[status]}</Badge>;
}
