import Link from "next/link";
import { Badge, Card, EmptyState, LinkButton, linkClass } from "@/components/ui";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { setEmailOptOut } from "../campaigns/actions";

const LIMIT = 15;

// Emails with a student or buyer, newest first: those the studio started (single emails, drafts and
// mailing lists), incoming mail, and lists they are still waiting in
export async function EmailHistory({ kind, id, email }: { kind: "student" | "buyer"; id: string; email: string | null }) {
  const where = kind === "student" ? { studentId: id } : { buyerId: id };
  const [outgoing, incoming, queued, optOut] = await Promise.all([
    db.outgoingEmail.findMany({
      where: { ...where, status: { not: "DISCARDED" } },
      select: {
        id: true,
        subject: true,
        status: true,
        sentAt: true,
        createdAt: true,
        sentBy: true,
        campaign: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: LIMIT,
    }),
    db.message.findMany({
      where: { ...where, isStudio: true },
      select: { id: true, subject: true, status: true, receivedAt: true },
      orderBy: { receivedAt: "desc" },
      take: LIMIT,
    }),
    db.campaignRecipient.findMany({
      where: { ...where, status: "PENDING" },
      select: { id: true, createdAt: true, campaign: { select: { id: true, name: true } } },
    }),
    email ? db.emailOptOut.findUnique({ where: { email: email.trim().toLowerCase() } }) : null,
  ]);
  const rows = [
    ...queued.map((q) => ({
      key: `q:${q.id}`,
      href: `/campaigns/${q.campaign.id}`,
      date: q.createdAt,
      subject: q.campaign.name,
      badge: <Badge>Σε αναμονή λίστας</Badge>,
    })),
    ...outgoing.map((e) => ({
      key: `o:${e.id}`,
      href: `/email/${e.id}`,
      date: e.sentAt ?? e.createdAt,
      subject: e.subject,
      badge:
        e.status !== "SENT" ? (
          <Badge tone="amber">Πρόχειρο</Badge>
        ) : e.campaign ? (
          <Badge tone="green">Λίστα · {e.campaign.name}</Badge>
        ) : (
          <Badge tone="green">Στάλθηκε{e.sentBy ? ` · ${e.sentBy}` : ""}</Badge>
        ),
    })),
    ...incoming.map((m) => ({
      key: `i:${m.id}`,
      href: `/inbox/${m.id}`,
      date: m.receivedAt,
      subject: m.subject,
      badge: <Badge tone={m.status === "REPLIED" ? "blue" : "gray"}>Εισερχόμενο{m.status === "REPLIED" ? " · απαντήθηκε" : ""}</Badge>,
    })),
  ]
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, LIMIT);

  const path = `/${kind === "student" ? "students" : "buyers"}/${id}`;

  return (
    <Card title="Email" actions={email && <LinkButton href={`/email/new?${kind}=${id}`}>+ Νέο email</LinkButton>}>
      {rows.length === 0 ? (
        <EmptyState>{email ? "Δεν υπάρχουν email ακόμα." : "Δεν υπάρχει διεύθυνση email."}</EmptyState>
      ) : (
        <ul className="divide-y divide-stone-100">
          {rows.map((r) => (
            <li key={r.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
              <span className="w-32 shrink-0 text-stone-500">{formatDateTime(r.date)}</span>
              {r.badge}
              <Link href={r.href} className={`${linkClass} min-w-0 flex-1 truncate`}>
                {r.subject || "(χωρίς θέμα)"}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {email && (
        <form
          action={setEmailOptOut.bind(null, email, !optOut, path)}
          className="mt-3 flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3 text-xs text-stone-500"
        >
          {optOut ? (
            <>
              <Badge tone="blue">Δεν θέλει μαζικά email</Badge>
              <span>από {formatDateTime(optOut.createdAt)} ({optOut.createdBy})</span>
              <button className="underline hover:text-stone-900">Αναίρεση</button>
            </>
          ) : (
            <button className="underline hover:text-stone-900">Ζήτησε να μη λαμβάνει μαζικά email</button>
          )}
        </form>
      )}
    </Card>
  );
}
