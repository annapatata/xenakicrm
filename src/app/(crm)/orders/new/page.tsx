import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { getColorSuggestions } from "@/lib/products";
import { getSetting } from "@/lib/settings";
import { createOrder } from "../actions";
import { OrderForm } from "../order-form";

export default async function NewOrderPage(props: PageProps<"/orders/new">) {
  await requireUser();
  const sp = await props.searchParams;
  const buyerId = typeof sp.buyerId === "string" ? sp.buyerId : "";

  const [buyers, products, colors, depositPercent] = await Promise.all([
    db.buyer.findMany({ select: { id: true, name: true, city: true, saleType: true, vatRate: true }, orderBy: { name: "asc" } }),
    db.product.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    getColorSuggestions(),
    getSetting("order_deposit_percent"),
  ]);
  const buyer = buyers.find((b) => b.id === buyerId);

  return (
    <div>
      <PageHeader
        title="Νέα παραγγελία / προσφορά"
        back={buyer ? { href: `/buyers/${buyerId}`, label: buyer.name } : { href: "/orders", label: "Παραγγελίες" }}
      />
      {buyers.length === 0 ? (
        <p className="text-stone-600">Προσθέστε πρώτα έναν αγοραστή.</p>
      ) : (
        <OrderForm
          action={createOrder}
          submitLabel="Δημιουργία"
          buyers={buyers}
          products={products}
          colors={colors}
          depositPercent={depositPercent}
          buyerId={buyerId}
        />
      )}
    </div>
  );
}
