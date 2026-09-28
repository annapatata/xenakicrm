import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import type { SenderType } from "@/generated/prisma/enums";
import { ActionForm } from "@/components/action-form";
import { Badge, EmptyState, PageHeader, Table, Td, inputClass, linkClass, secondaryButtonClass } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { addDays } from "@/lib/dates";
import { formatDateTime, fullName, parseDateInput, todayInput } from "@/lib/format";
import { getMailConfig } from "@/lib/mail/config";
import { AWAITING_REPLY, SENDER_TYPE_LABELS, SENDER_TYPE_TONES } from "@/lib/mail/labels";
import { syncNow } from "./actions";

// Spam and filtered bulk mail have a sender type but aren't studio mail; they show when typed
const LISTED: Prisma.MessageWhereInput = { OR: [{ isStudio: true }, { senderType: { not: null } }] };

const VIEWS = {
  open: { label: "Προς απάντηση", where: AWAITING_REPLY },
  replied: { label: "Απαντημένα", where: { isStudio: true, status: "REPLIED" } },
  all: { label: "Όλα", where: LISTED },
  filtered: { label: "Φιλτραρισμένα (προσωπικά)", where: { isStudio: false, senderType: null }, adminOnly: true },
} satisfies Record<string, { label: string; where: Prisma.MessageWhereInput; adminOnly?: boolean }>;

type View = keyof typeof VIEWS;

// "" = everything except spam; "none" = no sender type yet
const SENDER_FILTERS: Record<string, string> = {
  "": "Όλοι (χωρίς σπαμ)",
  ...SENDER_TYPE_LABELS,
  none: "Χωρίς χαρακτηρισμό",
};

const PERIODS = { week: "Τελευταίες 7 ημέρες", all: "Όλες οι ημερομηνίες" } as const;
const SORTS = { newest: "Νεότερα πρώτα", oldest: "Παλαιότερα πρώτα" } as const;

// Why an email was filtered out: prefer the negative signal (medical, bills, newsletter)
function filterReason(reasons: string[]): string {
  return (
    reasons.find((r) => r.startsWith("-") || r.startsWith("μαζική")) ??
    (reasons.length ? "λίγες λέξεις του εργαστηρίου" : "χωρίς λέξεις του εργαστηρίου")
  );
}

function pick<O extends object>(value: string | string[] | undefined, options: O, fallback: keyof O & string) {
  return typeof value === "string" && value in options ? (value as keyof O & string) : fallback;
}

