import { ActionForm } from "@/components/action-form";
import { Field, Select, TextArea } from "@/components/ui";
import type { Buyer } from "@/generated/prisma/client";
import type { FormState } from "@/lib/forms";
import { SALE_TYPE_LABELS } from "@/lib/orders";

export type BuyerSuggestions = { businessType: string[]; category: string[]; purpose: string[]; source: string[] };

function Suggestions({ id, values }: { id: string; values: string[] }) {
  return (
    <datalist id={id}>
      {values.map((v) => (
        <option key={v} value={v} />
      ))}
    </datalist>
  );
}

export function BuyerForm({
  action,
  buyer,
  suggestions,
  submitLabel,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  buyer?: Buyer;
  suggestions: BuyerSuggestions;
  submitLabel: string;
}) {
  return (
    <ActionForm action={action} submitLabel={submitLabel} className="max-w-3xl space-y-6">
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <Field label="Όνομα / brand" name="name" required defaultValue={buyer?.name} />
        <Field label="Υπεύθυνος επικοινωνίας" name="contactPerson" defaultValue={buyer?.contactPerson ?? ""} />
        <Field label="Email" name="email" type="email" defaultValue={buyer?.email ?? ""} />
        <Field label="Email 2" name="email2" type="email" defaultValue={buyer?.email2 ?? ""} />
        <Field label="Τηλέφωνο" name="phone" type="tel" defaultValue={buyer?.phone ?? ""} />
        <Field label="Τηλέφωνο 2" name="phone2" type="tel" defaultValue={buyer?.phone2 ?? ""} />
      </fieldset>

      <fieldset className="grid gap-4 rounded-lg border border-stone-200 p-4 sm:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">Πελάτης</legend>
        <Select label="Είδος πώλησης" name="saleType" defaultValue={buyer?.saleType ?? ""}>
          <option value="">—</option>
          {Object.entries(SALE_TYPE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <Field label="Είδος πελάτη" name="businessType" list="buyer-business-types" defaultValue={buyer?.businessType ?? ""} placeholder="π.χ. ΚΑΤΑΣΤΗΜΑ GALLERY" />
        <Field label="Κατηγορία" name="category" list="buyer-categories" defaultValue={buyer?.category ?? ""} />
        <Field label="Σκοπός διακίνησης" name="purpose" list="buyer-purposes" defaultValue={buyer?.purpose ?? ""} />
        <Field label="Ιδιότητα / δραστηριότητα" name="occupation" defaultValue={buyer?.occupation ?? ""} />
        <Field label="Πηγή γνωριμίας" name="source" list="buyer-sources" defaultValue={buyer?.source ?? ""} />
        <Suggestions id="buyer-business-types" values={suggestions.businessType} />
        <Suggestions id="buyer-categories" values={suggestions.category} />
        <Suggestions id="buyer-purposes" values={suggestions.purpose} />
        <Suggestions id="buyer-sources" values={suggestions.source} />
      </fieldset>

      <fieldset className="grid gap-4 rounded-lg border border-stone-200 p-4 sm:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">Τιμολόγηση & αποστολή</legend>
        <Field label="Επωνυμία επιχείρησης" name="companyName" defaultValue={buyer?.companyName ?? ""} className="sm:col-span-2" />
        <Field label="ΑΦΜ" name="vatNumber" defaultValue={buyer?.vatNumber ?? ""} />
        <Field label="Δ.Ο.Υ." name="taxOffice" defaultValue={buyer?.taxOffice ?? ""} />
        <Select label="ΦΠΑ" name="vatRate" defaultValue={buyer ? String(Number(buyer.vatRate)) : "0.24"}>
          <option value="0.24">24%</option>
          <option value="0">0% (εξωτερικό / ενδοκοινοτική)</option>
        </Select>
        <Field label="Διεύθυνση" name="address" defaultValue={buyer?.address ?? ""} />
        <Field label="Πόλη" name="city" defaultValue={buyer?.city ?? ""} />
        <Field label="Τ.Κ." name="zipCode" defaultValue={buyer?.zipCode ?? ""} />
        <Field label="Χώρα" name="country" defaultValue={buyer?.country ?? ""} />
        <TextArea label="Μεταφορική" name="shippingInfo" defaultValue={buyer?.shippingInfo ?? ""} className="sm:col-span-2" />
      </fieldset>

      <TextArea label="Σημειώσεις" name="notes" defaultValue={buyer?.notes ?? ""} />
    </ActionForm>
  );
}
