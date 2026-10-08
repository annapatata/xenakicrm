import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { previousSeason, seasonOf } from "@/lib/dates";
import { db } from "@/lib/db";
import { parseDateInput, todayInput } from "@/lib/format";
import { getMailConfig } from "@/lib/mail/config";
import { escapeHtml } from "@/lib/mail/html";
import { basicValues, escapeValues, fillPlaceholders, unfilledPlaceholders } from "@/lib/mail/reply-templates";
import { SALE_STATUSES } from "@/lib/orders";

// Emails sent per server call while a list is being sent; the page keeps calling until done
export const BATCH_SIZE = 5;

// Filled for each recipient when the email is sent
export const PER_RECIPIENT = "χαιρετισμός";

const DAY_MS = 24 * 60 * 60 * 1000;

// Emails sent in the last 24 hours (lists, replies and single emails) against the mailbox's limit
export async function dailyQuota() {
  const since = new Date(Date.now() - DAY_MS);
  const [outgoing, replies] = await Promise.all([
    db.outgoingEmail.count({ where: { status: "SENT", sentAt: { gte: since } } }),
    db.replyDraft.count({ where: { status: "SENT", sentAt: { gte: since } } }),
  ]);
  const limit = getMailConfig()?.dailyLimit ?? 100;
  const used = outgoing + replies;
  return { limit, used, remaining: Math.max(0, limit - used) };
}

// Placeholders still to be filled once for the whole list (the greeting is filled per recipient)
export function campaignBlanks(c: { subject: string; body: string; html: string | null }): string[] {
  return unfilledPlaceholders(`${c.subject}\n${c.body}\n${c.html ?? ""}`).filter((p) => p !== PER_RECIPIENT);
}

const FOOTER_TEXT =
  "Λαμβάνετε αυτό το email ως μαθητής ή συνεργάτης του Xenaki Studio. Αν δεν θέλετε να λαμβάνετε ενημερώσεις, απαντήστε με τη λέξη «διαγραφή».";

