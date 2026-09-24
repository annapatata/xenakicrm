import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { createStudent } from "../actions";
import { StudentForm } from "../student-form";

export default async function NewStudentPage() {
  await requireUser();
  return (
    <div>
      <PageHeader title="Νέος μαθητής" back={{ href: "/students", label: "Μαθητές" }} />
      <StudentForm action={createStudent} submitLabel="Δημιουργία" />
    </div>
  );
}
