import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { ConfirmButton } from "@/components/confirm-button";
import { Badge, Card, Checkbox, DetailList, PageHeader, linkClass, secondaryButtonClass } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { formatDateTime, fullName } from "@/lib/format";
import type { Category } from "@/lib/mail/classify";
import { getMailConfig } from "@/lib/mail/config";
import { ALL_CATEGORIES, CATEGORY_LABELS, MESSAGE_STATUS_LABELS } from "@/lib/mail/labels";
import { wantsInfoReply } from "@/lib/mail/templates";
import {
  createDraft,
  discardDraft,
  markAsPersonal,
  markAsStudio,
  saveDraft,
  sendDraft,
  setCategories,
  setMessageStatus,
} from "../actions";
import { DraftEditor } from "../draft-editor";

const LEAD_LABELS = {
  POSSIBLE_STUDENT: "Πιθανός μαθητής",
  POSSIBLE_BUYER: "Πιθανός αγοραστής",
  COLLABORATOR: "Συνεργάτης",
  OTHER: "Άλλο",
};

export default async function MessagePage(props: PageProps<"/inbox/[id]">) {
  const user = await requireUser();
  const { id } = await props.params;
  const message = await db.message.findUnique({
    where: { id },
    include: {
      student: true,
      buyer: true,
      lead: true,
      drafts: { orderBy: { createdAt: "desc" } },
    },
  });
  // Staff only see studio mail; filtered personal mail is for the admin
  if (!message || (!message.isStudio && user.role !== "ADMIN")) notFound();

  const categories = message.categories as Category[];
  const openDraft = message.drafts.find((d) => d.status === "DRAFT");
  const sent = message.drafts.filter((d) => d.status === "SENT");
  const sendEnabled = getMailConfig()?.sendEnabled ?? false;

  return (
    <div className="space-y-6">
      <PageHeader
        title={message.subject ?? "(χωρίς θέμα)"}
        subtitle={`${message.fromName ? `${message.fromName} · ` : ""}${message.fromEmail ?? ""} · ${formatDateTime(message.receivedAt)}`}
        back={{ href: message.isStudio ? "/inbox" : "/inbox?view=filtered", label: "Εισερχόμενα" }}
        actions={
          <div className="flex items-center gap-2">
            {message.isStudio ? (
              <Badge tone={message.status === "REPLIED" ? "green" : message.status === "IGNORED" ? "gray" : "amber"}>
                {MESSAGE_STATUS_LABELS[message.status]}
              </Badge>
            ) : (
              <Badge>Φιλτραρισμένο</Badge>
            )}
          </div>
        }
      />

      {!message.isStudio ? (
        <Card title="Φιλτραρισμένο ως προσωπικό">
          <p className="mb-3 text-sm text-stone-600">
            Το κείμενο δεν αποθηκεύτηκε. Αιτία: {message.reasons.join("; ") || "δεν βρέθηκαν λέξεις που αφορούν το εργαστήριο"}.
          </p>
          <ActionForm
            action={markAsStudio.bind(null, id)}
            submitLabel="Είναι του εργαστηρίου"
            pendingLabel="Ανάκτηση από το email..."
            className="flex items-center gap-3"
          />
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
          <Card title="Μήνυμα">
            <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed">{message.bodyText || "(κενό)"}</pre>
          </Card>

          <div className="space-y-6">
            <Card title="Επαφή">
              <DetailList
                items={[
                  [
                    "Στο CRM",
                    message.student ? (
                      <Link key="s" href={`/students/${message.student.id}`} className={linkClass}>
                        Μαθητής: {fullName(message.student)}
                      </Link>
                    ) : message.buyer ? (
                      <Link key="b" href={`/buyers/${message.buyer.id}`} className={linkClass}>
                        Αγοραστής: {fullName(message.buyer)}
                      </Link>
                    ) : message.lead ? (
                      `Lead: ${LEAD_LABELS[message.lead.type]}`
                    ) : (
                      "Άγνωστος"
                    ),
                  ],
                ]}
              />
            </Card>

            <Card title="Θέματα">
              <ActionForm action={setCategories.bind(null, id)} submitLabel="Αποθήκευση" secondary className="space-y-3">
                <div className="space-y-1.5">
                  {ALL_CATEGORIES.map((c) => (
                    <Checkbox
                      key={c}
                      label={CATEGORY_LABELS[c]}
                      name="categories"
                      value={c}
                      defaultChecked={categories.includes(c)}
                    />
                  ))}
                </div>
              </ActionForm>
              <details className="mt-3 text-xs text-stone-500">
                <summary className="cursor-pointer">Γιατί;</summary>
                <ul className="mt-1 list-disc pl-4">
                  {message.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                  {message.manuallyClassified && <li>διορθώθηκε χειροκίνητα</li>}
                </ul>
              </details>
            </Card>

            <Card title="Ενέργειες">
              <div className="flex flex-col items-start gap-2">
                {message.status === "IGNORED" ? (
                  <form action={setMessageStatus.bind(null, id, "NEW")}>
                    <button className={secondaryButtonClass}>Επαναφορά</button>
                  </form>
                ) : (
                  message.status !== "REPLIED" && (
                    <form action={setMessageStatus.bind(null, id, "IGNORED")}>
                      <button className={secondaryButtonClass}>Δεν χρειάζεται απάντηση</button>
                    </form>
                  )
                )}
                <ConfirmButton
                  action={markAsPersonal.bind(null, id)}
                  confirm="Να χαρακτηριστεί προσωπικό; Το κείμενο θα διαγραφεί από το CRM."
                >
                  Δεν αφορά το εργαστήριο
                </ConfirmButton>
              </div>
            </Card>
          </div>
        </div>
      )}

      {message.isStudio && (
        <Card title="Απάντηση">
          {openDraft ? (
            <div className="space-y-3">
              {openDraft.template === "info" && (
                <p className="text-xs text-stone-500">
                  Προτεινόμενη απάντηση από το πρότυπο πληροφοριών (τιμές και πρόγραμμα από το CRM). Ελέγξτε και στείλτε.
                </p>
              )}
              {openDraft.error && <p className="text-sm text-red-700">Τελευταία αποτυχία: {openDraft.error}</p>}
              <DraftEditor
                key={openDraft.id}
                to={openDraft.toEmail}
                subject={openDraft.subject}
                body={openDraft.body}
                saveAction={saveDraft.bind(null, openDraft.id)}
                sendAction={sendDraft.bind(null, openDraft.id)}
                sendEnabled={sendEnabled}
              />
              <ConfirmButton action={discardDraft.bind(null, openDraft.id)} confirm="Απόρριψη της απάντησης;">
                Απόρριψη
              </ConfirmButton>
            </div>
          ) : message.fromEmail ? (
            <div className="flex flex-wrap gap-2">
              {wantsInfoReply(categories) && (
                <form action={createDraft.bind(null, id, "info")}>
                  <button className={secondaryButtonClass}>Απάντηση με πρότυπο πληροφοριών</button>
                </form>
              )}
              <form action={createDraft.bind(null, id, "blank")}>
                <button className={secondaryButtonClass}>Νέα απάντηση</button>
              </form>
            </div>
          ) : (
            <p className="text-sm text-stone-500">Δεν υπάρχει διεύθυνση αποστολέα.</p>
          )}

          {sent.length > 0 && (
            <div className="mt-6 space-y-3 border-t border-stone-100 pt-4">
              {sent.map((d) => (
                <details key={d.id} className="text-sm">
                  <summary className="cursor-pointer">
                    <Badge tone="green">Στάλθηκε</Badge> {formatDateTime(d.sentAt)} από {d.sentBy} · {d.subject}
                  </summary>
                  <pre className="mt-2 whitespace-pre-wrap rounded bg-stone-50 p-3 font-sans text-sm">{d.body}</pre>
                </details>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
