import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { Badge, EmptyState, LinkButton, PageHeader, SearchBar, Table, Td, inputClass, linkClass } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { getProductCategories } from "@/lib/products";

const STATUS_FILTERS = { active: "Ενεργά", inactive: "Ανενεργά", stock: "Με απόθεμα", all: "Όλα" } as const;
const PAGE_SIZE = 300;

export default async function ProductsPage(props: PageProps<"/products">) {
  await requireUser();
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const category = typeof sp.category === "string" ? sp.category : "";
  const status = typeof sp.status === "string" && sp.status in STATUS_FILTERS ? sp.status : "active";

  const where: Prisma.ProductWhereInput = {};
  if (category) where.category = category;
  if (status === "active") where.active = true;
  if (status === "inactive") where.active = false;
  if (status === "stock") where.stock = { some: { quantity: { gt: 0 } } };
  if (q) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { sku: { contains: q, mode: "insensitive" } },
      { series: { contains: q, mode: "insensitive" } },
      { type: { contains: q, mode: "insensitive" } },
    ];
  }

  const [count, products, categories] = await Promise.all([
    db.product.count({ where }),
    db.product.findMany({
      where,
      include: {
        _count: { select: { orderItems: true } },
        stock: { where: { quantity: { gt: 0 } }, select: { stage: true, quantity: true } },
      },
      orderBy: [{ active: "desc" }, { category: "asc" }, { name: "asc" }],
      take: PAGE_SIZE,
    }),
    getProductCategories(),
  ]);
  const stockOf = (p: (typeof products)[number], stage: string) =>
    p.stock.filter((s) => s.stage === stage).reduce((sum, s) => sum + s.quantity, 0) || "—";

  return (
    <div>
      <PageHeader
        title="Προϊόντα"
        subtitle={`${count} προϊόντα${count > PAGE_SIZE ? ` · εμφανίζονται τα πρώτα ${PAGE_SIZE}` : ""}`}
        actions={<LinkButton href="/products/new">+ Νέο προϊόν</LinkButton>}
      />
      <SearchBar placeholder="Όνομα, κωδικός, σειρά..." q={q}>
        <select name="category" defaultValue={category} className={`${inputClass} w-auto`}>
          <option value="">Όλες οι κατηγορίες</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select name="status" defaultValue={status} className={`${inputClass} w-auto`}>
          {Object.entries(STATUS_FILTERS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </SearchBar>

      <Table
        head={["Προϊόν", "Κατηγορία", "Λιανική", "Χονδρική", "Υγρό", "Μπισκότο", "Έτοιμα", "Παραγγελίες", ""]}
        empty={products.length === 0 && <EmptyState>Δεν βρέθηκαν προϊόντα.</EmptyState>}
      >
        {products.map((p) => (
          <tr key={p.id} className={`hover:bg-stone-50 ${p.active ? "" : "text-stone-400"}`}>
            <Td>
              <Link href={`/products/${p.id}`} className={linkClass}>
                {p.name}
              </Link>
              {p.series && <div className="text-xs text-stone-500">{p.series}</div>}
            </Td>
            <Td className="text-xs">{[p.category, p.type].filter(Boolean).join(" · ") || "—"}</Td>
            <Td>{formatMoney(p.retailPrice)}</Td>
            <Td>{p.wholesalePrice === null ? "—" : formatMoney(p.wholesalePrice)}</Td>
            <Td>{stockOf(p, "WET")}</Td>
            <Td>{stockOf(p, "BISQUE")}</Td>
            <Td>{stockOf(p, "FINISHED")}</Td>
            <Td>{p._count.orderItems || "—"}</Td>
            <Td>{!p.active && <Badge>Ανενεργό</Badge>}</Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
