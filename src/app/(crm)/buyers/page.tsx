import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { EmptyState, LinkButton, PageHeader, SearchBar, Table, Td, inputClass, linkClass } from "@/components/ui";
import { EMPTY_STATS, getBuyerStats, getBuyerValues } from "@/lib/buyers";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { formatDate, formatMoney } from "@/lib/format";
import { SALE_STATUSES, SALE_TYPE_LABELS } from "@/lib/orders";

const KIND_FILTERS = { all: "Όλοι", customers: "Με παραγγελίες", prospects: "Χωρίς παραγγελίες" } as const;
const PAGE_SIZE = 200;

export default async function BuyersPage(props: PageProps<"/buyers">) {
  await requireUser();
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const kind = typeof sp.kind === "string" && sp.kind in KIND_FILTERS ? sp.kind : "all";
  const saleType = sp.saleType === "WHOLESALE" || sp.saleType === "RETAIL" ? sp.saleType : "";
  const businessType = typeof sp.businessType === "string" ? sp.businessType : "";

  const where: Prisma.BuyerWhereInput = {};
  if (q) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { companyName: { contains: q, mode: "insensitive" } },
      { contactPerson: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
      { city: { contains: q, mode: "insensitive" } },
      { phone: { contains: q } },
      { vatNumber: { contains: q } },
    ];
  }
  if (kind === "customers") where.orders = { some: { status: { in: SALE_STATUSES } } };
  if (kind === "prospects") where.orders = { none: { status: { in: SALE_STATUSES } } };
  if (saleType) where.saleType = saleType;
  if (businessType) where.businessType = businessType;

  const [count, buyers, businessTypes] = await Promise.all([
    db.buyer.count({ where }),
    db.buyer.findMany({ where, orderBy: { name: "asc" }, take: PAGE_SIZE }),
    getBuyerValues("businessType"),
  ]);
  const stats = await getBuyerStats(buyers.map((b) => b.id));

  return (
    <div>
      <PageHeader
        title="Αγοραστές"
        subtitle={`${count} ${count === 1 ? "αγοραστής" : "αγοραστές"}${count > PAGE_SIZE ? ` · εμφανίζονται οι πρώτοι ${PAGE_SIZE}, περιορίστε με αναζήτηση ή φίλτρα` : ""}`}
        actions={<LinkButton href="/buyers/new">+ Νέος αγοραστής</LinkButton>}
      />
      <SearchBar placeholder="Όνομα, email, πόλη, ΑΦΜ..." q={q}>
        <select name="kind" defaultValue={kind} className={`${inputClass} w-auto`}>
          {Object.entries(KIND_FILTERS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select name="saleType" defaultValue={saleType} className={`${inputClass} w-auto`}>
          <option value="">Χονδρική & λιανική</option>
          {Object.entries(SALE_TYPE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select name="businessType" defaultValue={businessType} className={`${inputClass} w-auto`}>
          <option value="">Όλα τα είδη πελατών</option>
          {businessTypes.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </SearchBar>

      <Table
        head={["Όνομα", "Είδος", "Πόλη", "Email", "Παραγγελίες", "Τελευταία", "Αγορές", "Οφειλή"]}
        empty={buyers.length === 0 && <EmptyState>Δεν βρέθηκαν αγοραστές.</EmptyState>}
      >
        {buyers.map((b) => {
          const s = stats.get(b.id) ?? EMPTY_STATS;
          return (
            <tr key={b.id} className="hover:bg-stone-50">
              <Td>
                <Link href={`/buyers/${b.id}`} className={linkClass}>
                  {b.name}
                </Link>
                {b.contactPerson && <div className="text-xs text-stone-500">{b.contactPerson}</div>}
              </Td>
              <Td className="text-xs">
                {[b.saleType && SALE_TYPE_LABELS[b.saleType], b.businessType].filter(Boolean).join(" · ") || "—"}
              </Td>
              <Td>{b.city ?? "—"}</Td>
              <Td>{b.email ?? "—"}</Td>
              <Td>{s.orderCount || "—"}</Td>
              <Td>{formatDate(s.lastOrder)}</Td>
              <Td>{s.totalSpent ? formatMoney(s.totalSpent) : "—"}</Td>
              <Td className={s.amountDue > 0.005 ? "font-medium text-red-700" : ""}>
                {s.amountDue > 0.005 ? formatMoney(s.amountDue) : "—"}
              </Td>
            </tr>
          );
        })}
      </Table>
    </div>
  );
}
