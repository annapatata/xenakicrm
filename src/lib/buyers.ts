import "server-only";
import { db } from "@/lib/db";

export type BuyerStats = { orderCount: number; lastOrder: Date | null; totalSpent: number };

// Computed from orders (cancelled orders excluded), never stored, so they can't drift
export async function getBuyerStats(buyerIds: string[]): Promise<Map<string, BuyerStats>> {
  if (buyerIds.length === 0) return new Map();
  const rows = await db.order.groupBy({
    by: ["buyerId"],
    where: { buyerId: { in: buyerIds }, status: { not: "CANCELLED" } },
    _count: { _all: true },
    _max: { orderDate: true },
    _sum: { total: true },
  });
  return new Map(
    rows.map((r) => [
      r.buyerId,
      { orderCount: r._count._all, lastOrder: r._max.orderDate, totalSpent: Number(r._sum.total ?? 0) },
    ]),
  );
}

export const EMPTY_STATS: BuyerStats = { orderCount: 0, lastOrder: null, totalSpent: 0 };
