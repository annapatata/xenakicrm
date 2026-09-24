// Turns one raw email into a Message row: parse, classify, keep or discard the body,
// link to a known contact or create a lead, and draft a reply when a template fits.
// Takes the Prisma client as a parameter (no server-only import) so it can be tested
// with sample emails outside Next.js.

import { simpleParser, type AddressObject, type ParsedMail } from "mailparser";
import type { PrismaClient } from "@/generated/prisma/client";
import type { LeadType } from "@/generated/prisma/enums";
import { classify, type Category } from "@/lib/mail/classify";
import { buildInfoReply, wantsInfoReply, type TemplateData } from "@/lib/mail/templates";

export type RawEmail = {
  source: Buffer;
  mailbox: string | null;
  uid: number | null;
  uidValidity: bigint | null;
  internalDate: Date | null;
};

export type IngestOutcome = "duplicate" | "own-reply" | "studio" | "personal";

const MAX_BODY = 50_000;

function firstAddress(a: AddressObject | AddressObject[] | undefined) {
  const obj = Array.isArray(a) ? a[0] : a;
  const v = obj?.value[0];
  return { email: v?.address?.trim().toLowerCase() || null, name: v?.name?.trim() || null };
}

function header(parsed: ParsedMail, name: string): string {
  const v = parsed.headers.get(name);
  if (v === undefined || v === null) return "";
  return typeof v === "string" ? v : JSON.stringify(v);
}

function isBulkMail(parsed: ParsedMail, fromEmail: string | null): boolean {
  // mailparser groups List-Unsubscribe / List-Id / List-* under a single "list" key
  if (parsed.headers.has("list") || parsed.headers.has("list-unsubscribe") || parsed.headers.has("list-id")) return true;
  if (/^(bulk|list|junk)$/i.test(header(parsed, "precedence").trim())) return true;
  const auto = header(parsed, "auto-submitted").trim();
  if (auto && !/^no$/i.test(auto)) return true;
  return /(^|[.+_-])(no-?reply|do-?not-?reply|mailer-daemon|notifications?|newsletter)@/i.test(fromEmail ?? "");
}

function leadTypeFor(categories: Category[]): LeadType | null {
  if (categories.includes("COLLABORATION")) return "COLLABORATOR";
  if (categories.some((c) => ["SCHEDULE", "CLASS_INFO", "PRICES", "WHEEL", "CHILDREN", "TRIAL_REQUEST"].includes(c))) {
    return "POSSIBLE_STUDENT";
  }
  if (categories.includes("PRODUCT_INQUIRY") || categories.includes("ORDER")) return "POSSIBLE_BUYER";
  return null;
}

export async function ingestEmail(
  client: PrismaClient,
  raw: RawEmail,
  ctx: { templateData: TemplateData },
): Promise<IngestOutcome> {
  const parsed = await simpleParser(raw.source, { skipImageLinks: true, skipTextLinks: true, skipTextToHtml: true });
  const externalId = parsed.messageId ?? `${raw.mailbox}:${raw.uidValidity}:${raw.uid}`;

  if (await client.message.findUnique({ where: { channel_externalId: { channel: "EMAIL", externalId } } })) {
    return "duplicate";
  }
  // Our own sent reply showing up in the inbox (e.g. when testing by emailing yourself)
  if (parsed.messageId && (await client.replyDraft.count({ where: { sentMessageId: parsed.messageId } })) > 0) {
    return "own-reply";
  }

  const from = firstAddress(parsed.from);
  const to = firstAddress(parsed.to);
  const subject = parsed.subject?.trim() || null;
  const text = (parsed.text ?? "").trim();
  const references = Array.isArray(parsed.references) ? parsed.references : parsed.references ? [parsed.references] : [];
  const threadIds = [parsed.inReplyTo, ...references].filter((x): x is string => Boolean(x));

  const [student, buyer, lead, threadHits] = await Promise.all([
    from.email ? client.student.findFirst({ where: { email: { equals: from.email, mode: "insensitive" } } }) : null,
    from.email ? client.buyer.findFirst({ where: { email: { equals: from.email, mode: "insensitive" } } }) : null,
    from.email ? client.lead.findFirst({ where: { email: { equals: from.email, mode: "insensitive" } }, orderBy: { createdAt: "desc" } }) : null,
    threadIds.length ? client.replyDraft.count({ where: { sentMessageId: { in: threadIds } } }) : 0,
  ]);

  const result = classify({
    subject: subject ?? "",
    text,
    fromEmail: from.email,
    isBulk: isBulkMail(parsed, from.email),
    knownContact: student ? "student" : buyer ? "buyer" : lead ? "lead" : null,
    knownThread: threadHits > 0,
  });

  const receivedAt = parsed.date ?? raw.internalDate ?? new Date();
  const base = {
    channel: "EMAIL" as const,
    externalId,
    mailbox: raw.mailbox,
    uid: raw.uid,
    fromEmail: from.email,
    fromName: from.name,
    toEmail: to.email,
    subject,
    receivedAt,
    inReplyTo: parsed.inReplyTo ?? null,
    references: references.join(" ") || null,
    isStudio: result.isStudio,
    categories: result.categories,
    reasons: result.reasons,
  };

  if (!result.isStudio) {
    // Personal mail: the body was only used for classification and is not stored
    await client.message.create({ data: { ...base, bodyText: null } });
    return "personal";
  }

  await client.$transaction(async (tx) => {
    let leadId = lead?.id ?? null;
    if (!student && !buyer && !lead && from.email) {
      const type = leadTypeFor(result.categories);
      if (type) {
        leadId = (
          await tx.lead.create({
            data: { name: from.name, email: from.email, channel: "EMAIL", type, notes: subject ? `Πρώτο μήνυμα: ${subject}` : null },
          })
        ).id;
      }
    }

    const message = await tx.message.create({
      data: {
        ...base,
        bodyText: text.slice(0, MAX_BODY),
        studentId: student?.id ?? null,
        buyerId: buyer?.id ?? null,
        leadId,
      },
    });

    if (from.email && wantsInfoReply(result.categories)) {
      const reply = buildInfoReply(ctx.templateData, { categories: result.categories, fromName: from.name, subject });
      await tx.replyDraft.create({
        data: { messageId: message.id, toEmail: from.email, subject: reply.subject, body: reply.body, template: "info" },
      });
      await tx.message.update({ where: { id: message.id }, data: { status: "DRAFTED" } });
    }
  });
  return "studio";
}

// Re-classifies text fetched again from the mailbox (used when staff mark a filtered email as studio)
export async function parseEmailText(source: Buffer): Promise<{ messageId: string | null; text: string }> {
  const parsed = await simpleParser(source, { skipImageLinks: true, skipTextLinks: true, skipTextToHtml: true });
  return { messageId: parsed.messageId ?? null, text: (parsed.text ?? "").trim().slice(0, MAX_BODY) };
}
