import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/confirm-button";
import {
  Card,
  DetailList,
  EmptyState,
  LinkButton,
  PageHeader,
  Stat,
  Table,
  Td,
  linkClass,
  secondaryButtonClass,
} from "@/components/ui";
import { EMPTY_STATS, getBuyerStats } from "@/lib/buyers";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { formatDate, formatMoney } from "@/lib/format";
import { SALE_TYPE_LABELS } from "@/lib/orders";
import { EmailHistory } from "../../email/email-history";
import { OrderStatusBadge } from "../../orders/status";
import { deleteBuyer } from "../actions";

export default async function BuyerPage(props: PageProps<"/buyers/[id]">) {
  const user = await requireUser();
  const { id } = await props.params;

  const buyer = await db.buyer.findUnique({
    where: { id },
    include: {
      orders: {
        include: {
          items: true,
          payments: { select: { amount: true } },
          todoNotes: { where: { doneAt: null }, select: { text: true } },
        },
        orderBy: { orderDate: "desc" },
      },
    },
  });
  if (!buyer) notFound();
  const stats = (await getBuyerStats([id])).get(id) ?? EMPTY_STATS;

  // Only filled-in fields are listed; most buyers come from a mailing list with just an email
  const details = (
    [
      ["Υπεύθυνος", buyer.contactPerson],
      ["Email", [buyer.email, buyer.email2].filter(Boolean).join(", ")],
      ["Τηλέφωνο", [buyer.phone, buyer.phone2].filter(Boolean).join(", ")],
      ["Είδος", [buyer.saleType && SALE_TYPE_LABELS[buyer.saleType], buyer.businessType].filter(Boolean).join(" · ")],
      ["Κατηγορία", buyer.category],
      ["Σκοπός", buyer.purpose],
      ["Ιδιότητα", buyer.occupation],
      ["Πηγή", buyer.source],
      ["Διεύθυνση", [buyer.address, buyer.city, buyer.zipCode, buyer.country].filter(Boolean).join(", ")],
    ] as [string, string | null][]
  ).filter(([, v]) => v);
  const invoicing = (
    [
      ["Επωνυμία", buyer.companyName],
      ["ΑΦΜ", buyer.vatNumber],
      ["Δ.Ο.Υ.", buyer.taxOffice],
      ["ΦΠΑ", `${Math.round(Number(buyer.vatRate) * 100)}%`],
      ["Μεταφορική", buyer.shippingInfo],
    ] as [string, string | null][]
  ).filter(([, v]) => v);

  return (
    <div className="space-y-6">
      <PageHeader
        title={buyer.name}
        subtitle={buyer.companyName && buyer.companyName !== buyer.name ? buyer.companyName : undefined}
        back={{ href: "/buyers", label: "Αγοραστές" }}
        actions={
          <>
            <LinkButton href={`/orders/new?buyerId=${id}`}>+ Νέα παραγγελία</LinkButton>
            {(buyer.email || buyer.email2) && (
              <LinkButton href={`/email/new?buyer=${id}`} secondary>
                ✉ Email
              </LinkButton>
            )}
            <LinkButton href={`/buyers/${id}/edit`} secondary>
              Επεξεργασία
            </LinkButton>
            {user.role === "ADMIN" && (
              <ConfirmButton
                action={deleteBuyer.bind(null, id)}
                confirm={
                  buyer.orders.length > 0
                    ? `Οριστική διαγραφή του αγοραστή ${buyer.name} ΜΑΖΙ με ${buyer.orders.length} παραγγελίες/προσφορές του (είδη και πληρωμές);`
                    : `Οριστική διαγραφή του αγοραστή ${buyer.name};`
                }
                className={`${secondaryButtonClass} text-red-700 hover:bg-red-50`}
              >
                Διαγραφή
              </ConfirmButton>
            )}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Στοιχεία">
          <DetailList items={[...details, ["Σημειώσεις", buyer.notes]]} />
        </Card>
        <Card title="Τιμολόγηση">
          <DetailList items={invoicing} />
        </Card>
        <Card title="Σύνοψη">
          <div className="grid grid-cols-2 gap-4">
            <Stat label="Παραγγελίες" value={stats.orderCount} />
            <Stat label="Τελευταία" value={formatDate(stats.lastOrder)} />
            <Stat label="Σύνολο αγορών" value={formatMoney(stats.totalSpent)} />
            <Stat
              label="Οφειλή"
              value={formatMoney(stats.amountDue)}
              tone={stats.amountDue > 0.005 ? "red" : undefined}
            />
          </div>
          <p className="mt-3 text-xs text-stone-500">Οι προσφορές και οι ακυρωμένες παραγγελίες δεν μετράνε.</p>
        </Card>
      </div>

      <Card title="Παραγγελίες & προσφορές">
        <Table
          head={["Αρ.", "Ημερομηνία", "Είδη", "Σύνολο", "Πληρωμένα", "Κατάσταση"]}
          empty={buyer.orders.length === 0 && <EmptyState>Δεν υπάρχουν παραγγελίες.</EmptyState>}
        >
          {buyer.orders.map((o) => (
            <tr key={o.id} className="hover:bg-stone-50">
              <Td>
                <Link href={`/orders/${o.id}`} className={linkClass}>
                  {o.number ?? "—"}
                </Link>
                {o.todoNotes.length > 0 && (
                  <span className="ml-1 cursor-help" title={o.todoNotes.map((n) => `• ${n.text}`).join("\n")}>
                    📌
                  </span>
                )}
              </Td>
              <Td>{formatDate(o.orderDate)}</Td>
              <Td>{o.items.reduce((sum, i) => sum + i.quantity, 0)} τεμ.</Td>
              <Td>{formatMoney(o.total)}</Td>
              <Td>{formatMoney(o.payments.reduce((sum, p) => sum + Number(p.amount), 0))}</Td>
              <Td>
                <OrderStatusBadge status={o.status} />
              </Td>
            </tr>
          ))}
        </Table>
      </Card>

      <EmailHistory kind="buyer" id={id} email={buyer.email ?? buyer.email2} />
    </div>
  );
}
