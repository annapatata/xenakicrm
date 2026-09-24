import { ActionForm } from "@/components/action-form";
import { Field, PageHeader, Select, TextArea } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { fullName, todayInput } from "@/lib/format";
import { createOrder } from "../actions";
import { OrderItemsEditor } from "../order-items-editor";
import { ORDER_STATUS_LABELS } from "../status";

export default async function NewOrderPage(props: PageProps<"/orders/new">) {
  await requireUser();
  const sp = await props.searchParams;
  const buyerId = typeof sp.buyerId === "string" ? sp.buyerId : "";

  const [buyers, products] = await Promise.all([
    db.buyer.findMany({ orderBy: [{ lastName: "asc" }, { firstName: "asc" }] }),
    db.product.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
  ]);

  return (
    <div>
      <PageHeader
        title="Νέα παραγγελία"
        back={buyerId ? { href: `/buyers/${buyerId}`, label: "Αγοραστής" } : { href: "/orders", label: "Παραγγελίες" }}
      />
      {buyers.length === 0 ? (
        <p className="text-stone-600">Προσθέστε πρώτα έναν αγοραστή.</p>
      ) : (
        <ActionForm action={createOrder} submitLabel="Δημιουργία παραγγελίας" className="max-w-4xl space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Select label="Αγοραστής" name="buyerId" required defaultValue={buyerId}>
              <option value="" disabled>
                Επιλέξτε...
              </option>
              {buyers.map((b) => (
                <option key={b.id} value={b.id}>
                  {fullName(b)}
                  {b.email ? ` · ${b.email}` : ""}
                </option>
              ))}
            </Select>
            <Field label="Ημερομηνία" name="orderDate" type="date" required defaultValue={todayInput()} />
            <Select label="Κατάσταση" name="status" defaultValue="PENDING">
              {Object.entries(ORDER_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <OrderItemsEditor
            products={products.map((p) => ({ id: p.id, name: p.name, price: p.price.toString() }))}
          />
          <TextArea label="Σημειώσεις" name="notes" />
        </ActionForm>
      )}
    </div>
  );
}
