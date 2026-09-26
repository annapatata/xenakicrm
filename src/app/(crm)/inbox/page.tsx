import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { ActionForm } from "@/components/action-form";
import { ConfirmButton } from "@/components/confirm-button";
import { Badge, EmptyState, PageHeader, Table, Td, linkClass } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import type { Category } from "@/lib/mail/classify";
import { getMailConfig } from "@/lib/mail/config";
import { CATEGORY_LABELS, MESSAGE_STATUS_LABELS } from "@/lib/mail/labels";
import { markAsPersonal, syncNow } from "./actions";

const VIEWS = {
  open: { label: "Προς απάντηση", where: { isStudio: true, status: { in: ["NEW", "DRAFTED"] } } },
  replied: { label: "Απαντημένα", where: { isStudio: true, status: "REPLIED" } },
  all: { label: "Όλα του εργαστηρίου", where: { isStudio: true } },
  filtered: { label: "Φιλτραρισμένα (προσωπικά)", where: { isStudio: false }, adminOnly: true },
} satisfies Record<string, { label: string; where: Prisma.MessageWhereInput; adminOnly?: boolean }>;

type View = keyof typeof VIEWS;

const STATUS_TONES = { NEW: "amber", DRAFTED: "blue", REPLIED: "green", IGNORED: "gray" } as const;

// Why an email was filtered out: prefer the negative signal (medical, bills, newsletter)
function filterReason(reasons: string[]): string {
  return (
    reasons.find((r) => r.startsWith("-") || r.startsWith("μαζική")) ??
    (reasons.length ? "λίγες λέξεις του εργαστηρίου" : "χωρίς λέξεις του εργαστηρίου")
  );
}

export default async function InboxPage(props: PageProps<"/inbox">) {
  const user = await requireUser();
  const sp = await props.searchParams;
  const isAdmin = user.role === "ADMIN";
  const requested = typeof sp.view === "string" && sp.view in VIEWS ? (sp.view as View) : "open";
  const view: View = requested === "filtered" && !isAdmin ? "open" : requested;

  const config = getMailConfig();
  const [messages, counts, syncState] = await Promise.all([
    db.message.findMany({
      where: VIEWS[view].where,
      include: { student: true, buyer: true, lead: true },
      orderBy: { receivedAt: "desc" },
      take: 200,
    }),
    Promise.all(
      (Object.keys(VIEWS) as View[]).map(async (v) => [v, await db.message.count({ where: VIEWS[v].where })] as const),
    ),
    config ? db.mailSyncState.findUnique({ where: { mailbox: config.folder } }) : null,
  ]);
  const countOf = Object.fromEntries(counts) as Record<View, number>;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Εισερχόμενα"
        subtitle={
          config
            ? `${config.user} · φάκελος ${config.folder}${syncState ? ` · τελευταίος συγχρονισμός ${formatDateTime(syncState.lastSyncAt)}` : " · δεν έχει γίνει συγχρονισμός"}`
            : "Δεν έχει ρυθμιστεί λογαριασμός email"
        }
        actions={
          config && (
            <ActionForm
              action={syncNow}
              submitLabel="Συγχρονισμός"
              pendingLabel="Συγχρονισμός..."
              className="flex flex-col items-end gap-1"
            />
          )
        }
      />

      {!config && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Προσθέστε στο <code>.env</code> τα <code>MAIL_USER</code> και <code>MAIL_PASSWORD</code> (για Gmail: App password) και
          κάντε επανεκκίνηση της εφαρμογής. Οδηγίες στο README.
        </div>
      )}
      {syncState?.lastError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{syncState.lastError}</div>
      )}

      <nav className="flex flex-wrap gap-1 border-b border-stone-200">
        {(Object.keys(VIEWS) as View[])
          .filter((v) => isAdmin || !("adminOnly" in VIEWS[v]))
          .map((v) => (
            <Link
              key={v}
              href={v === "open" ? "/inbox" : `/inbox?view=${v}`}
              className={`-mb-px border-b-2 px-3 py-2 text-sm ${
                v === view ? "border-stone-800 font-medium" : "border-transparent text-stone-500 hover:text-stone-800"
              }`}
            >
              {VIEWS[v].label} <span className="text-stone-400">({countOf[v]})</span>
            </Link>
          ))}
      </nav>

      {view === "filtered" && (
        <p className="text-xs text-stone-500">
          Email που κρίθηκαν προσωπικά ή άσχετα. Το κείμενό τους δεν αποθηκεύεται, μόνο αποστολέας, θέμα και ημερομηνία. Αν
          κάποιο αφορά το εργαστήριο, ανοίξτε το και πατήστε «Είναι του εργαστηρίου». Ορατό μόνο στον διαχειριστή.
        </p>
      )}

      <Table
        head={["Ημερομηνία", "Από", "Θέμα", view === "filtered" ? "Αιτία" : "Θέματα", view === "filtered" ? "" : "Κατάσταση"]}
        empty={messages.length === 0 && <EmptyState>Δεν υπάρχουν μηνύματα εδώ.</EmptyState>}
      >
        {messages.map((m) => (
          <tr key={m.id} className="hover:bg-stone-50">
            <Td className="whitespace-nowrap text-stone-500">{formatDateTime(m.receivedAt)}</Td>
            <Td>
              <div>{m.fromName ?? m.fromEmail ?? "—"}</div>
              {m.fromName && <div className="text-xs text-stone-400">{m.fromEmail}</div>}
              {m.student && <Badge tone="green">Μαθητής</Badge>}
              {m.buyer && <Badge tone="blue">Αγοραστής</Badge>}
              {!m.student && !m.buyer && m.lead && <Badge tone="amber">Lead</Badge>}
            </Td>
            <Td>
              <Link href={`/inbox/${m.id}`} className={linkClass}>
                {m.subject ?? "(χωρίς θέμα)"}
              </Link>
            </Td>
            <Td>
              {view === "filtered" ? (
                <span className="text-xs text-stone-500">{filterReason(m.reasons)}</span>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {(m.categories as Category[]).map((c) => (
                    <Badge key={c}>{CATEGORY_LABELS[c]}</Badge>
                  ))}
                </div>
              )}
            </Td>
            <Td>
              {view !== "filtered" && (
                <div className="flex flex-col items-start gap-1">
                  <Badge tone={STATUS_TONES[m.status]}>{MESSAGE_STATUS_LABELS[m.status]}</Badge>
                  {m.status !== "REPLIED" && (
                    <ConfirmButton
                      action={markAsPersonal.bind(null, m.id)}
                      confirm={`Να χαρακτηριστεί προσωπικό το «${m.subject ?? "(χωρίς θέμα)"}»; Το κείμενο θα διαγραφεί από το CRM.`}
                    >
                      Προσωπικό
                    </ConfirmButton>
                  )}
                </div>
              )}
            </Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
