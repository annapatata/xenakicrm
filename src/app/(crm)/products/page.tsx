import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { Badge, EmptyState, LinkButton, PageHeader, SearchBar, Table, Td, inputClass, linkClass } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { getProductCategories } from "@/lib/products";

export default async function ProductsPage(props: PageProps<"/products">) {
  await requireUser();
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const category = typeof sp.category === "string" ? sp.category : "";

  const where: Prisma.ProductWhereInput = {};
  if (category) where.category = category;
  if (q) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { sku: { contains: q, mode: "insensitive" } },
    ];
  }

  const [products, categories] = await Promise.all([
    db.product.findMany({
      where,
      include: { _count: { select: { orderItems: true } } },
      orderBy: [{ active: "desc" }, { name: "asc" }],
    }),
    getProductCategories(),
  ]);

  return (
    <div>
      <PageHeader
        title="Προϊόντα"
        subtitle={`${products.length} προϊόντα`}
        actions={<LinkButton href="/products/new">+ Νέο προϊόν</LinkButton>}
      />
      <SearchBar placeholder="Όνομα ή κωδικός..." q={q}>
        <select name="category" defaultValue={category} className={`${inputClass} w-auto`}>
          <option value="">Όλες οι κατηγορίες</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </SearchBar>

      <Table
        head={["Προϊόν", "Κωδικός", "Κατηγορία", "Τιμή", "Πωλήσεις", ""]}
        empty={products.length === 0 && <EmptyState>Δεν βρέθηκαν προϊόντα.</EmptyState>}
      >
        {products.map((p) => (
          <tr key={p.id} className={`hover:bg-stone-50 ${p.active ? "" : "text-stone-400"}`}>
            <Td>
              <Link href={`/products/${p.id}/edit`} className={linkClass}>
                {p.name}
              </Link>
            </Td>
            <Td>{p.sku ?? "—"}</Td>
            <Td>{p.category ?? "—"}</Td>
            <Td>{formatMoney(p.price)}</Td>
            <Td>{p._count.orderItems}</Td>
            <Td>{!p.active && <Badge>Μη διαθέσιμο</Badge>}</Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
