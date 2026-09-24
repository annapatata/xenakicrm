import { ComingSoon } from "@/components/coming-soon";
import { requireUser } from "@/lib/dal";

export default async function BuyersPage() {
  await requireUser();
  return (
    <ComingSoon
      title="Αγοραστές"
      description="Λίστα αγοραστών με ιστορικό παραγγελιών, πλήθος παραγγελιών και τελευταία αγορά."
    />
  );
}
