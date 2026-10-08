import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { ConfirmButton } from "@/components/confirm-button";
import {
  Badge,
  Card,
  Checkbox,
  EmptyState,
  Field,
  PageHeader,
  Select,
  Stat,
  Table,
  Td,
  TextArea,
  linkClass,
  secondaryButtonClass,
} from "@/components/ui";
import type { CampaignRecipientStatus } from "@/generated/prisma/enums";
import { getBuyerValues } from "@/lib/buyers";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import {
  BUYER_KINDS,
  LEAD_SOURCES,
  LEAD_STATUSES,
  LEAD_TYPES,
  SEASON_FILTERS,
  STUDENT_GROUPS,
  campaignBlanks,
  dailyQuota,
  isStuck,
  personalise,
} from "@/lib/mail/campaigns";
import { getMailConfig } from "@/lib/mail/config";
import { previewHtml } from "@/lib/mail/reply-templates";
import { SALE_TYPE_LABELS } from "@/lib/orders";
import {
  addBuyerRecipients,
  addLeadRecipients,
  addStudentRecipients,
  deleteCampaign,
  fillCampaignBlanks,
  reloadCampaignTemplate,
  removePendingRecipients,
  removeRecipient,
  resolveStuck,
  retryFailed,
  saveCampaignContent,
} from "../actions";
import { CampaignSender } from "./campaign-sender";

const STATUS: Record<CampaignRecipientStatus, { label: string; tone: "gray" | "green" | "red" | "amber" | "blue" }> = {
  PENDING: { label: "Σε αναμονή", tone: "gray" },
  SENDING: { label: "Άγνωστο", tone: "amber" },
  SENT: { label: "Στάλθηκε", tone: "green" },
  FAILED: { label: "Απέτυχε", tone: "red" },
  SKIPPED: { label: "Δεν θέλει email", tone: "blue" },
};
const TABS = ["PENDING", "SENT", "FAILED", "SKIPPED", "SENDING"] as const;
const ROWS = 300;

