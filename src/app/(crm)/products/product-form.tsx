import { ActionForm } from "@/components/action-form";
import { Checkbox, Field } from "@/components/ui";
import type { Product } from "@/generated/prisma/client";
import type { FormState } from "@/lib/forms";

export function ProductForm({
  action,
  product,
  categories,
  submitLabel,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  product?: Product;
  categories: string[];
  submitLabel: string;
}) {
  return (
    <ActionForm action={action} submitLabel={submitLabel} className="max-w-3xl space-y-6">
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <Field label="Όνομα" name="name" required defaultValue={product?.name} className="sm:col-span-2" />
        <Field label="Κωδικός (SKU)" name="sku" defaultValue={product?.sku ?? ""} />
        <Field label="Κατηγορία" name="category" list="product-categories" defaultValue={product?.category ?? ""} />
        <datalist id="product-categories">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <Field
          label="Τιμή (€)"
          name="price"
          inputMode="decimal"
          required
          defaultValue={product ? product.price.toString() : ""}
          placeholder="0,00"
        />
        <div />
        <Field label="Σύνδεσμος εικόνας" name="imageUrl" type="url" defaultValue={product?.imageUrl ?? ""} />
        <Field label="Σελίδα στο site" name="websiteUrl" type="url" defaultValue={product?.websiteUrl ?? ""} />
      </fieldset>
      <Checkbox label="Διαθέσιμο" name="active" defaultChecked={product ? product.active : true} />
    </ActionForm>
  );
}
