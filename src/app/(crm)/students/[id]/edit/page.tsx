import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { fullName } from "@/lib/format";
import { updateStudent } from "../../actions";
import { StudentForm } from "../../student-form";

export default async function EditStudentPage(props: PageProps<"/students/[id]/edit">) {
  await requireUser();
  const { id } = await props.params;
  const student = await db.student.findUnique({ where: { id } });
  if (!student) notFound();

  return (
    <div>
      <PageHeader
        title={`Επεξεργασία: ${fullName(student)}`}
        back={{ href: `/students/${id}`, label: fullName(student) }}
      />
      <StudentForm action={updateStudent.bind(null, id)} student={student} submitLabel="Αποθήκευση" />
    </div>
  );
}
