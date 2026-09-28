import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Checkbox, Field, PageHeader, TextArea } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import type { Keyword } from "@/lib/mail/default-templates";
import { ALL_SENDER_TYPES, SENDER_TYPE_LABELS, TEMPLATE_GROUP_LABELS } from "@/lib/mail/labels";
import { loadTemplates, previewHtml } from "@/lib/mail/reply-templates";
import { updateTemplate } from "../actions";

const PLACEHOLDERS: [string, string][] = [
  ["{{χαιρετισμός}}", "«Καλησπέρα σας Μαρία,» (με το μικρό όνομα του αποστολέα, αν υπάρχει)"],
  ["{{υπογραφή}}", "η υπογραφή του studio"],
  ["{{αριθμός_παραγγελίας}}", "από την παραγγελία του αγοραστή (ο αριθμός στο email ή η τελευταία του)"],
  ["{{σύνολο}} {{προκαταβολή}} {{υπόλοιπο}}", "ποσά της παραγγελίας"],
  ["{{τεμάχια}} {{παράδοση}}", "τεμάχια και ημερομηνία ή όροι παράδοσης"],
  ["{{αριθμός_τιμολογίου}} {{μαρκ}}", "στοιχεία τιμολογίου της παραγγελίας"],
];

export default async function TemplatePage(props: PageProps<"/templates/[key]">) {
  await requireUser();
  const { key } = await props.params;
  const template = (await loadTemplates(db, { activeOnly: false })).find((t) => t.key === decodeURIComponent(key));
  if (!template) notFound();
  const keywords = (template.keywords as Keyword[]).map((k) => `${k.term} = ${k.weight}`).join("\n");
  const html = template.hasHtml
    ? (await db.replyTemplate.findUnique({ where: { key: template.key }, select: { html: true } }))?.html
    : null;
  const preview = html ? await previewHtml(db, template.key, html) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={template.name}
        subtitle={TEMPLATE_GROUP_LABELS[template.group]}
        back={{ href: "/templates", label: "Πρότυπα email" }}
      />
      <ActionForm action={updateTemplate.bind(null, template.key)} submitLabel="Αποθήκευση" className="max-w-4xl space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Όνομα" name="name" required defaultValue={template.name} />
          <Field
            label="Θέμα"
            name="subject"
            required
            defaultValue={template.subject}
            hint="Όταν απαντάμε σε email, κρατιέται το θέμα του αποστολέα (Re: ...) για να μείνει στην ίδια συζήτηση."
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
          {preview ? (
            <div className="space-y-1">
              <span className="block text-sm font-medium">Email (όπως θα σταλεί)</span>
              <iframe
                title="Προεπισκόπηση"
                srcDoc={preview}
                sandbox="allow-same-origin allow-popups"
                className="h-[70vh] w-full rounded border border-stone-200 bg-white"
              />
              <p className="text-xs text-stone-500">
                Το σχέδιο έρχεται από το email του Outlook στον φάκελο emails. Για αλλαγές, διορθώστε το email στο Outlook,
                αποθηκεύστε το ξανά ως .msg και τρέξτε την εισαγωγή προτύπων.
              </p>
              <input type="hidden" name="body" value={template.body} />
            </div>
          ) : (
            <TextArea label="Κείμενο" name="body" required defaultValue={template.body} rows={22} className="font-mono" />
          )}
          <div className="space-y-2 text-xs text-stone-600">
            <p className="text-sm font-medium text-stone-800">Συμπληρώνονται αυτόματα</p>
            {PLACEHOLDERS.map(([p, what]) => (
              <p key={p}>
                <code className="text-stone-900">{p}</code>: {what}
              </p>
            ))}
            <p>Ό,τι δεν συμπληρωθεί μένει με {"{{ }}"} και η αποστολή μπλοκάρεται μέχρι να το γράψετε.</p>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
          <TextArea
            label="Λέξεις-κλειδιά (μία ανά γραμμή: λέξη = βάρος 1-10)"
            name="keywords"
            defaultValue={keywords}
            rows={12}
            className="font-mono"
          />
          <div className="space-y-2 text-xs text-stone-600">
            <p className="text-sm font-medium text-stone-800">Πώς βαθμολογούνται</p>
            <p>
              Γράψτε την αρχή της λέξης, χωρίς τόνους: «καλουπ» πιάνει καλούπι, καλούπια, καλουπιών. Μπορείτε να γράψετε και
              φράσεις («χρηση χωρου»).
            </p>
            <p>Λέξη στο θέμα μετράει διπλά. Βάρος 1 = αδύναμη ένδειξη, 5 = σχεδόν σίγουρα γι αυτό το θέμα.</p>
            <p>Δοκιμάστε τις αλλαγές στη σελίδα «Πρότυπα email» με ένα πραγματικό email.</p>
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Ταιριάζει κυρίως σε (κανένα = σε όλους)</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-1.5">
            {ALL_SENDER_TYPES.filter((t) => t !== "SPAM" && t !== "POSSIBLE_SPAM").map((t) => (
              <Checkbox key={t} label={SENDER_TYPE_LABELS[t]} name="audience" value={t} defaultChecked={template.audience.includes(t)} />
            ))}
          </div>
        </fieldset>

        <div className="space-y-1.5">
          <Checkbox
            label="Αυτόματη απάντηση: ετοιμάζεται μόνη της όταν είναι η καλύτερη πρόταση (μένει για έλεγχο και αποστολή)"
            name="autoDraft"
            defaultChecked={template.autoDraft}
          />
          <Checkbox label="Αναφέρει συνημμένο (προσφορά, τιμολόγιο)" name="needsAttachment" defaultChecked={template.needsAttachment} />
          <Checkbox label="Ενεργό" name="active" defaultChecked={template.active} />
        </div>
      </ActionForm>
    </div>
  );
}
