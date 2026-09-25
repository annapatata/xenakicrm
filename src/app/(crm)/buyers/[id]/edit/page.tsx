import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { getBuyerSuggestions } from "@/lib/buyers";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { updateBuyer } from "../../actions";
import { BuyerForm } from "../../buyer-form";

export default async function EditBuyerPage(props: PageProps<"/buyers/[id]/edit">) {
  await requireUser();
  const { id } = await props.params;
  const [buyer, suggestions] = await Promise.all([db.buyer.findUnique({ where: { id } }), getBuyerSuggestions()]);
  if (!buyer) notFound();

  return (
    <div>
      <PageHeader title={`Επεξεργασία: ${buyer.name}`} back={{ href: `/buyers/${id}`, label: buyer.name }} />
      <BuyerForm
        action={updateBuyer.bind(null, id)}
        buyer={buyer}
        suggestions={suggestions}
        submitLabel="Αποθήκευση"
      />
    </div>
  );
}
