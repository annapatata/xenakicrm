import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { ConfirmButton } from "@/components/confirm-button";
import {
  Card,
  DetailList,
  EmptyState,
  Field,
  LinkButton,
  PageHeader,
  Select,
  Stat,
  Table,
  Td,
  TextArea,
  linkClass,
  secondaryButtonClass,
} from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatMoney, toDateInput, todayInput } from "@/lib/format";
import { ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS, SALE_TYPE_LABELS } from "@/lib/orders";
import {
  addOrderNote,
  addPayment,
  deleteOrder,
  deleteOrderNote,
  deletePayment,
  setOrderNoteDone,
  updateOrderDetails,
} from "../actions";
import { OrderStatusBadge } from "../status";

export default async function OrderPage(props: PageProps<"/orders/[id]">) {
  const user = await requireUser();
  const { id } = await props.params;

  const order = await db.order.findUnique({
    where: { id },
    include: {
      buyer: true,
      items: { include: { product: true } },
      payments: { orderBy: { date: "asc" } },
      todoNotes: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!order) notFound();

  const pendingNotes = order.todoNotes.filter((n) => !n.doneAt);
  const doneNotes = order.todoNotes.filter((n) => n.doneAt);

  const paid = order.payments.reduce((sum, p) => sum + Number(p.amount), 0);
  const due = Number(order.total) - paid;
  const pieces = order.items.reduce((sum, i) => sum + i.quantity, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title={
          <>
            {order.status === "QUOTE" ? "Προσφορά" : "Παραγγελία"} {order.number ?? ""}{" "}
            <OrderStatusBadge status={order.status} />
          </>
        }
        subtitle={`${formatDate(order.orderDate)} · ${SALE_TYPE_LABELS[order.saleType]} · ${pieces} τεμ.`}
        back={{ href: "/orders", label: "Παραγγελίες" }}
        actions={
          <>
            <a href={`/api/orders/${id}/pdf`} target="_blank" rel="noopener" className={secondaryButtonClass}>
              PDF {order.status === "QUOTE" ? "προσφοράς" : "παραγγελίας"}
            </a>
            <LinkButton href={`/orders/${id}/edit`} secondary>
              Επεξεργασία
            </LinkButton>
            {(order.buyer.email || order.buyer.email2) && (
              <LinkButton href={`/email/new?buyer=${order.buyerId}&order=${id}`} secondary>
                ✉ Αποστολή με email
              </LinkButton>
            )}
            {user.role === "ADMIN" && (
              <ConfirmButton
                action={deleteOrder.bind(null, id)}
                confirm={`Οριστική διαγραφή της παραγγελίας ${order.number ?? ""} (${order.buyer.name}) μαζί με τα είδη και τις πληρωμές της;`}
                className={`${secondaryButtonClass} text-red-700 hover:bg-red-50`}
              >
                Διαγραφή
              </ConfirmButton>
            )}
          </>
        }
      />

      <section className="rounded-lg border border-amber-300 bg-amber-50 p-4 shadow-sm">
        <h2 className="mb-3 font-semibold text-amber-900">
          📌 Εκκρεμότητες {pendingNotes.length > 0 && `(${pendingNotes.length})`}
        </h2>
        {order.todoNotes.length > 0 && (
          <ul className="mb-4 space-y-2">
            {[...pendingNotes, ...doneNotes].map((n) => (
              <li key={n.id} className="flex flex-wrap items-start justify-between gap-3 text-sm">
                <div className={n.doneAt ? "text-stone-400 line-through" : "text-stone-900"}>
                  <p className="whitespace-pre-line">{n.text}</p>
                  <p className="text-xs text-stone-500 no-underline">
                    {n.createdBy ?? "—"} · {formatDateTime(n.createdAt)}
                    {n.doneAt && ` · έγινε από ${n.doneBy ?? "—"} ${formatDateTime(n.doneAt)}`}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <form action={setOrderNoteDone.bind(null, n.id, !n.doneAt)}>
                    <button
                      type="submit"
                      className={
                        n.doneAt
                          ? "text-xs text-stone-500 underline hover:text-stone-900"
                          : "rounded-md bg-emerald-700 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-600"
                      }
                    >
                      {n.doneAt ? "Επαναφορά" : "✓ Έγινε"}
                    </button>
                  </form>
                  <ConfirmButton action={deleteOrderNote.bind(null, n.id)} confirm="Διαγραφή σημείωσης;">
                    Διαγραφή
                  </ConfirmButton>
                </div>
              </li>
            ))}
          </ul>
        )}
        <ActionForm
          action={addOrderNote.bind(null, id)}
          submitLabel="+ Σημείωση"
          secondary
          className="flex flex-wrap items-end gap-3"
        >
          <Field
            label="Νέα εκκρεμότητα"
            name="text"
            required
            placeholder="π.χ. Να εκδοθεί τιμολόγιο"
            className="min-w-64 flex-1"
          />
        </ActionForm>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Αγοραστής">
          <DetailList
            items={[
              [
                "Όνομα",
                <Link key="buyer" href={`/buyers/${order.buyerId}`} className={linkClass}>
                  {order.buyer.name}
                </Link>,
              ],
              ["Επωνυμία", order.buyer.companyName],
              ["ΑΦΜ", order.buyer.vatNumber],
              ["Email", order.buyer.email],
              ["Τηλέφωνο", order.buyer.phone],
              ["Μεταφορική", order.buyer.shippingInfo],
            ]}
          />
        </Card>

        <Card title="Ποσά">
          <div className="grid grid-cols-2 gap-4">
            <Stat label="Καθαρό" value={formatMoney(order.netTotal)} />
            <Stat label={`ΦΠΑ ${Math.round(Number(order.vatRate) * 100)}%`} value={formatMoney(order.vatAmount)} />
            <Stat label="Σύνολο" value={formatMoney(order.total)} />
            <Stat label="Προκαταβολή" value={order.depositAmount === null ? "—" : formatMoney(order.depositAmount)} />
            <Stat label="Πληρωμένα" value={formatMoney(paid)} tone={paid > 0 ? "green" : undefined} />
            <Stat
              label="Υπόλοιπο"
              value={formatMoney(due)}
              tone={due > 0.005 && order.status !== "QUOTE" && order.status !== "CANCELLED" ? "red" : undefined}
            />
          </div>
        </Card>

        <Card title="Κατάσταση, παράδοση & τιμολόγηση">
          <ActionForm action={updateOrderDetails.bind(null, id)} submitLabel="Αποθήκευση" className="space-y-3">
            <Select label="Κατάσταση" name="status" defaultValue={order.status}>
              {Object.entries(ORDER_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
            <Field label="Παράδοση" name="deliveryDate" type="date" defaultValue={toDateInput(order.deliveryDate)} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Αρ. τιμολογίου" name="invoiceNumber" defaultValue={order.invoiceNumber ?? ""} />
              <Field label="Ημ. τιμολογίου" name="invoiceDate" type="date" defaultValue={toDateInput(order.invoiceDate)} />
            </div>
            <Field label="MARK myDATA" name="myDataMark" defaultValue={order.myDataMark ?? ""} />
            <Field
              label="Όροι παράδοσης"
              name="deliveryTerms"
              defaultValue={order.deliveryTerms ?? ""}
              hint="Στο PDF, μετά το «ΠΑΡΑΔΟΣΗ:»."
            />
            <TextArea
              label="Σημειώσεις για τον πελάτη"
              name="customerNotes"
              defaultValue={order.customerNotes ?? ""}
              placeholder="Εμφανίζονται στο κουτί «Σημειώσεις» του PDF"
            />
            <TextArea label="Εσωτερικές σημειώσεις" name="notes" defaultValue={order.notes ?? ""} />
          </ActionForm>
          {(order.productionDays !== null || order.deliveryTerms) && (
            <p className="mt-3 text-xs text-stone-500">
              {[
                order.productionDays !== null && `Παραγωγή: ${order.productionDays} μέρες`,
                order.deliveryTerms,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </Card>
      </div>

      <Card title="Είδη">
        <Table head={["Είδος", "Χρώμα", "Υφή", "Τεμ.", "Τιμή μον.", "Έκπτ.", "Σύνολο"]}>
          {order.items.map((i) => (
            <tr key={i.id}>
              <Td>
                {i.product ? (
                  <Link href={`/products/${i.product.id}`} className={linkClass}>
                    {i.description}
                  </Link>
                ) : (
                  i.description
                )}
              </Td>
              <Td>{i.color ?? "—"}</Td>
              <Td>{i.finish ?? "—"}</Td>
              <Td>{i.quantity}</Td>
              <Td>{formatMoney(i.unitPrice)}</Td>
              <Td>{Number(i.discountPercent) ? `${Math.round(Number(i.discountPercent) * 10000) / 100}%` : "—"}</Td>
              <Td>{formatMoney(i.lineTotal)}</Td>
            </tr>
          ))}
          <tr className="font-semibold">
            <Td>Καθαρό σύνολο</Td>
            <Td>{""}</Td>
            <Td>{""}</Td>
            <Td>{pieces}</Td>
            <Td>{""}</Td>
            <Td>{""}</Td>
            <Td>{formatMoney(order.netTotal)}</Td>
          </tr>
        </Table>
      </Card>

      <Card title="Πληρωμές">
        <ActionForm
          action={addPayment.bind(null, id)}
          submitLabel="Καταχώριση πληρωμής"
          className="mb-5 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-5"
        >
          <Field
            label="Ποσό (€)"
            name="amount"
            inputMode="decimal"
            required
            defaultValue={due > 0.005 ? due.toFixed(2).replace(".", ",") : ""}
          />
          <Field label="Ημερομηνία" name="date" type="date" required defaultValue={todayInput()} />
          <Select label="Τρόπος" name="method" defaultValue="BANK">
            {Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <Field label="Σημείωση" name="notes" className="lg:col-span-2" placeholder="π.χ. προκαταβολή" />
        </ActionForm>
        <Table
          head={["Ημερομηνία", "Ποσό", "Τρόπος", "Σημείωση", ""]}
          empty={order.payments.length === 0 && <EmptyState>Δεν υπάρχουν πληρωμές.</EmptyState>}
        >
          {order.payments.map((p) => (
            <tr key={p.id}>
              <Td>{formatDate(p.date)}</Td>
              <Td>{formatMoney(p.amount)}</Td>
              <Td>{PAYMENT_METHOD_LABELS[p.method]}</Td>
              <Td>{p.notes ?? "—"}</Td>
              <Td className="text-right">
                {user.role === "ADMIN" && (
                  <ConfirmButton action={deletePayment.bind(null, p.id)} confirm="Διαγραφή πληρωμής;">
                    Διαγραφή
                  </ConfirmButton>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
