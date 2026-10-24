import { ActionForm } from "@/components/action-form";
import { Field, Select, TextArea } from "@/components/ui";
import type { Buyer, Order, OrderItem, Product } from "@/generated/prisma/client";
import { toDateInput, todayInput } from "@/lib/format";
import type { FormState } from "@/lib/forms";
import { ORDER_STATUS_LABELS } from "@/lib/orders";
import { OrderItemsEditor } from "./order-items-editor";

type BuyerOption = Pick<Buyer, "id" | "name" | "city" | "saleType" | "vatRate">;

// New order, or editing one (buyer, lines, delivery...): the server recomputes all totals
export function OrderForm({
  action,
  submitLabel,
  buyers,
  products,
  colors,
  depositPercent,
  buyerId = "",
  order,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  submitLabel: string;
  buyers: BuyerOption[];
  products: Product[];
  colors: string[];
  depositPercent: number;
  buyerId?: string;
  order?: Order & { items: OrderItem[] };
}) {
  const buyer = buyers.find((b) => b.id === (order?.buyerId ?? buyerId));

  return (
    <ActionForm action={action} submitLabel={submitLabel} className="max-w-6xl space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Select label="Αγοραστής" name="buyerId" required defaultValue={buyer?.id ?? ""}>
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
        <Field
          label="Ημερομηνία"
          name="orderDate"
          type="date"
          required
          defaultValue={order ? toDateInput(order.orderDate) : todayInput()}
        />
        <Select label="Κατάσταση" name="status" defaultValue={order?.status ?? "QUOTE"}>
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
        defaultSaleType={order?.saleType ?? buyer?.saleType ?? "WHOLESALE"}
        defaultVatRate={String(Number(order?.vatRate ?? buyer?.vatRate ?? 0.24))}
        depositPercent={depositPercent}
        initialItems={order?.items.map((i) => ({
          productId: i.productId ?? "",
          description: i.description,
          color: i.color ?? "",
          finish: i.finish ?? "",
          quantity: String(i.quantity),
          unitPrice: i.unitPrice.toString(),
          discount: String(Math.round(Number(i.discountPercent) * 10000) / 100),
        }))}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Field
          label="Μέρες παραγωγής"
          name="productionDays"
          type="number"
          min={0}
          defaultValue={order?.productionDays ?? ""}
        />
        <Field label="Παράδοση" name="deliveryDate" type="date" defaultValue={toDateInput(order?.deliveryDate)} />
        <Field
          label="Χρόνος παράδοσης"
          name="deliveryTerms"
          placeholder="π.χ. 6-12 εργάσιμες από την προκαταβολή"
          defaultValue={order?.deliveryTerms ?? ""}
        />
      </div>
      <TextArea label="Σημειώσεις" name="notes" defaultValue={order?.notes ?? ""} />
    </ActionForm>
  );
}
