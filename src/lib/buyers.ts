import "server-only";
import { db } from "@/lib/db";
import { SALE_STATUSES } from "@/lib/orders";

export type BuyerStats = { orderCount: number; lastOrder: Date | null; totalSpent: number; amountDue: number };

// Computed from orders (quotes and cancelled orders excluded), never stored, so they can't drift
export async function getBuyerStats(buyerIds: string[]): Promise<Map<string, BuyerStats>> {
  if (buyerIds.length === 0) return new Map();
  const orders = await db.order.findMany({
    where: { buyerId: { in: buyerIds }, status: { in: SALE_STATUSES } },
    select: { buyerId: true, orderDate: true, total: true, payments: { select: { amount: true } } },
  });
  const stats = new Map<string, BuyerStats>();
  for (const o of orders) {
    const s = stats.get(o.buyerId) ?? { ...EMPTY_STATS };
    const paid = o.payments.reduce((sum, p) => sum + Number(p.amount), 0);
    s.orderCount++;
    s.totalSpent += Number(o.total);
    s.amountDue += Number(o.total) - paid;
    if (!s.lastOrder || o.orderDate > s.lastOrder) s.lastOrder = o.orderDate;
    stats.set(o.buyerId, s);
  }
  return stats;
}

export const EMPTY_STATS: BuyerStats = { orderCount: 0, lastOrder: null, totalSpent: 0, amountDue: 0 };

// Distinct values already used in a text column, for datalist suggestions in forms and filters
export async function getBuyerValues(field: "businessType" | "category" | "purpose" | "source"): Promise<string[]> {
  const rows = await db.buyer.findMany({
    where: { [field]: { not: null } },
    distinct: [field],
    select: { [field]: true },
    orderBy: { [field]: "asc" },
  });
  return rows.map((r) => (r as unknown as Record<string, string>)[field]).filter(Boolean);
}

export async function getBuyerSuggestions() {
  const [businessType, category, purpose, source] = await Promise.all([
    getBuyerValues("businessType"),
    getBuyerValues("category"),
    getBuyerValues("purpose"),
    getBuyerValues("source"),
  ]);
  return { businessType, category, purpose, source };
}
