import Link from "next/link";
import { Badge, Card, EmptyState, PageHeader, Table, Td, inputClass, linkClass, secondaryButtonClass } from "@/components/ui";
import type { SenderType, TemplateGroup } from "@/generated/prisma/enums";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import type { Keyword } from "@/lib/mail/default-templates";
import { ALL_SENDER_TYPES, SENDER_TYPE_LABELS, TEMPLATE_GROUP_LABELS } from "@/lib/mail/labels";
import { loadTemplates, toScorable } from "@/lib/mail/reply-templates";
import { AUTO_DRAFT_PERCENT, autoDraftPick, suggestTemplates } from "@/lib/mail/suggest";

export default async function TemplatesPage(props: PageProps<"/templates">) {
  await requireUser();
  const sp = await props.searchParams;
  const testSubject = typeof sp.subject === "string" ? sp.subject : "";
  const testText = typeof sp.text === "string" ? sp.text : "";
  const testSender = typeof sp.sender === "string" && ALL_SENDER_TYPES.includes(sp.sender as SenderType) ? (sp.sender as SenderType) : null;

  const templates = await loadTemplates(db, { activeOnly: false });
  const testing = Boolean(testSubject || testText);
  const results = testing
    ? suggestTemplates(
        templates.filter((t) => t.active).map(toScorable),
        { subject: testSubject, text: testText, senderType: testSender },
      )
    : [];
  const auto = autoDraftPick(results);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Πρότυπα email"
        subtitle="Τα τυποποιημένα email του εργαστηρίου. Κάθε εισερχόμενο email βαθμολογείται με τις λέξεις-κλειδιά και προτείνονται οι 1-3 καλύτερες απαντήσεις."
      />

      <Card title="Δοκιμή">
        <form className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <input name="subject" defaultValue={testSubject} placeholder="Θέμα email" className={`${inputClass} max-w-sm`} />
            <select name="sender" defaultValue={testSender ?? ""} className={`${inputClass} w-auto`} aria-label="Ταυτότητα αποστολέα">
              <option value="">Άγνωστος αποστολέας</option>
              {ALL_SENDER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {SENDER_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          <textarea
            name="text"
            defaultValue={testText}
            rows={3}
            placeholder="Επικολλήστε το κείμενο ενός email για να δείτε ποιο πρότυπο θα προταθεί"
            className={inputClass}
          />
          <button className={secondaryButtonClass}>Δοκιμή</button>
        </form>
        {testing && (
          <div className="mt-4 border-t border-stone-100 pt-3 text-sm">
            {results.length === 0 ? (
              <p className="text-stone-500">Κανένα πρότυπο δεν ταιριάζει.</p>
            ) : (
              <ol className="space-y-1">
                {results.map((r, i) => (
                  <li key={r.key}>
                    {i + 1}. <strong>{r.name}</strong> · {r.percent}%{" "}
                    <span className="text-xs text-stone-500">(λέξεις: {r.matched.join(", ")})</span>
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-2 text-xs text-stone-500">
              {auto
                ? `Θα ετοιμαζόταν αυτόματα απάντηση με «${auto.name}».`
                : `Δεν θα ετοιμαζόταν αυτόματα απάντηση (χρειάζεται τουλάχιστον ${AUTO_DRAFT_PERCENT}% σε πρότυπο με αυτόματη απάντηση).`}
            </p>
          </div>
        )}
      </Card>

      {(Object.keys(TEMPLATE_GROUP_LABELS) as TemplateGroup[]).map((group) => {
        const rows = templates.filter((t) => t.group === group);
        return (
          <section key={group} className="space-y-2">
            <h2 className="text-sm font-semibold text-stone-600">{TEMPLATE_GROUP_LABELS[group]}</h2>
            <Table head={["Πρότυπο", "Λέξεις-κλειδιά", "Για", ""]} empty={rows.length === 0 && <EmptyState>—</EmptyState>}>
              {rows.map((t) => {
                const keywords = t.keywords as Keyword[];
                return (
                  <tr key={t.key} className={t.active ? "hover:bg-stone-50" : "text-stone-400"}>
                    <Td>
                      <Link href={`/templates/${t.key}`} className={linkClass}>
                        {t.name}
                      </Link>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {!t.active && <Badge>Ανενεργό</Badge>}
                        {t.active && t.autoDraft && <Badge tone="green">Αυτόματη απάντηση</Badge>}
                        {t.needsAttachment && <Badge tone="amber">Συνημμένο</Badge>}
                      </div>
                    </Td>
                    <Td className="max-w-md text-xs text-stone-500">
                      {[...keywords]
                        .sort((a, b) => b.weight - a.weight)
                        .map((k) => `${k.term} (${k.weight})`)
                        .join(", ")}
                    </Td>
                    <Td className="text-xs">{t.audience.map((a) => SENDER_TYPE_LABELS[a]).join(", ") || "Όλους"}</Td>
                    <Td>
                      <Link href={`/templates/${t.key}`} className="text-sm text-stone-500 underline hover:text-stone-800">
                        Επεξεργασία
                      </Link>
                    </Td>
                  </tr>
                );
              })}
            </Table>
          </section>
        );
      })}
    </div>
  );
}
