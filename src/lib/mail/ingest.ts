// Turns one raw email into a Message row: parse, classify, keep or discard the body,
// link to a known contact or create a lead, and draft a reply when a template fits.
// Takes the Prisma client as a parameter (no server-only import) so it can be tested
// with sample emails outside Next.js.

import { simpleParser, type AddressObject, type ParsedMail } from "mailparser";
import type { PrismaClient } from "@/generated/prisma/client";
import type { LeadType } from "@/generated/prisma/enums";
import { classify, type Category } from "@/lib/mail/classify";
import { buildDraft, toScorable, type TemplateInfo } from "@/lib/mail/reply-templates";
import { autoDraftPick, suggestTemplates } from "@/lib/mail/suggest";
import { splitName } from "@/lib/student-rules";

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

// Possible buyers are kept as leads; possible students become interested students instead
function buyerLeadType(categories: Category[]): LeadType {
  return categories.includes("COLLABORATION") ? "COLLABORATOR" : "POSSIBLE_BUYER";
}

export async function ingestEmail(
  client: PrismaClient,
  raw: RawEmail,
  // Active reply templates (loaded once per sync)
  ctx: { templates: TemplateInfo[] },
): Promise<IngestOutcome> {
  const parsed = await simpleParser(raw.source, { skipImageLinks: true, skipTextLinks: true, skipTextToHtml: true });
  const externalId = parsed.messageId ?? `${raw.mailbox}:${raw.uidValidity}:${raw.uid}`;

  if (await client.message.findUnique({ where: { channel_externalId: { channel: "EMAIL", externalId } } })) {
    return "duplicate";
  }
  // Our own sent reply showing up in the inbox (e.g. when testing by emailing yourself)
  if (
    parsed.messageId &&
    (await client.replyDraft.count({ where: { sentMessageId: parsed.messageId } })) +
      (await client.outgoingEmail.count({ where: { sentMessageId: parsed.messageId } })) >
      0
  ) {
    return "own-reply";
  }

  const from = firstAddress(parsed.from);
  const to = firstAddress(parsed.to);
  const subject = parsed.subject?.trim() || null;
  const text = (parsed.text ?? "").trim();
  const references = Array.isArray(parsed.references) ? parsed.references : parsed.references ? [parsed.references] : [];
  const threadIds = [parsed.inReplyTo, ...references].filter((x): x is string => Boolean(x));

  const [rule, student, buyer, lead, replyHits, outgoingHits] = await Promise.all([
    from.email ? client.senderRule.findUnique({ where: { email: from.email } }) : null,
    from.email ? client.student.findFirst({ where: { email: { equals: from.email, mode: "insensitive" } } }) : null,
    from.email ? client.buyer.findFirst({ where: { email: { equals: from.email, mode: "insensitive" } } }) : null,
    from.email ? client.lead.findFirst({ where: { email: { equals: from.email, mode: "insensitive" } }, orderBy: { createdAt: "desc" } }) : null,
    threadIds.length ? client.replyDraft.count({ where: { sentMessageId: { in: threadIds } } }) : 0,
    // Answers to an email the studio started from a student's or buyer's page
    threadIds.length ? client.outgoingEmail.count({ where: { sentMessageId: { in: threadIds } } }) : 0,
  ]);

  const result = classify({
    subject: subject ?? "",
    text,
    fromEmail: from.email,
    isBulk: isBulkMail(parsed, from.email),
    knownContact: student ? (student.status === "INTERESTED" ? "interested" : "student") : buyer ? "buyer" : lead ? "lead" : null,
    leadType: lead?.type ?? null,
    knownThread: replyHits + outgoingHits > 0,
    senderRule: rule?.type ?? null,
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
    senderType: result.senderType,
    categories: result.categories,
    reasons: result.reasons,
  };

  if (!result.isStudio) {
    // Personal mail and spam: the body was only used for classification and is not stored
    await client.message.create({
      data: { ...base, bodyText: null, status: result.senderType === "SPAM" ? "IGNORED" : "NEW" },
    });
    return "personal";
  }

  await client.$transaction(async (tx) => {
    let studentId = student?.id ?? null;
    let leadId = lead?.id ?? null;
    const notes = subject ? `Πρώτο μήνυμα: ${subject}` : null;
    if (!student && !buyer && from.email && result.senderType === "POSSIBLE_STUDENT" && (!lead || lead.type === "POSSIBLE_STUDENT")) {
      // Asked about lessons: added to the students as "interested", not contacted yet.
      // Old leads (e.g. the Excel mailing list) become interested only once they write in.
      studentId = (
        await tx.student.create({
          data: {
            ...splitName(from.name ?? lead?.name ?? null, from.email),
            email: from.email,
            phone: lead?.phone ?? null,
            status: "INTERESTED",
            notes,
          },
        })
      ).id;
      if (lead) {
        await tx.lead.update({ where: { id: lead.id }, data: { studentId, status: "CONVERTED" } });
        // Mailing-list emails they got (or are waiting for) move to their new student page
        await tx.outgoingEmail.updateMany({ where: { leadId: lead.id }, data: { studentId } });
        await tx.campaignRecipient.updateMany({ where: { leadId: lead.id }, data: { studentId } });
      }
    } else if (!student && !buyer && !lead && from.email) {
      if (result.senderType === "POSSIBLE_BUYER") {
        leadId = (
          await tx.lead.create({
            data: { name: from.name, email: from.email, channel: "EMAIL", type: buyerLeadType(result.categories), notes },
          })
        ).id;
      }
    }

    const message = await tx.message.create({
      data: {
        ...base,
        bodyText: text.slice(0, MAX_BODY),
        studentId,
        buyerId: buyer?.id ?? null,
        leadId,
      },
    });

    // Draft the studio's standard email when one clearly fits; the rest are suggested on the message page.
    // Accountants and suppliers never get a standard email.
    const pick =
      from.email && result.senderType !== "ACCOUNTING" && result.senderType !== "SUPPLIER"
        ? autoDraftPick(
            suggestTemplates(ctx.templates.map(toScorable), { subject: subject ?? "", text, senderType: result.senderType }),
          )
        : null;
    const template = pick && ctx.templates.find((t) => t.key === pick.key);
    if (from.email && template) {
      const reply = await buildDraft(tx, template, { fromName: from.name, subject, bodyText: text, buyerId: buyer?.id ?? null });
      await tx.replyDraft.create({
        data: {
          messageId: message.id,
          toEmail: from.email,
          subject: reply.subject,
          body: reply.body,
          html: reply.html,
          template: template.key,
          attachOrderId: reply.attachOrderId,
        },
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
