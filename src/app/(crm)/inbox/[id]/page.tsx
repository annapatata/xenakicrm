import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { ConfirmButton } from "@/components/confirm-button";
import { Badge, Card, Checkbox, DetailList, Field, PageHeader, inputClass, linkClass, secondaryButtonClass } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { formatDateTime, fullName } from "@/lib/format";
import type { Category } from "@/lib/mail/classify";
import { getMailConfig } from "@/lib/mail/config";
import {
  ALL_CATEGORIES,
  ALL_SENDER_TYPES,
  CATEGORY_LABELS,
  MESSAGE_STATUS_LABELS,
  SENDER_TYPE_LABELS,
  SENDER_TYPE_TONES,
} from "@/lib/mail/labels";
import { loadTemplates, previewHtml, toScorable, unfilledPlaceholders } from "@/lib/mail/reply-templates";
import { AUTO_DRAFT_PERCENT, suggestTemplates } from "@/lib/mail/suggest";
import { OrderAttachment } from "../../email/order-attachment";
import {
  attachDraftOrder,
  createDraft,
  discardDraft,
  fillDraftBlanks,
  markAsPersonal,
  markAsStudio,
  saveDraft,
  sendDraft,
  sendPreparedDraft,
  setCategories,
  setDraftAttachment,
  setMessageStatus,
  setSenderType,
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
  // Staff see studio mail and (possible) spam; filtered personal mail is for the admin
  if (!message || (!message.isStudio && message.senderType === null && user.role !== "ADMIN")) notFound();

  const categories = message.categories as Category[];
  const openDraft = message.drafts.find((d) => d.status === "DRAFT");
  const sent = message.drafts.filter((d) => d.status === "SENT");
  const sendEnabled = getMailConfig()?.sendEnabled ?? false;

  const templates = message.isStudio ? await loadTemplates(db) : [];
  const suggestions = suggestTemplates(templates.map(toScorable), {
    subject: message.subject ?? "",
    text: message.bodyText ?? "",
    senderType: message.senderType,
  });
  const draftTemplate = openDraft?.template ? templates.find((t) => t.key === openDraft.template) : undefined;
  const draftMissing = openDraft ? unfilledPlaceholders(`${openDraft.subject}\n${openDraft.html ?? openDraft.body}`) : [];
  const draftPreview =
    openDraft?.html && openDraft.template ? await previewHtml(db, openDraft.template, openDraft.html) : null;

  const senderCard = (
    <Card title="Ταυτότητα αποστολέα">
      <ActionForm action={setSenderType.bind(null, id)} submitLabel="Αποθήκευση" secondary className="space-y-2">
        <select
          name="senderType"
          defaultValue={message.senderType ?? ""}
          className={inputClass}
          aria-label="Ταυτότητα αποστολέα"
        >
          <option value="" disabled>
            — επιλέξτε —
          </option>
          {ALL_SENDER_TYPES.map((t) => (
            <option key={t} value={t}>
              {SENDER_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
        <p className="text-xs text-stone-500">
          Ισχύει για όλα τα email από {message.fromEmail ?? "αυτόν τον αποστολέα"}, και τα επόμενα. Τα email από σπαμ δεν
          αποθηκεύονται.
        </p>
      </ActionForm>
    </Card>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={message.subject ?? "(χωρίς θέμα)"}
        subtitle={`${message.fromName ? `${message.fromName} · ` : ""}${message.fromEmail ?? ""} · ${formatDateTime(message.receivedAt)}`}
        back={{ href: message.isStudio || message.senderType ? "/inbox" : "/inbox?view=filtered", label: "Εισερχόμενα" }}
        actions={
          <div className="flex items-center gap-2">
            {message.senderType && (
              <Badge tone={SENDER_TYPE_TONES[message.senderType]}>{SENDER_TYPE_LABELS[message.senderType]}</Badge>
            )}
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

      {!message.isStudio && message.senderType ? (
        <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
          <Card title={message.senderType === "SPAM" ? "Σπαμ" : "Πιθανό σπαμ"}>
            <p className="text-sm text-stone-600">
              Το κείμενο δεν αποθηκεύτηκε. Αιτία: {message.reasons.join("; ") || "—"}. Αν ο αποστολέας δεν είναι σπαμ, επιλέξτε
              ταυτότητα δίπλα: το email θα ανακτηθεί από το γραμματοκιβώτιο.
            </p>
          </Card>
          {senderCard}
        </div>
      ) : !message.isStudio ? (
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
            {senderCard}

            <Card title="Επαφή">
              <DetailList
                items={[
                  [
                    "Στο CRM",
                    message.student ? (
                      <Link key="s" href={`/students/${message.student.id}`} className={linkClass}>
                        {message.student.status === "INTERESTED" ? "Ενδιαφερόμενος" : "Μαθητής"}: {fullName(message.student)}
                      </Link>
                    ) : message.buyer ? (
                      <Link key="b" href={`/buyers/${message.buyer.id}`} className={linkClass}>
                        Αγοραστής: {message.buyer.name}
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
        <section id="reply" className="space-y-6">
        {message.fromEmail && message.status !== "REPLIED" && (
          <Card title="Προτεινόμενες απαντήσεις">
            {suggestions.length === 0 ? (
              <p className="text-sm text-stone-500">Κανένα πρότυπο δεν ταιριάζει αρκετά. Επιλέξτε ένα από τη λίστα ή γράψτε νέα απάντηση.</p>
            ) : (
              <ol className="space-y-3">
                {suggestions.map((s, i) => (
                  <li key={s.key} className="flex flex-wrap items-center gap-3">
                    <span className="w-5 text-sm font-semibold text-stone-400">{i + 1}.</span>
                    <div className="min-w-48 flex-1">
                      <div className="flex items-center gap-2 text-sm font-medium">
                        {s.name}
                        {openDraft?.template === s.key && <Badge tone="blue">σε χρήση</Badge>}
                      </div>
                      <div className="mt-1 h-1.5 w-full max-w-64 rounded bg-stone-100">
                        <div
                          className={`h-1.5 rounded ${s.percent >= AUTO_DRAFT_PERCENT ? "bg-emerald-500" : "bg-amber-400"}`}
                          style={{ width: `${s.percent}%` }}
                        />
                      </div>
                      <div className="mt-0.5 text-xs text-stone-500">
                        {s.percent}% · λέξεις: {s.matched.join(", ")}
                      </div>
                    </div>
                    {openDraft?.template !== s.key && (
                      <form action={createDraft.bind(null, id, s.key)}>
                        <button className={secondaryButtonClass}>{openDraft ? "Αντικατάσταση" : "Χρήση"}</button>
                      </form>
                    )}
                  </li>
                ))}
              </ol>
            )}
            <form action={createDraft.bind(null, id, null)} className="mt-4 flex flex-wrap items-center gap-2 border-t border-stone-100 pt-4">
              <select name="template" defaultValue="" className={`${inputClass} w-auto`} aria-label="Άλλο πρότυπο">
                <option value="">Κενή απάντηση</option>
                {templates.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.name}
                  </option>
                ))}
              </select>
              <button className={secondaryButtonClass}>{openDraft ? "Αντικατάσταση απάντησης" : "Νέα απάντηση"}</button>
            </form>
          </Card>
        )}

        <Card title="Απάντηση">
          {openDraft ? (
            <div className="space-y-3">
              {draftTemplate && (
                <p className="text-xs text-stone-500">
                  Από το πρότυπο «{draftTemplate.name}». Ελέγξτε το κείμενο και πατήστε αποστολή.
                </p>
              )}
              <OrderAttachment
                attachOrderId={openDraft.attachOrderId}
                sentName={null}
                buyerId={message.buyerId}
                editable
                remove={setDraftAttachment.bind(null, openDraft.id, null)}
                attach={attachDraftOrder.bind(null, openDraft.id)}
              />
              {draftTemplate?.needsAttachment && !openDraft.attachOrderId && (
                <p className="rounded border border-amber-200 bg-amber-50 p-2 text-sm text-amber-900">
                  Το κείμενο αναφέρει συνημμένο. Επισυνάψτε το PDF της προσφοράς/παραγγελίας παραπάνω· ένα τιμολόγιο δεν
                  επισυνάπτεται από το CRM: στείλτε το από το email σας ή αλλάξτε τη φράση.
                </p>
              )}
              {draftMissing.length > 0 &&
                (openDraft.html ? (
                  <ActionForm
                    action={fillDraftBlanks.bind(null, openDraft.id)}
                    submitLabel="Συμπλήρωση"
                    secondary
                    className="space-y-2 rounded border border-red-200 bg-red-50 p-3"
                  >
                    <p className="text-sm text-red-800">
                      Συμπληρώστε πριν την αποστολή
                      {draftTemplate?.group === "ORDERS" && " (δεν βρέθηκε παραγγελία του αποστολέα ή λείπουν στοιχεία της)"}:
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {draftMissing.map((m) => (
                        <Field key={m} label={m.replace(/_/g, " ")} name={`blank:${m}`} />
                      ))}
                    </div>
                  </ActionForm>
                ) : (
                  <p className="rounded border border-red-200 bg-red-50 p-2 text-sm text-red-800">
                    Συμπληρώστε στο κείμενο: {draftMissing.map((m) => `{{${m}}}`).join(", ")}
                    {draftTemplate?.group === "ORDERS" && " (δεν βρέθηκε παραγγελία του αποστολέα ή λείπουν στοιχεία της)"}.
                  </p>
                ))}
              {openDraft.error && <p className="text-sm text-red-700">Τελευταία αποτυχία: {openDraft.error}</p>}
              {openDraft.html ? (
                <div className="space-y-3">
                  <div className="text-sm">
                    <div>
                      <span className="text-stone-500">Προς:</span> {openDraft.toEmail}
                    </div>
                    <div>
                      <span className="text-stone-500">Θέμα:</span> {openDraft.subject}
                    </div>
                  </div>
                  <iframe
                    title="Προεπισκόπηση email"
                    srcDoc={draftPreview ?? ""}
                    sandbox="allow-same-origin allow-popups"
                    className="h-[70vh] w-full rounded border border-stone-200 bg-white"
                  />
                  <div className="flex flex-wrap items-start gap-3">
                    {sendEnabled ? (
                      <ActionForm
                        action={sendPreparedDraft.bind(null, openDraft.id)}
                        submitLabel="Αποστολή"
                        pendingLabel="Αποστολή..."
                        confirm={`Να σταλεί το email «${draftTemplate?.name ?? openDraft.subject}» στο ${openDraft.toEmail};`}
                      />
                    ) : (
                      <p className="text-sm text-amber-800">Η αποστολή είναι απενεργοποιημένη (MAIL_SEND_ENABLED).</p>
                    )}
                    <form action={createDraft.bind(null, id, null)}>
                      <button className={secondaryButtonClass}>Γράψτε δική σας απάντηση</button>
                    </form>
                    <ConfirmButton action={discardDraft.bind(null, openDraft.id)} confirm="Απόρριψη της απάντησης;">
                      Απόρριψη
                    </ConfirmButton>
                  </div>
                </div>
              ) : (
                <>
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
                </>
              )}
            </div>
          ) : message.fromEmail ? (
            <p className="text-sm text-stone-500">
              {message.status === "REPLIED" ? "Έχει απαντηθεί." : "Επιλέξτε μια προτεινόμενη απάντηση παραπάνω."}
            </p>
          ) : (
            <p className="text-sm text-stone-500">Δεν υπάρχει διεύθυνση αποστολέα.</p>
          )}

          {sent.length > 0 && (
            <div className="mt-6 space-y-3 border-t border-stone-100 pt-4">
              {sent.map((d) => (
                <details key={d.id} className="text-sm">
                  <summary className="cursor-pointer">
                    <Badge tone="green">Στάλθηκε</Badge> {formatDateTime(d.sentAt)} από {d.sentBy} · {d.subject}
                    {d.attachmentName && <span className="text-stone-500"> · 📎 {d.attachmentName}</span>}
                  </summary>
                  <pre className="mt-2 whitespace-pre-wrap rounded bg-stone-50 p-3 font-sans text-sm">{d.body}</pre>
                </details>
              ))}
            </div>
          )}
        </Card>
        </section>
      )}
    </div>
  );
}
