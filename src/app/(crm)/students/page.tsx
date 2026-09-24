import { ComingSoon } from "@/components/coming-soon";
import { requireUser } from "@/lib/dal";

export default async function StudentsPage() {
  await requireUser();
  return (
    <ComingSoon
      title="Μαθητές"
      description="Λίστα μαθητών, εγγραφές σε τμήματα, υπόλοιπο λογαριασμού, πληρωμές και αναπληρώσεις."
    />
  );
}