export default async function InboxPage(props: PageProps<"/inbox">) {
  const user = await requireUser();
  const sp = await props.searchParams;
  const isAdmin = user.role === "ADMIN";
  const requested = pick(sp.view, VIEWS, "open");
  const view: View = requested === "filtered" && !isAdmin ? "open" : requested;
  const sender = pick(sp.sender, SENDER_FILTERS, "");
  const period = pick(sp.period, PERIODS, "week");
  const sort = pick(sp.sort, SORTS, "newest");

  const filters: Prisma.MessageWhereInput[] = [VIEWS[view].where];
  if (view !== "filtered") {
    if (sender === "none") filters.push({ senderType: null });
    else if (sender) filters.push({ senderType: sender as SenderType });
    else filters.push({ OR: [{ senderType: null }, { senderType: { notIn: ["SPAM", "POSSIBLE_SPAM"] } }] });
  }
  // Today and the 6 days before it
  if (period === "week") filters.push({ receivedAt: { gte: addDays(parseDateInput(todayInput()), -6) } });
  const where: Prisma.MessageWhereInput = { AND: filters };

  const config = getMailConfig();
  const [messages, counts, syncState, templates] = await Promise.all([
    db.message.findMany({
      where,
      include: {
        student: true,
        buyer: true,
        drafts: { where: { status: "DRAFT" }, select: { id: true, template: true }, take: 1 },
      },
      orderBy: { receivedAt: sort === "oldest" ? "asc" : "desc" },
      take: 200,
    }),
    Promise.all(
      (Object.keys(VIEWS) as View[]).map(async (v) => [v, await db.message.count({ where: VIEWS[v].where })] as const),
    ),
    config ? db.mailSyncState.findUnique({ where: { mailbox: config.folder } }) : null,
    db.replyTemplate.findMany({ select: { key: true, name: true } }),
  ]);
  const templateName = new Map(templates.map((t) => [t.key, t.name]));
  const countOf = Object.fromEntries(counts) as Record<View, number>;

  const tabHref = (v: View) => {
    const params = new URLSearchParams();
    if (v !== "open") params.set("view", v);
    for (const [key, value] of Object.entries({ sender, period, sort })) {
      if (value && value !== { sender: "", period: "week", sort: "newest" }[key]) params.set(key, value);
    }
    return params.size ? `/inbox?${params}` : "/inbox";
  };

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
              href={tabHref(v)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm ${
                v === view ? "border-stone-800 font-medium" : "border-transparent text-stone-500 hover:text-stone-800"
              }`}
            >
              {VIEWS[v].label} <span className="text-stone-400">({countOf[v]})</span>
            </Link>
          ))}
      </nav>

      <form className="flex flex-wrap items-end gap-2">
        {view !== "open" && <input type="hidden" name="view" value={view} />}
        {view !== "filtered" && (
          <select name="sender" defaultValue={sender} className={`${inputClass} w-auto`} aria-label="Ταυτότητα αποστολέα">
            {Object.entries(SENDER_FILTERS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        )}
        <select name="sort" defaultValue={sort} className={`${inputClass} w-auto`} aria-label="Ταξινόμηση">
          {Object.entries(SORTS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select name="period" defaultValue={period} className={`${inputClass} w-auto`} aria-label="Περίοδος">
          {Object.entries(PERIODS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <button type="submit" className={secondaryButtonClass}>
          Φίλτρο
        </button>
      </form>

      {view === "filtered" && (
        <p className="text-xs text-stone-500">
          Email που κρίθηκαν προσωπικά ή άσχετα. Το κείμενό τους δεν αποθηκεύεται, μόνο αποστολέας, θέμα και ημερομηνία. Αν
          κάποιο αφορά το εργαστήριο, ανοίξτε το και πατήστε «Είναι του εργαστηρίου». Ορατό μόνο στον διαχειριστή.
        </p>
      )}

      <Table
        head={
          view === "filtered"
            ? ["Αποστολέας", "Θέμα", "Αιτία"]
            : ["Ταυτότητα αποστολέα", "Αποστολέας", "Θέμα", "Έτοιμη απάντηση"]
        }
        empty={messages.length === 0 && <EmptyState>Δεν υπάρχουν μηνύματα εδώ.</EmptyState>}
      >
        {messages.map((m) => (
          <tr key={m.id} className="hover:bg-stone-50">
            {view !== "filtered" && (
              <Td>
                {m.senderType ? (
                  <Badge tone={SENDER_TYPE_TONES[m.senderType]}>{SENDER_TYPE_LABELS[m.senderType]}</Badge>
                ) : (
                  <span className="text-xs text-stone-400">—</span>
                )}
              </Td>
            )}
            <Td>
              <div>{m.fromName ?? m.fromEmail ?? "—"}</div>
              {m.fromName && <div className="text-xs text-stone-400">{m.fromEmail}</div>}
              {m.student && (
                <Link href={`/students/${m.student.id}`} className="text-xs text-stone-500 underline hover:text-stone-800">
                  {fullName(m.student)}
                </Link>
              )}
              {!m.student && m.buyer && (
                <Link href={`/buyers/${m.buyer.id}`} className="text-xs text-stone-500 underline hover:text-stone-800">
                  {m.buyer.name}
                </Link>
              )}
            </Td>
            <Td>
              <Link href={`/inbox/${m.id}`} className={linkClass}>
                {m.subject ?? "(χωρίς θέμα)"}
              </Link>
              <div className="text-xs text-stone-400">{formatDateTime(m.receivedAt)}</div>
            </Td>
            <Td>
              {view === "filtered" ? (
                <span className="text-xs text-stone-500">{filterReason(m.reasons)}</span>
              ) : m.drafts.length > 0 ? (
                <Link
                  href={`/inbox/${m.id}#reply`}
                  className="inline-block whitespace-nowrap rounded bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-800 hover:bg-sky-200"
                >
                  Ναι · έλεγχος & αποστολή
                  {m.drafts[0].template && (
                    <span className="block font-normal">{templateName.get(m.drafts[0].template) ?? m.drafts[0].template}</span>
                  )}
                </Link>
              ) : m.status === "REPLIED" ? (
                <Badge tone="green">Απαντήθηκε</Badge>
              ) : m.status === "IGNORED" ? (
                <Badge>Χωρίς απάντηση</Badge>
              ) : (
                <span className="text-xs text-stone-500">Όχι</span>
              )}
            </Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
