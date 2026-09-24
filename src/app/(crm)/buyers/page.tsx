import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { EmptyState, LinkButton, PageHeader, SearchBar, Table, Td, linkClass } from "@/components/ui";
import { EMPTY_STATS, getBuyerStats } from "@/lib/buyers";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { formatDate, formatMoney, fullName } from "@/lib/format";

export default async function BuyersPage(props: PageProps<"/buyers">) {
  await requireUser();
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  const where: Prisma.BuyerWhereInput = q
    ? {
        OR: [
          { firstName: { contains: q, mode: "insensitive" } },
          { lastName: { contains: q, mode: "insensitive" } },
          { email: { contains: q, mode: "insensitive" } },
          { phone: { contains: q } },
        ],
      }
    : {};

  const buyers = await db.buyer.findMany({ where, orderBy: [{ lastName: "asc" }, { firstName: "asc" }] });
  const stats = await getBuyerStats(buyers.map((b) => b.id));

  return (
    <div>
      <PageHeader
        title="Αγοραστές"
        subtitle={`${buyers.length} ${buyers.length === 1 ? "αγοραστής" : "αγοραστές"}`}
        actions={<LinkButton href="/buyers/new">+ Νέος αγοραστής</LinkButton>}
      />
      <SearchBar placeholder="Όνομα, email, τηλέφωνο..." q={q} />

      <Table
        head={["Ονοματεπώνυμο", "Τηλέφωνο", "Email", "Παραγγελίες", "Τελευταία", "Σύνολο αγορών"]}
        empty={buyers.length === 0 && <EmptyState>Δεν βρέθηκαν αγοραστές.</EmptyState>}
      >
        {buyers.map((b) => {
          const s = stats.get(b.id) ?? EMPTY_STATS;
          return (
            <tr key={b.id} className="hover:bg-stone-50">
              <Td>
                <Link href={`/buyers/${b.id}`} className={linkClass}>
                  {fullName(b)}
                </Link>
              </Td>
              <Td>{b.phone ?? "—"}</Td>
              <Td>{b.email ?? "—"}</Td>
              <Td>{s.orderCount}</Td>
              <Td>{formatDate(s.lastOrder)}</Td>
              <Td>{formatMoney(s.totalSpent)}</Td>
            </tr>
          );
        })}
      </Table>
    </div>
  );
}
