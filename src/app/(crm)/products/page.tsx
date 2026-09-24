import { ComingSoon } from "@/components/coming-soon";
import { requireUser } from "@/lib/dal";

export default async function ProductsPage() {
  await requireUser();
  return (
    <ComingSoon
      title="Προϊόντα"
      description="Κατάλογος προϊόντων. Θα εισαχθεί από την ιστοσελίδα του εργαστηρίου."
    />
  );
}