// The list's email as one recipient gets it: their greeting, and a way to opt out at the end
export function personalise(
  c: { subject: string; body: string; html: string | null },
  greetingName: string | null,
): { subject: string; text: string; html: string | null } {
  const values = { [PER_RECIPIENT]: basicValues(greetingName)[PER_RECIPIENT] };
  let html = c.html === null ? null : fillPlaceholders(c.html, escapeValues(values));
  if (html !== null) {
    const footer = `<p style="margin:24px auto;max-width:600px;font:12px/1.5 Arial,sans-serif;color:#888;text-align:center">${escapeHtml(FOOTER_TEXT)}</p>`;
    html = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${footer}</body>`) : html + footer;
  }
  return {
    subject: fillPlaceholders(c.subject, values),
    text: `${fillPlaceholders(c.body, values)}\n\n--\n${FOOTER_TEXT}`,
    html,
  };
}

// A recipient still "sending" after a few minutes: the send was interrupted (closed tab, timeout)
// and it is unknown whether the email went out
export function isStuck(r: { status: string; updatedAt: Date }): boolean {
  return r.status === "SENDING" && Date.now() - r.updatedAt.getTime() > 5 * 60 * 1000;
}

export const STUDENT_GROUPS = {
  active: { label: "Ενεργοί μαθητές", where: { status: "ACTIVE" } },
  inactive: { label: "Ανενεργοί (παλιοί) μαθητές", where: { status: "INACTIVE" } },
  interested: { label: "Ενδιαφερόμενοι", where: { status: "INTERESTED" } },
  all: { label: "Όλοι", where: {} },
} satisfies Record<string, { label: string; where: Prisma.StudentWhereInput }>;

export const SEASON_FILTERS = {
  any: "Οποιαδήποτε χρονιά",
  current: "Φετινή χρονιά",
  last: "Περσινή χρονιά",
} as const;

export const BUYER_KINDS = { all: "Όλοι", customers: "Με παραγγελίες", prospects: "Χωρίς παραγγελίες" } as const;

const pick = <O extends object>(value: FormDataEntryValue | null, options: O, fallback: keyof O): keyof O =>
  typeof value === "string" && value in options ? (value as keyof O) : fallback;

export function studentFilter(formData: FormData): Prisma.StudentWhereInput {
  const group = pick(formData.get("group"), STUDENT_GROUPS, "all");
  const season = pick(formData.get("season"), SEASON_FILTERS, "any");
  const current = seasonOf(parseDateInput(todayInput()));
  return {
    ...STUDENT_GROUPS[group].where,
    ...(season === "current" ? { seasons: { has: current } } : season === "last" ? { seasons: { has: previousSeason(current) } } : {}),
    email: { not: null },
  };
}

export function buyerFilter(formData: FormData): Prisma.BuyerWhereInput {
  const kind = pick(formData.get("kind"), BUYER_KINDS, "all");
  const text = (name: string) => {
    const v = formData.get(name);
    return typeof v === "string" && v ? v : null;
  };
  const saleType = text("saleType");
  const businessType = text("businessType");
  const category = text("category");
  return {
    ...(kind === "customers"
      ? { orders: { some: { status: { in: SALE_STATUSES } } } }
      : kind === "prospects"
        ? { orders: { none: { status: { in: SALE_STATUSES } } } }
        : {}),
    ...(saleType === "WHOLESALE" || saleType === "RETAIL" ? { saleType } : {}),
    ...(businessType ? { businessType } : {}),
    ...(category ? { category } : {}),
    OR: [{ email: { not: null } }, { email2: { not: null } }],
  };
}

// Contacts from the old mailing list (the studio's Excel) and senders the inbox didn't know.
// Those that became students or buyers, or were marked lost, are left out.
export const LEAD_TYPES = {
  POSSIBLE_STUDENT: "Πιθανοί μαθητές",
  POSSIBLE_BUYER: "Πιθανοί αγοραστές",
  COLLABORATOR: "Συνεργάτες",
  all: "Όλοι",
} as const;

export const LEAD_STATUSES = {
  NEW: "Δεν έχουν λάβει email (σε ουρά)",
  CONTACTED: "Έχουν ήδη λάβει email",
  all: "Όλοι",
} as const;

export const LEAD_SOURCES = {
  excel: "Λίστα του Excel",
  inbox: "Από τα εισερχόμενα",
  all: "Όλες",
} as const;

// The Excel import starts each lead's notes with "Excel NAM-..." (prisma/import-students.ts);
// leads the inbox creates start with "Πρώτο μήνυμα: ..." and include unknown senders of all sorts
const FROM_EXCEL: Prisma.LeadWhereInput = { notes: { startsWith: "Excel " } };

export function leadFilter(formData: FormData): Prisma.LeadWhereInput {
  const source = pick(formData.get("source"), LEAD_SOURCES, "excel");
  const type = pick(formData.get("type"), LEAD_TYPES, "POSSIBLE_STUDENT");
  const status = pick(formData.get("status"), LEAD_STATUSES, "NEW");
  return {
    ...(source === "excel" ? FROM_EXCEL : source === "inbox" ? { NOT: FROM_EXCEL } : {}),
    ...(type === "all" ? {} : { type }),
    status: status === "all" ? { in: ["NEW", "CONTACTED", "TRIAL_BOOKED"] } : status,
    email: { not: null },
  };
}

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

export type NewRecipient = {
  studentId: string | null;
  buyerId: string | null;
  leadId?: string | null;
  email: string;
  name: string;
  greetingName: string | null;
};

// Adds recipients to a list, skipping addresses already on it and those that opted out.
// With `skipTemplate`, also those who already got an email from that template (in any list or on its own).
export async function addRecipients(campaignId: string, candidates: NewRecipient[], skipTemplate: string | null = null) {
  const unique = new Map<string, NewRecipient>();
  for (const c of candidates) {
    const email = normaliseEmail(c.email);
    if (email.includes("@") && !unique.has(email)) unique.set(email, { ...c, email });
  }
  const optedOut = new Set(
    (await db.emailOptOut.findMany({ where: { email: { in: [...unique.keys()] } }, select: { email: true } })).map((o) => o.email),
  );
  const received = new Set(
    skipTemplate
      ? (
          await db.outgoingEmail.findMany({ where: { template: skipTemplate, status: "SENT" }, select: { toEmail: true } })
        ).map((e) => normaliseEmail(e.toEmail))
      : [],
  );
  const notOptedOut = [...unique.values()].filter((c) => !optedOut.has(c.email));
  const rows = notOptedOut.filter((c) => !received.has(c.email));
  const { count } = await db.campaignRecipient.createMany({
    data: rows.map((r) => ({ ...r, campaignId })),
    skipDuplicates: true,
  });
  return {
    added: count,
    alreadyListed: rows.length - count,
    optedOut: optedOut.size,
    alreadyReceived: notOptedOut.length - rows.length,
  };
}
