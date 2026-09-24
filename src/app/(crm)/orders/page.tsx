import { ComingSoon } from "@/components/coming-soon";
import { requireUser } from "@/lib/dal";

export default async function OrdersPage() {
  await requireUser();
  return <ComingSoon title="Παραγγελίες" description="Καταχώριση και παρακολούθηση παραγγελιών." />;
}
