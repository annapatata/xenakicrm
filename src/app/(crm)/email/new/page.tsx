import { notFound } from "next/navigation";
import { Card, PageHeader, buttonClass, inputClass } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { TEMPLATE_GROUP_LABELS } from "@/lib/mail/labels";
import { loadRecipient, type Recipient } from "@/lib/mail/recipients";
import { loadTemplates } from "@/lib/mail/reply-templates";
import type { TemplateGroup } from "@/generated/prisma/enums";
import { createOutgoing } from "../actions";
import { attachableOrders } from "../order-attachment";

// Template groups in the order that suits the contact: lessons for students, sales for buyers
const GROUP_ORDER: Record<Recipient["kind"], TemplateGroup[]> = {
  student: ["STUDIO", "SALES", "ORDERS"],
  buyer: ["ORDERS", "SALES", "STUDIO"],
};

// /email/new?student=<id> or ?buyer=<id>
export default async function NewEmailPage(props: PageProps<"/email/new">) {
  await requireUser();
  const sp = await props.searchParams;
  const recipient: Recipient | null =
    typeof sp.student === "string"
      ? { kind: "student", id: sp.student }
      : typeof sp.buyer === "string"
        ? { kind: "buyer", id: sp.buyer }
        : null;
  if (!recipient) notFound();
  const contact = await loadRecipient(recipient);
  if (!contact) notFound();

  const templates = await loadTemplates(db);
  const orders = await attachableOrders(contact.buyerId);
  // From an order's page: that order goes with the email
  const order = typeof sp.order === "string" && orders.some((o) => o.id === sp.order) ? sp.order : "";
  const picked = order ? await db.order.findUnique({ where: { id: order }, select: { status: true, saleType: true } }) : null;
  // The template that usually goes with an order in that state
  const suggested =
    picked?.status === "QUOTE"
      ? picked.saleType === "RETAIL"
        ? "quote_retail"
        : "quote_wholesale"
      : picked?.status === "CONFIRMED"
        ? "order_confirmation"
        : "";

  return (
    <div className="space-y-6">
      <PageHeader title="Νέο email" subtitle={`Προς ${contact.name}`} back={{ href: contact.href, label: contact.name }} />
      <Card>
        {contact.emails.length === 0 ? (
          <p className="text-sm text-stone-500">Δεν υπάρχει email για αυτή την επαφή. Προσθέστε ένα από την επεξεργασία.</p>
        ) : (
          <form action={createOutgoing.bind(null, recipient)} className="max-w-xl space-y-4">
            <label className="block space-y-1">
              <span className="block text-sm font-medium">Προς</span>
              <select name="to" defaultValue={contact.emails[0]} className={inputClass}>
                {contact.emails.map((e) => (
                  <option key={e} value={e}>
                    {e}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="block text-sm font-medium">Πρότυπο</span>
              <select name="template" defaultValue={suggested} className={inputClass}>
                <option value="">Κενό email (γράψτε το δικό σας)</option>
                {GROUP_ORDER[recipient.kind].map((group) => {
                  const inGroup = templates.filter((t) => t.group === group);
                  return (
                    inGroup.length > 0 && (
                      <optgroup key={group} label={TEMPLATE_GROUP_LABELS[group]}>
                        {inGroup.map((t) => (
                          <option key={t.key} value={t.key}>
                            {t.name}
                          </option>
                        ))}
                      </optgroup>
                    )
                  );
                })}
              </select>
              <span className="block text-xs text-stone-500">
                Στο επόμενο βήμα βλέπετε το email πριν σταλεί.
                {recipient.kind === "buyer" &&
                  " Τα πρότυπα παραγγελιών συμπληρώνονται από την παραγγελία που επιλέγετε παρακάτω (ή την τελευταία)."}
              </span>
            </label>
            {orders.length > 0 && (
              <label className="block space-y-1">
                <span className="block text-sm font-medium">Επισύναψη PDF προσφοράς / παραγγελίας</span>
                <select name="order" defaultValue={order} className={inputClass}>
                  <option value="">Χωρίς συνημμένο</option>
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <span className="block text-xs text-stone-500">
                  Το PDF φτιάχνεται τη στιγμή της αποστολής, με την παραγγελία όπως είναι τότε.
                </span>
              </label>
            )}
            <button className={buttonClass}>Συνέχεια</button>
          </form>
        )}
      </Card>
    </div>
  );
}
