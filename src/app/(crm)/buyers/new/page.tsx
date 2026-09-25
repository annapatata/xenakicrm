import { PageHeader } from "@/components/ui";
import { getBuyerSuggestions } from "@/lib/buyers";
import { requireUser } from "@/lib/dal";
import { createBuyer } from "../actions";
import { BuyerForm } from "../buyer-form";

export default async function NewBuyerPage() {
  await requireUser();
  const suggestions = await getBuyerSuggestions();
  return (
    <div>
      <PageHeader title="Νέος αγοραστής" back={{ href: "/buyers", label: "Αγοραστές" }} />
      <BuyerForm action={createBuyer} suggestions={suggestions} submitLabel="Δημιουργία" />
    </div>
  );
}
