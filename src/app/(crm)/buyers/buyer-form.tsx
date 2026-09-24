import { ActionForm } from "@/components/action-form";
import { Field, TextArea } from "@/components/ui";
import type { Buyer } from "@/generated/prisma/client";
import type { FormState } from "@/lib/forms";

export function BuyerForm({
  action,
  buyer,
  submitLabel,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  buyer?: Buyer;
  submitLabel: string;
}) {
  return (
    <ActionForm action={action} submitLabel={submitLabel} className="max-w-3xl space-y-6">
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <Field label="Όνομα" name="firstName" required defaultValue={buyer?.firstName} />
        <Field label="Επώνυμο" name="lastName" required defaultValue={buyer?.lastName} />
        <Field label="Email" name="email" type="email" defaultValue={buyer?.email ?? ""} />
        <Field label="Τηλέφωνο" name="phone" type="tel" defaultValue={buyer?.phone ?? ""} />
        <Field label="Διεύθυνση" name="address" defaultValue={buyer?.address ?? ""} />
        <Field label="Τ.Κ." name="zipCode" defaultValue={buyer?.zipCode ?? ""} />
      </fieldset>
      <TextArea label="Σημειώσεις" name="notes" defaultValue={buyer?.notes ?? ""} />
    </ActionForm>
  );
}
