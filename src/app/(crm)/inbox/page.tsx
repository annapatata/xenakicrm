import { ComingSoon } from "@/components/coming-soon";
import { requireUser } from "@/lib/dal";

export default async function InboxPage() {
  await requireUser();
  return (
    <ComingSoon
      title="Εισερχόμενα"
      description="Μηνύματα από info@ceramicdesign.gr που αφορούν το εργαστήριο, με προτεινόμενες απαντήσεις προς έγκριση."
    />
  );
}