export default async function CampaignPage(props: PageProps<"/campaigns/[id]">) {
  const user = await requireUser();
  const { id } = await props.params;
  const sp = await props.searchParams;
  const campaign = await db.campaign.findUnique({ where: { id } });
  if (!campaign) notFound();

  const tab = TABS.find((t) => t === sp.status) ?? null;
  const [grouped, recipients, quota, businessTypes, categories, template] = await Promise.all([
    db.campaignRecipient.groupBy({ by: ["status"], where: { campaignId: id }, _count: true }),
    db.campaignRecipient.findMany({
      where: { campaignId: id, ...(tab ? { status: tab } : {}) },
      // Waiting ones in sending order; the rest newest first
      orderBy: tab === "PENDING" ? [{ createdAt: "asc" }, { id: "asc" }] : [{ sentAt: { sort: "desc", nulls: "last" } }, { name: "asc" }],
      take: ROWS,
    }),
    dailyQuota(),
    getBuyerValues("businessType"),
    getBuyerValues("category"),
    campaign.template ? db.replyTemplate.findUnique({ where: { key: campaign.template }, omit: { html: true } }) : null,
  ]);
  const count = (s: CampaignRecipientStatus) => grouped.find((g) => g.status === s)?._count ?? 0;
  const total = grouped.reduce((sum, g) => sum + g._count, 0);
  const blanks = campaignBlanks(campaign);
  // Shown as the first recipient will get it
  const sample = personalise(campaign, recipients[0]?.greetingName ?? null);
  const preview = sample.html && campaign.template ? await previewHtml(db, campaign.template, sample.html) : null;
  const sendEnabled = getMailConfig()?.sendEnabled ?? false;
  const skipBox = campaign.template && (
    <Checkbox name="skipReceived" label="Χωρίς όσους έχουν ήδη λάβει αυτό το πρότυπο" defaultChecked />
  );
  const disabledReason = !sendEnabled
    ? "Η αποστολή είναι απενεργοποιημένη (MAIL_SEND_ENABLED=false)."
    : blanks.length
      ? "Συμπληρώστε πρώτα τα κενά του email (παρακάτω)."
      : count("PENDING") === 0
        ? "Δεν υπάρχουν παραλήπτες σε αναμονή. Προσθέστε από παρακάτω."
        : quota.remaining === 0
          ? `Έφτασε το όριο των ${quota.limit} email τις τελευταίες 24 ώρες.`
          : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={campaign.name}
        subtitle={`${template ? `Πρότυπο «${template.name}» · ` : ""}δημιουργήθηκε ${formatDateTime(campaign.createdAt)} από ${campaign.createdBy}`}
        back={{ href: "/campaigns", label: "Μαζικά email" }}
        actions={
          user.role === "ADMIN" && (
            <ConfirmButton
              action={deleteCampaign.bind(null, id)}
              confirm={`Διαγραφή της λίστας «${campaign.name}»; Τα email που στάλθηκαν μένουν στο ιστορικό κάθε επαφής.`}
              className={`${secondaryButtonClass} text-red-700 hover:bg-red-50`}
            >
              Διαγραφή
            </ConfirmButton>
          )
        }
      />

      <Card title="Αποστολή">
        <div className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-5">
          <Stat label="Παραλήπτες" value={total} />
          <Stat label="Στάλθηκαν" value={count("SENT")} tone="green" />
          <Stat label="Σε αναμονή" value={count("PENDING")} />
          <Stat label="Απέτυχαν" value={count("FAILED")} tone={count("FAILED") ? "red" : undefined} />
          <Stat label="Δεν θέλουν email" value={count("SKIPPED")} />
        </div>
        <p className="mb-3 text-sm text-stone-600">
          Τελευταίες 24 ώρες: {quota.used} από {quota.limit} email (μαζί με τις απαντήσεις). Μένουν {quota.remaining}.
        </p>
        <CampaignSender
          campaignId={id}
          pending={count("PENDING")}
          remaining={quota.remaining}
          disabledReason={disabledReason}
        />
        {count("FAILED") > 0 && (
          <form action={retryFailed.bind(null, id)} className="mt-3">
            <button className={secondaryButtonClass}>Ξανά σε αναμονή όσα απέτυχαν ({count("FAILED")})</button>
          </form>
        )}
      </Card>

      <Card
        title="Email"
        actions={
          template && (
            <ConfirmButton
              action={reloadCampaignTemplate.bind(null, id)}
              confirm={`Να ξαναφορτωθεί το email από το πρότυπο «${template.name}»; Οι αλλαγές θέματος και τα κενά που συμπληρώσατε εδώ θα χαθούν. Όσα έχουν ήδη σταλεί δεν αλλάζουν.`}
              className={secondaryButtonClass}
            >
              Ξαναφόρτωση από το πρότυπο
            </ConfirmButton>
          )
        }
      >
        <div className="space-y-4">
          {blanks.length > 0 && (
            <ActionForm
              action={fillCampaignBlanks.bind(null, id)}
              submitLabel="Συμπλήρωση"
              secondary
              className="space-y-2 rounded border border-red-200 bg-red-50 p-3"
            >
              <p className="text-sm text-red-800">Συμπληρώστε πριν την αποστολή (ίδιο για όλους):</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {blanks.map((b) => (
                  <Field key={b} label={b.replace(/_/g, " ")} name={`blank:${b}`} />
                ))}
              </div>
            </ActionForm>
          )}
          <ActionForm action={saveCampaignContent.bind(null, id)} submitLabel="Αποθήκευση" secondary className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Όνομα λίστας" name="name" defaultValue={campaign.name} required />
              <Field label="Θέμα email" name="subject" defaultValue={campaign.subject} required />
            </div>
            {!campaign.html && (
              <TextArea
                label="Κείμενο"
                name="body"
                defaultValue={campaign.body}
                rows={16}
                className="[&_textarea]:font-mono [&_textarea]:text-[13px]"
              />
            )}
            <p className="text-xs text-stone-500">
              Το {"{{χαιρετισμός}}"} γίνεται «Καλησπέρα σας Μαρία,» για κάθε παραλήπτη (ή «Καλησπέρα σας,» αν δεν ξέρουμε όνομα). Στο
              τέλος μπαίνει μια γραμμή για όσους δεν θέλουν να λαμβάνουν email.
            </p>
          </ActionForm>
          {preview ? (
            <iframe
              title="Προεπισκόπηση email"
              srcDoc={preview}
              sandbox="allow-same-origin allow-popups"
              className="h-[60vh] w-full rounded border border-stone-200 bg-white"
            />
          ) : (
            <details className="text-sm">
              <summary className="cursor-pointer text-stone-600">
                Προεπισκόπηση{recipients[0] ? ` (για ${recipients[0].name})` : ""}
              </summary>
              <pre className="mt-2 whitespace-pre-wrap rounded bg-stone-50 p-3 font-sans text-sm">{sample.text}</pre>
            </details>
          )}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Προσθήκη μαθητών">
          <ActionForm action={addStudentRecipients.bind(null, id)} submitLabel="Προσθήκη" secondary className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Select label="Ομάδα" name="group" defaultValue="all">
                {Object.entries(STUDENT_GROUPS).map(([k, g]) => (
                  <option key={k} value={k}>
                    {g.label}
                  </option>
                ))}
              </Select>
              <Select label="Χρονιά" name="season" defaultValue="any">
                {Object.entries(SEASON_FILTERS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            {skipBox}
          </ActionForm>
        </Card>
        <Card title="Προσθήκη αγοραστών">
          <ActionForm action={addBuyerRecipients.bind(null, id)} submitLabel="Προσθήκη" secondary className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Select label="Παραγγελίες" name="kind" defaultValue="all">
                {Object.entries(BUYER_KINDS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
              <Select label="Χονδρική / λιανική" name="saleType" defaultValue="">
                <option value="">Όλοι</option>
                {Object.entries(SALE_TYPE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
              <Select label="Είδος επιχείρησης" name="businessType" defaultValue="">
                <option value="">Όλα</option>
                {businessTypes.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </Select>
              <Select label="Κατηγορία" name="category" defaultValue="">
                <option value="">Όλες</option>
                {categories.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </Select>
            </div>
            {skipBox}
          </ActionForm>
        </Card>
        <Card title="Προσθήκη από τη λίστα αλληλογραφίας">
          <ActionForm action={addLeadRecipients.bind(null, id)} submitLabel="Προσθήκη" secondary className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Select label="Πηγή" name="source" defaultValue="excel">
                {Object.entries(LEAD_SOURCES).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
              <Select label="Είδος" name="type" defaultValue="POSSIBLE_STUDENT">
                {Object.entries(LEAD_TYPES).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
              <Select label="Κατάσταση" name="status" defaultValue="NEW">
                {Object.entries(LEAD_STATUSES).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <p className="text-xs text-stone-500">
              Οι επαφές του Excel (κυρίως μόνο email) και όσοι έγραψαν στα εισερχόμενα χωρίς να γίνουν ακόμα μαθητές ή
              αγοραστές (ελέγξτε τους: εκεί υπάρχουν και άσχετοι αποστολείς).
            </p>
            {skipBox}
          </ActionForm>
        </Card>
      </div>
      <p className="-mt-3 text-xs text-stone-500">
        Κάθε διεύθυνση μπαίνει μία φορά. Όσοι έχουν ζητήσει να μη λαμβάνουν email δεν προστίθενται. Ένας-ένας παραλήπτης
        αφαιρείται από τον πίνακα.
      </p>

      <Card
        title="Παραλήπτες"
        actions={
          count("PENDING") > 0 && (
            <ConfirmButton
              action={removePendingRecipients.bind(null, id)}
              confirm={`Αφαίρεση των ${count("PENDING")} παραληπτών σε αναμονή;`}
              className={secondaryButtonClass}
            >
              Αφαίρεση όσων είναι σε αναμονή
            </ConfirmButton>
          )
        }
      >
        <div className="mb-3 flex flex-wrap gap-2 text-sm">
          <Link href={`/campaigns/${id}`} className={tab === null ? "font-semibold" : linkClass}>
            Όλοι ({total})
          </Link>
          {TABS.filter((t) => count(t) > 0).map((t) => (
            <Link key={t} href={`/campaigns/${id}?status=${t}`} className={tab === t ? "font-semibold" : linkClass}>
              {STATUS[t].label} ({count(t)})
            </Link>
          ))}
        </div>
        <Table
          head={["Όνομα", "Email", "Κατάσταση", ""]}
          empty={recipients.length === 0 && <EmptyState>Δεν υπάρχουν παραλήπτες.</EmptyState>}
        >
          {recipients.map((r) => (
            <tr key={r.id} className="hover:bg-stone-50">
              <Td>
                {r.studentId || r.buyerId ? (
                  <Link href={r.studentId ? `/students/${r.studentId}` : `/buyers/${r.buyerId}`} className={linkClass}>
                    {r.name}
                  </Link>
                ) : (
                  r.name
                )}{" "}
                <span className="text-xs text-stone-400">
                  {r.studentId ? "μαθητής" : r.buyerId ? "αγοραστής" : "λίστα αλληλογραφίας"}
                </span>
              </Td>
              <Td>{r.email}</Td>
              <Td>
                <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
                {r.sentAt && <span className="ml-2 text-xs text-stone-500">{formatDateTime(r.sentAt)}</span>}
                {r.error && <div className="mt-1 text-xs text-red-700">{r.error}</div>}
              </Td>
              <Td className="whitespace-nowrap text-right">
                {isStuck(r) ? (
                  <div className="flex justify-end gap-2" title="Η αποστολή διακόπηκε. Δείτε στα Απεσταλμένα αν έφυγε.">
                    <form action={resolveStuck.bind(null, r.id, true)}>
                      <button className="text-xs text-stone-600 underline">Στάλθηκε</button>
                    </form>
                    <form action={resolveStuck.bind(null, r.id, false)}>
                      <button className="text-xs text-stone-600 underline">Ξανά σε αναμονή</button>
                    </form>
                  </div>
                ) : (
                  r.status !== "SENT" &&
                  r.status !== "SENDING" && (
                    <form action={removeRecipient.bind(null, r.id)}>
                      <button className="text-xs text-stone-500 underline hover:text-red-700">Αφαίρεση</button>
                    </form>
                  )
                )}
              </Td>
            </tr>
          ))}
        </Table>
        {recipients.length === ROWS && <p className="mt-2 text-xs text-stone-500">Εμφανίζονται οι πρώτοι {ROWS}.</p>}
      </Card>
    </div>
  );
}
