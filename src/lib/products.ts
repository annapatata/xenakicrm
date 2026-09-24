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
