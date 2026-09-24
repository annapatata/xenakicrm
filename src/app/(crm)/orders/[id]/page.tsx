import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Card, DetailList, PageHeader, Select, Table, Td, linkClass } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { formatDate, formatMoney, fullName } from "@/lib/format";
import { updateOrderStatus } from "../actions";
import { ORDER_STATUS_LABELS, OrderStatusBadge } from "../status";

export default async function OrderPage(props: PageProps<"/orders/[id]">) {
  await requireUser();
  const { id } = await props.params;

  const order = await db.order.findUnique({
    where: { id },
    include: { buyer: true, items: { include: { product: true } } },
  });
  if (!order) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        title={
          <>
            Παραγγελία {formatDate(order.orderDate)} <OrderStatusBadge status={order.status} />
          </>
        }
        subtitle={`Σύνολο ${formatMoney(order.total)}`}
        back={{ href: "/orders", label: "Παραγγελίες" }}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Αγοραστής">
          <DetailList
            items={[
              [
                "Όνομα",
                <Link key="buyer" href={`/buyers/${order.buyerId}`} className={linkClass}>
                  {fullName(order.buyer)}
                </Link>,
              ],
              ["Email", order.buyer.email],
              ["Τηλέφωνο", order.buyer.phone],
              ["Διεύθυνση", [order.buyer.address, order.buyer.zipCode].filter(Boolean).join(", ")],
              ["Σημειώσεις", order.notes],
            ]}
          />
        </Card>
        <Card title="Κατάσταση">
          <ActionForm
            action={updateOrderStatus.bind(null, id)}
            submitLabel="Αποθήκευση"
            className="flex flex-wrap items-end gap-3"
          >
            <Select label="Κατάσταση" name="status" defaultValue={order.status} className="w-56">
              {Object.entries(ORDER_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </ActionForm>
        </Card>
      </div>

      <Card title="Είδη">
        <Table head={["Είδος", "Ποσότητα", "Τιμή μονάδας", "Σύνολο"]}>
          {order.items.map((i) => (
            <tr key={i.id}>
              <Td>
                {i.description}
                {i.product && i.product.name !== i.description && (
                  <span className="text-stone-400"> ({i.product.name})</span>
                )}
              </Td>
              <Td>{i.quantity}</Td>
              <Td>{formatMoney(i.unitPrice)}</Td>
              <Td>{formatMoney(i.quantity * Number(i.unitPrice))}</Td>
            </tr>
          ))}
          <tr className="font-semibold">
            <Td>Σύνολο</Td>
            <Td>{""}</Td>
            <Td>{""}</Td>
            <Td>{formatMoney(order.total)}</Td>
          </tr>
        </Table>
      </Card>
    </div>
  );
}
