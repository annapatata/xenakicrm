import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { ConfirmButton } from "@/components/confirm-button";
import { Badge, Card, Field, PageHeader, linkClass } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { formatDateTime, fullName } from "@/lib/format";
import { getMailConfig } from "@/lib/mail/config";
import { previewHtml, unfilledPlaceholders } from "@/lib/mail/reply-templates";
import { DraftEditor } from "../../inbox/draft-editor";
import {
  attachOutgoingOrder,
  discardOutgoing,
  fillOutgoingBlanks,
  saveOutgoing,
  sendOutgoing,
  sendPreparedOutgoing,
  setOutgoingAttachment,
} from "../actions";
import { OrderAttachment } from "../order-attachment";

export default async function OutgoingEmailPage(props: PageProps<"/email/[id]">) {
  await requireUser();
  const { id } = await props.params;
  const email = await db.outgoingEmail.findUnique({
    where: { id },
    include: { student: true, buyer: true, campaign: { select: { id: true, name: true } } },
  });
  if (!email) notFound();

  const contact = email.student
    ? { name: fullName(email.student), href: `/students/${email.student.id}` }
    : email.buyer
      ? { name: email.buyer.name, href: `/buyers/${email.buyer.id}` }
      : // Mailing-list contacts have no page of their own: go back to the list it was sent with
        { name: email.toEmail, href: email.campaign ? `/campaigns/${email.campaign.id}` : "/campaigns" };
  const template = email.template
    ? await db.replyTemplate.findUnique({ where: { key: email.template }, omit: { html: true } })
    : null;
  const isDraft = email.status === "DRAFT";
  const missing = isDraft ? unfilledPlaceholders(`${email.subject}\n${email.html ?? email.body}`) : [];
  const preview = email.html && email.template ? await previewHtml(db, email.template, email.html) : null;
  const sendEnabled = getMailConfig()?.sendEnabled ?? false;

  return (
    <div className="space-y-6">
      <PageHeader
        title={email.subject || "Νέο email"}
        subtitle={
          <>
            Προς{" "}
            <Link href={contact.href} className={linkClass}>
              {contact.name}
            </Link>{" "}
            · {email.toEmail}
          </>
        }
        back={{ href: contact.href, label: contact.name }}
        actions={
          email.status === "SENT" ? (
            <Badge tone="green">Στάλθηκε</Badge>
          ) : email.status === "DISCARDED" ? (
            <Badge>Απορρίφθηκε</Badge>
          ) : (
            <Badge tone="amber">Πρόχειρο</Badge>
          )
        }
      />

      <Card>
        <div className="space-y-3">
          {email.status === "SENT" && (
            <p className="text-sm text-stone-600">
              Στάλθηκε {formatDateTime(email.sentAt)} από {email.sentBy}
              {email.campaign && (
                <>
                  {" "}με τη λίστα{" "}
                  <Link href={`/campaigns/${email.campaign.id}`} className={linkClass}>
                    {email.campaign.name}
                  </Link>{" "}
                  (εκεί φαίνεται και το σχέδιο του email)
                </>
              )}
              .
            </p>
          )}
          {(isDraft || email.attachmentName) && (
            <OrderAttachment
              attachOrderId={email.attachOrderId}
              sentName={email.attachmentName}
              buyerId={email.buyerId}
              editable={isDraft}
              remove={setOutgoingAttachment.bind(null, id, null)}
              attach={attachOutgoingOrder.bind(null, id)}
            />
          )}
          {isDraft && template && (
            <p className="text-xs text-stone-500">Από το πρότυπο «{template.name}». Ελέγξτε το email και πατήστε αποστολή.</p>
          )}
          {isDraft && template?.needsAttachment && !email.attachOrderId && (
            <p className="rounded border border-amber-200 bg-amber-50 p-2 text-sm text-amber-900">
              Το κείμενο αναφέρει συνημμένο. Επισυνάψτε το PDF της προσφοράς/παραγγελίας παραπάνω· ένα τιμολόγιο δεν
              επισυνάπτεται από το CRM: στείλτε το από το email σας ή αλλάξτε τη φράση.
            </p>
          )}
          {missing.length > 0 &&
            (email.html ? (
              <ActionForm
                action={fillOutgoingBlanks.bind(null, id)}
                submitLabel="Συμπλήρωση"
                secondary
                className="space-y-2 rounded border border-red-200 bg-red-50 p-3"
              >
                <p className="text-sm text-red-800">
                  Συμπληρώστε πριν την αποστολή
                  {template?.group === "ORDERS" && " (δεν βρέθηκε παραγγελία ή λείπουν στοιχεία της)"}:
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {missing.map((m) => (
                    <Field key={m} label={m.replace(/_/g, " ")} name={`blank:${m}`} />
                  ))}
                </div>
              </ActionForm>
            ) : (
              <p className="rounded border border-red-200 bg-red-50 p-2 text-sm text-red-800">
                Συμπληρώστε στο κείμενο: {missing.map((m) => `{{${m}}}`).join(", ")}
                {template?.group === "ORDERS" && " (δεν βρέθηκε παραγγελία ή λείπουν στοιχεία της)"}.
              </p>
            ))}
          {isDraft && email.error && <p className="text-sm text-red-700">Τελευταία αποτυχία: {email.error}</p>}

          {preview ? (
            <>
              <div className="text-sm">
                <span className="text-stone-500">Θέμα:</span> {email.subject}
              </div>
              <iframe
                title="Προεπισκόπηση email"
                srcDoc={preview}
                sandbox="allow-same-origin allow-popups"
                className="h-[70vh] w-full rounded border border-stone-200 bg-white"
              />
              {isDraft &&
                (sendEnabled ? (
                  <ActionForm
                    action={sendPreparedOutgoing.bind(null, id)}
                    submitLabel="Αποστολή"
                    pendingLabel="Αποστολή..."
                    confirm={`Να σταλεί το email «${template?.name ?? email.subject}» στο ${email.toEmail};`}
                  />
                ) : (
                  <p className="text-sm text-amber-800">Η αποστολή είναι απενεργοποιημένη (MAIL_SEND_ENABLED).</p>
                ))}
            </>
          ) : isDraft ? (
            <DraftEditor
              to={email.toEmail}
              subject={email.subject}
              body={email.body}
              saveAction={saveOutgoing.bind(null, id)}
              sendAction={sendOutgoing.bind(null, id)}
              sendEnabled={sendEnabled}
            />
          ) : (
            <pre className="whitespace-pre-wrap rounded bg-stone-50 p-3 font-sans text-sm">{email.body}</pre>
          )}

          {isDraft && (
            <ConfirmButton action={discardOutgoing.bind(null, id)} confirm="Απόρριψη του email;">
              Απόρριψη
            </ConfirmButton>
          )}
        </div>
      </Card>
    </div>
  );
}
