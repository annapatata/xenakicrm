import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { getColorSuggestions } from "@/lib/products";
import { getSetting } from "@/lib/settings";
import { updateOrder } from "../../actions";
import { OrderForm } from "../../order-form";

export default async function EditOrderPage(props: PageProps<"/orders/[id]/edit">) {
  await requireUser();
  const { id } = await props.params;

  const order = await db.order.findUnique({ where: { id }, include: { items: { orderBy: { id: "asc" } } } });
  if (!order) notFound();
  const itemProductIds = order.items.map((i) => i.productId).filter((p): p is string => Boolean(p));

  const [buyers, products, colors, depositPercent] = await Promise.all([
    db.buyer.findMany({ select: { id: true, name: true, city: true, saleType: true, vatRate: true }, orderBy: { name: "asc" } }),
    // Inactive products already on the order stay selectable
    db.product.findMany({ where: { OR: [{ active: true }, { id: { in: itemProductIds } }] }, orderBy: { name: "asc" } }),
    getColorSuggestions(),
    getSetting("order_deposit_percent"),
  ]);
  const label = `${order.status === "QUOTE" ? "Προσφορά" : "Παραγγελία"} ${order.number ?? ""}`.trim();

  return (
    <div>
      <PageHeader title={`Επεξεργασία: ${label}`} back={{ href: `/orders/${id}`, label }} />
      <OrderForm
        action={updateOrder.bind(null, id)}
        submitLabel="Αποθήκευση"
        buyers={buyers}
        products={products}
        colors={colors}
        depositPercent={depositPercent}
        order={order}
      />
    </div>
  );
}
