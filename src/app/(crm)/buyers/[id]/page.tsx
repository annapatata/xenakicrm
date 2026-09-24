import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, DetailList, EmptyState, LinkButton, PageHeader, Stat, Table, Td, linkClass } from "@/components/ui";
import { EMPTY_STATS, getBuyerStats } from "@/lib/buyers";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { formatDate, formatMoney, fullName } from "@/lib/format";
import { OrderStatusBadge } from "../../orders/status";

export default async function BuyerPage(props: PageProps<"/buyers/[id]">) {
  await requireUser();
  const { id } = await props.params;

  const buyer = await db.buyer.findUnique({
    where: { id },
    include: {
      orders: {
        include: { items: true },
        orderBy: { orderDate: "desc" },
      },
    },
  });
  if (!buyer) notFound();
  const stats = (await getBuyerStats([id])).get(id) ?? EMPTY_STATS;

  return (
    <div className="space-y-6">
      <PageHeader
        title={fullName(buyer)}
        subtitle={`Πελάτης από ${formatDate(buyer.createdAt)}`}
        back={{ href: "/buyers", label: "Αγοραστές" }}
        actions={
          <>
            <LinkButton href={`/orders/new?buyerId=${id}`}>+ Νέα παραγγελία</LinkButton>
            <LinkButton href={`/buyers/${id}/edit`} secondary>
              Επεξεργασία
            </LinkButton>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Στοιχεία">
          <DetailList
            items={[
              ["Τηλέφωνο", buyer.phone],
              ["Email", buyer.email],
              ["Διεύθυνση", [buyer.address, buyer.zipCode].filter(Boolean).join(", ")],
              ["Σημειώσεις", buyer.notes],
            ]}
          />
        </Card>
        <Card title="Σύνοψη">
          <div className="grid grid-cols-3 gap-4">
            <Stat label="Παραγγελίες" value={stats.orderCount} />
            <Stat label="Τελευταία" value={formatDate(stats.lastOrder)} />
            <Stat label="Σύνολο αγορών" value={formatMoney(stats.totalSpent)} />
          </div>
          <p className="mt-3 text-xs text-stone-500">Οι ακυρωμένες παραγγελίες δεν μετράνε.</p>
        </Card>
      </div>

      <Card title="Παραγγελίες">
        <Table
          head={["Ημερομηνία", "Είδη", "Σύνολο", "Κατάσταση"]}
          empty={buyer.orders.length === 0 && <EmptyState>Δεν υπάρχουν παραγγελίες.</EmptyState>}
        >
          {buyer.orders.map((o) => (
            <tr key={o.id} className="hover:bg-stone-50">
              <Td>
                <Link href={`/orders/${o.id}`} className={linkClass}>
                  {formatDate(o.orderDate)}
                </Link>
              </Td>
              <Td>{o.items.map((i) => (i.quantity > 1 ? `${i.quantity}× ${i.description}` : i.description)).join(", ")}</Td>
              <Td>{formatMoney(o.total)}</Td>
              <Td>
                <OrderStatusBadge status={o.status} />
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
