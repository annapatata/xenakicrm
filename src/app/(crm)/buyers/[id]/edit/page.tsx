import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { fullName } from "@/lib/format";
import { updateBuyer } from "../../actions";
import { BuyerForm } from "../../buyer-form";

export default async function EditBuyerPage(props: PageProps<"/buyers/[id]/edit">) {
  await requireUser();
  const { id } = await props.params;
  const buyer = await db.buyer.findUnique({ where: { id } });
  if (!buyer) notFound();

  return (
    <div>
      <PageHeader title={`Επεξεργασία: ${fullName(buyer)}`} back={{ href: `/buyers/${id}`, label: fullName(buyer) }} />
      <BuyerForm action={updateBuyer.bind(null, id)} buyer={buyer} submitLabel="Αποθήκευση" />
    </div>
  );
}
