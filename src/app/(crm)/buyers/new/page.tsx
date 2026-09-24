import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { createBuyer } from "../actions";
import { BuyerForm } from "../buyer-form";

export default async function NewBuyerPage() {
  await requireUser();
  return (
    <div>
      <PageHeader title="Νέος αγοραστής" back={{ href: "/buyers", label: "Αγοραστές" }} />
      <BuyerForm action={createBuyer} submitLabel="Δημιουργία" />
    </div>
  );
}
