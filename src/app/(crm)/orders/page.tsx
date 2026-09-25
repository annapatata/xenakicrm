import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import type { OrderStatus } from "@/generated/prisma/enums";
import { EmptyState, LinkButton, PageHeader, SearchBar, Table, Td, inputClass, linkClass } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { formatDate, formatMoney } from "@/lib/format";
import { ORDER_STATUS_LABELS, SALE_TYPE_LABELS } from "@/lib/orders";
import { OrderStatusBadge } from "./status";

// "open" = confirmed or ready, "unpaid" = sales with money still due
const EXTRA_FILTERS = {
  notes: "📌 Με εκκρεμότητα",
  open: "Ανοιχτές (σε παραγωγή / έτοιμες)",
  unpaid: "Με υπόλοιπο πληρωμής",
} as const;

export default async function OrdersPage(props: PageProps<"/orders">) {
  await requireUser();
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const filter =
    typeof sp.status === "string" && (sp.status in ORDER_STATUS_LABELS || sp.status in EXTRA_FILTERS) ? sp.status : "";

  const where: Prisma.OrderWhereInput = {};
  if (filter === "notes") where.todoNotes = { some: { doneAt: null } };
  else if (filter === "open") where.status = { in: ["CONFIRMED", "READY"] };
  else if (filter === "unpaid") where.status = { in: ["CONFIRMED", "READY", "SHIPPED"] };
  else if (filter) where.status = filter as OrderStatus;
  if (q) {
    where.OR = [
      { number: { contains: q } },
      { invoiceNumber: { contains: q, mode: "insensitive" } },
      {
        buyer: {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { companyName: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
          ],
        },
      },
    ];
  }

  const found = await db.order.findMany({
    where,
    include: {
      buyer: { select: { name: true } },
      payments: { select: { amount: true } },
      items: { select: { quantity: true } },
      todoNotes: { where: { doneAt: null }, select: { text: true }, orderBy: { createdAt: "asc" } },
    },
    orderBy: [{ orderDate: "desc" }, { number: "desc" }],
  });
  const rows = found.map((o) => {
    const paid = o.payments.reduce((sum, p) => sum + Number(p.amount), 0);
    return { ...o, paid, due: Number(o.total) - paid, pieces: o.items.reduce((sum, i) => sum + i.quantity, 0) };
  });
  const orders = filter === "unpaid" ? rows.filter((o) => o.due > 0.005) : rows;
  const totalDue = orders
    .filter((o) => o.status !== "QUOTE" && o.status !== "CANCELLED")
    .reduce((sum, o) => sum + Math.max(o.due, 0), 0);

  return (
    <div>
      <PageHeader
        title="Παραγγελίες"
        subtitle={`${orders.length} παραγγελίες · υπόλοιπο πληρωμών ${formatMoney(totalDue)}`}
        actions={<LinkButton href="/orders/new">+ Νέα παραγγελία</LinkButton>}
      />
      <SearchBar placeholder="Αριθμός, τιμολόγιο ή αγοραστής..." q={q}>
        <select name="status" defaultValue={filter} className={`${inputClass} w-auto`}>
          <option value="">Όλες</option>
          {Object.entries(EXTRA_FILTERS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
          {Object.entries(ORDER_STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </SearchBar>

      <Table
        head={["Αρ.", "Ημερομηνία", "Αγοραστής", "Είδος", "Τεμ.", "Σύνολο", "Υπόλοιπο", "Παράδοση", "Κατάσταση"]}
        empty={orders.length === 0 && <EmptyState>Δεν βρέθηκαν παραγγελίες.</EmptyState>}
      >
        {orders.map((o) => (
          <tr key={o.id} className="hover:bg-stone-50">
            <Td>
              <Link href={`/orders/${o.id}`} className={linkClass}>
                {o.number ?? "—"}
              </Link>
              {o.todoNotes.length > 0 && (
                <span className="ml-1 cursor-help" title={o.todoNotes.map((n) => `• ${n.text}`).join("\n")}>
                  📌{o.todoNotes.length > 1 ? o.todoNotes.length : ""}
                </span>
              )}
            </Td>
            <Td>{formatDate(o.orderDate)}</Td>
            <Td>
              <Link href={`/buyers/${o.buyerId}`} className={linkClass}>
                {o.buyer.name}
              </Link>
            </Td>
            <Td>{SALE_TYPE_LABELS[o.saleType]}</Td>
            <Td>{o.pieces}</Td>
            <Td>{formatMoney(o.total)}</Td>
            <Td className={o.due > 0.005 && o.status !== "QUOTE" && o.status !== "CANCELLED" ? "font-medium text-red-700" : ""}>
              {o.due > 0.005 ? formatMoney(o.due) : "—"}
            </Td>
            <Td>{formatDate(o.deliveryDate)}</Td>
            <Td>
              <OrderStatusBadge status={o.status} />
            </Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
