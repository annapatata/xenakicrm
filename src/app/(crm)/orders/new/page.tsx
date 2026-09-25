import { ActionForm } from "@/components/action-form";
import { Field, PageHeader, Select, TextArea } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { todayInput } from "@/lib/format";
import { ORDER_STATUS_LABELS } from "@/lib/orders";
import { getColorSuggestions } from "@/lib/products";
import { getSetting } from "@/lib/settings";
import { createOrder } from "../actions";
import { OrderItemsEditor } from "../order-items-editor";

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
        <ActionForm action={createOrder} submitLabel="Δημιουργία" className="max-w-6xl space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Select label="Αγοραστής" name="buyerId" required defaultValue={buyerId}>
              <option value="" disabled>
                Επιλέξτε...
              </option>
              {buyers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                  {b.city ? ` · ${b.city}` : ""}
                </option>
              ))}
            </Select>
            <Field label="Ημερομηνία" name="orderDate" type="date" required defaultValue={todayInput()} />
            <Select label="Κατάσταση" name="status" defaultValue="QUOTE">
              {Object.entries(ORDER_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <OrderItemsEditor
            products={products.map((p) => ({
              id: p.id,
              name: p.name,
              retail: p.retailPrice.toString(),
              wholesale: p.wholesalePrice?.toString() ?? null,
              finish: p.finish,
            }))}
            colors={colors}
            defaultSaleType={buyer?.saleType ?? "WHOLESALE"}
            defaultVatRate={buyer ? String(Number(buyer.vatRate)) : "0.24"}
            depositPercent={depositPercent}
          />
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Μέρες παραγωγής" name="productionDays" type="number" min={0} />
            <Field label="Παράδοση" name="deliveryDate" type="date" />
            <Field
              label="Χρόνος παράδοσης"
              name="deliveryTerms"
              placeholder="π.χ. 6-12 εργάσιμες από την προκαταβολή"
            />
          </div>
          <TextArea label="Σημειώσεις" name="notes" />
        </ActionForm>
      )}
    </div>
  );
}
