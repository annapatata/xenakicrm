import "server-only";
import { db } from "@/lib/db";

export async function getProductCategories(): Promise<string[]> {
  const rows = await db.product.findMany({
    where: { category: { not: null } },
    distinct: ["category"],
    select: { category: true },
    orderBy: { category: "asc" },
  });
  return rows.map((r) => r.category!).filter(Boolean);
}

// Colors already used in orders or stock, suggested when recording finished pieces
export async function getColorSuggestions(): Promise<string[]> {
  const [items, stock] = await Promise.all([
    db.orderItem.findMany({ where: { color: { not: null } }, distinct: ["color"], select: { color: true } }),
    db.productStock.findMany({ where: { color: { not: "" } }, distinct: ["color"], select: { color: true } }),
  ]);
  const colors = new Set([...items.map((i) => i.color!), ...stock.map((s) => s.color)].map((c) => c.trim()));
  return [...colors].filter(Boolean).sort((a, b) => a.localeCompare(b, "el"));
}
