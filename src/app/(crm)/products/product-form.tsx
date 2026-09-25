import { ActionForm } from "@/components/action-form";
import { Checkbox, Field, TextArea } from "@/components/ui";
import type { Product } from "@/generated/prisma/client";
import type { FormState } from "@/lib/forms";

const num = (v: { toString(): string } | null | undefined) => (v === null || v === undefined ? "" : v.toString());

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
        <Field label="Όνομα" name="name" required defaultValue={product?.name} />
        <Field label="Κωδικός" name="sku" defaultValue={product?.sku ?? ""} placeholder="π.χ. Achinos_L" />
        <Field label="Κατηγορία" name="category" list="product-categories" defaultValue={product?.category ?? ""} />
        <datalist id="product-categories">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <Field label="Είδος" name="type" defaultValue={product?.type ?? ""} placeholder="π.χ. ΒΑΖΟ" />
        <Field label="Σειρά" name="series" defaultValue={product?.series ?? ""} />
        <Field label="Κατάλογος" name="catalogRef" defaultValue={product?.catalogRef ?? ""} hint="Σελίδα ή ενότητα του καταλόγου" />
        <TextArea label="Περιγραφή" name="description" defaultValue={product?.description ?? ""} className="sm:col-span-2" />
      </fieldset>

      <fieldset className="grid gap-4 rounded-lg border border-stone-200 p-4 sm:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">Τιμές (χωρίς ΦΠΑ)</legend>
        <Field
          label="Λιανική (€)"
          name="retailPrice"
          inputMode="decimal"
          required
          defaultValue={num(product?.retailPrice)}
          placeholder="0,00"
        />
        <Field
          label="Χονδρική (€)"
          name="wholesalePrice"
          inputMode="decimal"
          defaultValue={num(product?.wholesalePrice)}
          placeholder="0,00"
        />
      </fieldset>

      <fieldset className="grid gap-4 rounded-lg border border-stone-200 p-4 sm:grid-cols-3">
        <legend className="px-1 text-sm font-semibold">Κατασκευή</legend>
        <Field label="Ύψος (cm)" name="heightCm" inputMode="decimal" defaultValue={num(product?.heightCm)} />
        <Field label="Μήκος (cm)" name="widthCm" inputMode="decimal" defaultValue={num(product?.widthCm)} />
        <Field label="Πλάτος (cm)" name="depthCm" inputMode="decimal" defaultValue={num(product?.depthCm)} />
        <Field label="Βάρος (γρ.)" name="weightGrams" inputMode="numeric" defaultValue={num(product?.weightGrams)} />
        <Field label="Γυάλωση" name="finish" defaultValue={product?.finish ?? ""} />
        <Field label="Χρώμα" name="color" defaultValue={product?.color ?? ""} />
        <Field label="Τεχνική" name="technique" defaultValue={product?.technique ?? ""} />
        <Field label="Πηλός" name="clay" defaultValue={product?.clay ?? ""} />
        <Field label="Ψήσιμο (°C)" name="firingTemp" inputMode="numeric" defaultValue={num(product?.firingTemp)} />
        <Field label="Συσκευασία" name="packaging" defaultValue={product?.packaging ?? ""} className="sm:col-span-3" />
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <Field label="Σύνδεσμος εικόνας" name="imageUrl" type="url" defaultValue={product?.imageUrl ?? ""} />
        <Field label="Σελίδα στο site" name="websiteUrl" type="url" defaultValue={product?.websiteUrl ?? ""} />
        <TextArea label="Storytelling" name="story" defaultValue={product?.story ?? ""} className="sm:col-span-2" />
      </fieldset>
      <Checkbox label="Ενεργό (στον τρέχοντα κατάλογο)" name="active" defaultChecked={product ? product.active : true} />
    </ActionForm>
  );
}
