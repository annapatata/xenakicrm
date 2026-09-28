import { ActionForm } from "@/components/action-form";
import { Checkbox, Field, Select, TextArea } from "@/components/ui";
import type { Student } from "@/generated/prisma/client";
import { toDateInput, todayInput } from "@/lib/format";
import type { FormState } from "@/lib/forms";
import { GOAL_LABELS, REFERRAL_LABELS, SHOW_WORK_LABELS, STUDENT_STATUS_LABELS } from "@/lib/student-rules";

function Options({ labels }: { labels: Record<string, string> }) {
  return (
    <>
      <option value="">—</option>
      {Object.entries(labels).map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </>
  );
}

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
        <Field label="Επώνυμο" name="lastName" defaultValue={student?.lastName} />
        <Field label="Email" name="email" type="email" defaultValue={student?.email ?? ""} />
        <Field label="Τηλέφωνο" name="phone" type="tel" defaultValue={student?.phone ?? ""} />
        <Field label="Τηλέφωνο 2" name="phone2" type="tel" defaultValue={student?.phone2 ?? ""} />
        <Field label="Ημερομηνία γέννησης" name="birthdate" type="date" defaultValue={toDateInput(student?.birthdate)} />
        <Field label="Διεύθυνση" name="address" defaultValue={student?.address ?? ""} />
        <Field label="Περιοχή" name="area" defaultValue={student?.area ?? ""} />
        <Field label="Τ.Κ." name="zipCode" defaultValue={student?.zipCode ?? ""} />
        <Field
          label="Ημερομηνία εγγραφής"
          name="registrationDate"
          type="date"
          required
          defaultValue={student ? toDateInput(student.registrationDate) : todayInput()}
        />
      </fieldset>

      <fieldset className="space-y-4 rounded-lg border border-stone-200 p-4">
        <legend className="px-1 text-sm font-semibold">Παιδί & έκτακτη ανάγκη</legend>
        <Checkbox label="Παιδί (παιδικό τμήμα, ετήσια εγγραφή 20€)" name="isChild" defaultChecked={student?.isChild} />
        <p className="text-xs text-stone-500">
          Για παιδιά είναι υποχρεωτικά: τηλέφωνο γονέα, διαφορετικό τηλέφωνο έκτακτης ανάγκης και αλλεργίες
          (γράψτε «Καμία» αν δεν υπάρχουν).
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Όνομα γονέα" name="parentName" defaultValue={student?.parentName ?? ""} />
          <Field label="Τηλέφωνο γονέα" name="parentPhone" type="tel" defaultValue={student?.parentPhone ?? ""} />
          <Field label="Επαφή έκτακτης ανάγκης" name="emergencyName" defaultValue={student?.emergencyName ?? ""} />
          <Field
            label="Τηλέφωνο έκτακτης ανάγκης"
            name="emergencyPhone"
            type="tel"
            defaultValue={student?.emergencyPhone ?? ""}
          />
          <Field
            label="Τηλέφωνο έκτακτης ανάγκης 2"
            name="emergencyPhone2"
            type="tel"
            defaultValue={student?.emergencyPhone2 ?? ""}
          />
          <Field label="Αλλεργίες / ιδιαιτερότητες" name="allergies" defaultValue={student?.allergies ?? ""} />
        </div>
      </fieldset>

      <fieldset className="grid gap-4 rounded-lg border border-stone-200 p-4 sm:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">Προφίλ</legend>
        <Select label="Από πού μας έμαθε" name="referralSource" defaultValue={student?.referralSource ?? ""}>
          <Options labels={REFERRAL_LABELS} />
        </Select>
        <Select label="Στόχος" name="goal" defaultValue={student?.goal ?? ""}>
          <Options labels={GOAL_LABELS} />
        </Select>
        <Select label="Προβολή έργων" name="showWork" defaultValue={student?.showWork ?? ""}>
          <Options labels={SHOW_WORK_LABELS} />
        </Select>
        <Field label="Εμπειρία" name="experience" defaultValue={student?.experience ?? ""} />
        <Field label="Ιδιότητα / επάγγελμα" name="occupation" defaultValue={student?.occupation ?? ""} />
        <Field label="Social media" name="socialHandle" defaultValue={student?.socialHandle ?? ""} />
        <Field
          label="Σεζόν που παρακολούθησε"
          name="seasons"
          defaultValue={student?.seasons.join(", ") ?? ""}
          placeholder="π.χ. 2024-25, 2025-26"
          hint="Συμπληρώνεται αυτόματα με κάθε νέα εγγραφή σε τμήμα."
          className="sm:col-span-2"
        />
      </fieldset>

      <TextArea label="Σημειώσεις" name="notes" defaultValue={student?.notes ?? ""} />
      <Select label="Κατάσταση" name="status" defaultValue={student?.status ?? "ACTIVE"} className="max-w-xs">
        {Object.entries(STUDENT_STATUS_LABELS).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </Select>
    </ActionForm>
  );
}
