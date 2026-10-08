import { db } from "@/lib/db";
import { formatDate, formatMoney } from "@/lib/format";
import { secondaryButtonClass, inputClass, linkClass } from "@/components/ui";
import { documentTitle } from "@/lib/pdf/order-pdf";

// The buyer's orders that can go with an email as PDF, newest first
export async function attachableOrders(buyerId: string | null) {
  if (!buyerId) return [];
  const orders = await db.order.findMany({
    where: { buyerId, status: { not: "CANCELLED" } },
    select: { id: true, number: true, status: true, orderDate: true, total: true },
    orderBy: { orderDate: "desc" },
  });
  return orders.map((o) => ({
    id: o.id,
    label: `${documentTitle(o.status)} ${o.number ?? ""} · ${formatDate(o.orderDate)} · ${formatMoney(o.total)}`,
  }));
}

// "📎 ΠΡΟΣΦΟΡΑ 252916.pdf" with preview and remove, or a picker to attach one of the buyer's orders.
// Once sent, only the name of the file that went is shown.
export async function OrderAttachment({
  attachOrderId,
  sentName,
  buyerId,
  editable,
  remove,
  attach,
}: {
  attachOrderId: string | null;
  sentName: string | null;
  buyerId: string | null;
  editable: boolean;
  remove: () => Promise<void>;
  attach: (formData: FormData) => Promise<void>;
}) {
  if (!editable) {
    return sentName ? <p className="text-sm">📎 {sentName}</p> : null;
  }
  const orders = await attachableOrders(buyerId);
  // Looked up on its own: it may since have been cancelled
  const attached = attachOrderId
    ? await db.order.findUnique({ where: { id: attachOrderId }, select: { status: true, number: true } })
    : null;

  return (
    <div className="flex flex-wrap items-center gap-2 rounded border border-stone-200 bg-stone-50 p-2 text-sm">
      {attached ? (
        <>
          <span>
            📎 <span className="font-medium">{`${documentTitle(attached.status)} ${attached.number ?? ""}`.trim()}.pdf</span>
          </span>
          <a href={`/api/orders/${attachOrderId}/pdf`} target="_blank" rel="noopener" className={linkClass}>
            προβολή
          </a>
          <form action={remove}>
            <button className="text-xs text-stone-500 underline hover:text-red-700">αφαίρεση</button>
          </form>
        </>
      ) : orders.length ? (
        <form action={attach} className="flex flex-wrap items-center gap-2">
          <span className="text-stone-600">Επισύναψη PDF:</span>
          <select name="order" className={`${inputClass} w-auto py-1`} aria-label="Παραγγελία">
            {orders.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
          <button className={`${secondaryButtonClass} py-1`}>Επισύναψη</button>
        </form>
      ) : (
        <span className="text-stone-500">Χωρίς συνημμένο (ο αποστολέας δεν είναι αγοραστής με παραγγελίες).</span>
      )}
    </div>
  );
}
