import { ActionForm } from "@/components/action-form";
import { Checkbox, Field, TextArea } from "@/components/ui";
import type { Student } from "@/generated/prisma/client";
import { toDateInput, todayInput } from "@/lib/format";
import type { FormState } from "@/lib/forms";

export function StudentForm({
  action,
  student,
  submitLabel,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  student?: Student;
  submitLabel: string;
}) {
  return (
    <ActionForm action={action} submitLabel={submitLabel} className="max-w-3xl space-y-6">
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <Field label="Όνομα" name="firstName" required defaultValue={student?.firstName} />
        <Field label="Επώνυμο" name="lastName" required defaultValue={student?.lastName} />
        <Field label="Email" name="email" type="email" defaultValue={student?.email ?? ""} />
        <Field label="Τηλέφωνο" name="phone" type="tel" defaultValue={student?.phone ?? ""} />
        <Field label="Ημερομηνία γέννησης" name="birthdate" type="date" defaultValue={toDateInput(student?.birthdate)} />
        <Field
          label="Ημερομηνία εγγραφής"
          name="registrationDate"
          type="date"
          required
          defaultValue={student ? toDateInput(student.registrationDate) : todayInput()}
        />
        <Field label="Διεύθυνση" name="address" defaultValue={student?.address ?? ""} />
        <Field label="Τ.Κ." name="zipCode" defaultValue={student?.zipCode ?? ""} />
      </fieldset>

      <fieldset className="space-y-4 rounded-lg border border-stone-200 p-4">
        <Checkbox label="Παιδί (παιδικό τμήμα, ετήσια εγγραφή 20€)" name="isChild" defaultChecked={student?.isChild} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Όνομα γονέα" name="parentName" defaultValue={student?.parentName ?? ""} />
          <Field label="Τηλέφωνο γονέα" name="parentPhone" type="tel" defaultValue={student?.parentPhone ?? ""} />
        </div>
      </fieldset>

      <TextArea label="Σημειώσεις" name="notes" defaultValue={student?.notes ?? ""} />
      <Checkbox label="Ενεργός μαθητής" name="active" defaultChecked={student ? student.active : true} />
    </ActionForm>
  );
}
