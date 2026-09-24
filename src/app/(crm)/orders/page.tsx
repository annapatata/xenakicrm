import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import type { OrderStatus } from "@/generated/prisma/enums";
import { EmptyState, LinkButton, PageHeader, SearchBar, Table, Td, inputClass, linkClass } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { formatDate, formatMoney, fullName } from "@/lib/format";
import { ORDER_STATUS_LABELS, OrderStatusBadge } from "./status";

export default async function OrdersPage(props: PageProps<"/orders">) {
  await requireUser();
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const status = typeof sp.status === "string" && sp.status in ORDER_STATUS_LABELS ? (sp.status as OrderStatus) : "";

  const where: Prisma.OrderWhereInput = {};
  if (status) where.status = status;
  if (q) {
    where.buyer = {
      OR: [
        { firstName: { contains: q, mode: "insensitive" } },
        { lastName: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
      ],
    };
  }

  const orders = await db.order.findMany({
    where,
    include: { buyer: true, _count: { select: { items: true } } },
    orderBy: { orderDate: "desc" },
  });

  return (
    <div>
      <PageHeader
        title="Παραγγελίες"
        subtitle={`${orders.length} παραγγελίες`}
        actions={<LinkButton href="/orders/new">+ Νέα παραγγελία</LinkButton>}
      />
      <SearchBar placeholder="Όνομα ή email αγοραστή..." q={q}>
        <select name="status" defaultValue={status} className={`${inputClass} w-auto`}>
          <option value="">Όλες οι καταστάσεις</option>
          {Object.entries(ORDER_STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </SearchBar>

      <Table
        head={["Ημερομηνία", "Αγοραστής", "Είδη", "Σύνολο", "Κατάσταση"]}
        empty={orders.length === 0 && <EmptyState>Δεν βρέθηκαν παραγγελίες.</EmptyState>}
      >
        {orders.map((o) => (
          <tr key={o.id} className="hover:bg-stone-50">
            <Td>
              <Link href={`/orders/${o.id}`} className={linkClass}>
                {formatDate(o.orderDate)}
              </Link>
            </Td>
            <Td>
              <Link href={`/buyers/${o.buyerId}`} className={linkClass}>
                {fullName(o.buyer)}
              </Link>
            </Td>
            <Td>{o._count.items}</Td>
            <Td>{formatMoney(o.total)}</Td>
            <Td>
              <OrderStatusBadge status={o.status} />
            </Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
