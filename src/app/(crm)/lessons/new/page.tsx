import { ActionForm } from "@/components/action-form";
import { Field, PageHeader, TextArea } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { isDateKey } from "@/lib/dates";
import { todayInput } from "@/lib/format";
import { createEvent } from "../actions";

export default async function NewEventPage(props: PageProps<"/lessons/new">) {
  await requireUser();
  const sp = await props.searchParams;
  const date = isDateKey(sp.date) ? sp.date : todayInput();

  return (
    <div>
      <PageHeader
        title="Νέα εκδήλωση"
        subtitle="Workshop, έκτακτο μάθημα ή οτιδήποτε εκτός του σταθερού προγράμματος."
        back={{ href: `/?week=${date}`, label: "Ημερολόγιο" }}
      />
      <ActionForm action={createEvent} submitLabel="Δημιουργία" className="max-w-2xl space-y-4">
        <Field label="Τίτλος" name="title" required placeholder="π.χ. Workshop raku" />
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Ημερομηνία" name="date" type="date" required defaultValue={date} className="sm:col-span-2" />
          <Field label="Από" name="start" type="time" required defaultValue="18:00" />
          <Field label="Έως" name="end" type="time" required defaultValue="20:00" />
        </div>
        <Field label="Χωρητικότητα" name="capacity" type="number" min={1} required defaultValue="10" className="w-40" />
        <TextArea label="Σημειώσεις" name="notes" />
      </ActionForm>
    </div>
  );
}
