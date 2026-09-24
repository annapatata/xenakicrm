"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { requireAdmin, requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { UserError, type FormState } from "@/lib/forms";
import { classify, type Category } from "@/lib/mail/classify";
import { ALL_CATEGORIES } from "@/lib/mail/labels";
import { refetchText, sendEmail, syncMailbox } from "@/lib/mail/sync";
import { loadTemplateData } from "@/lib/mail/template-data";
import { buildInfoReply } from "@/lib/mail/templates";

function toState(err: unknown): FormState {
  if (err instanceof UserError) return { error: err.message };
  throw err;
}

function refresh(messageId?: string) {
  revalidatePath("/inbox");
  if (messageId) revalidatePath(`/inbox/${messageId}`);
  // Sidebar badge
  revalidatePath("/", "layout");
}

export async function syncNow(): Promise<FormState> {
  await requireUser();
  let summary: string;
  try {
    const r = await syncMailbox();
    summary =
      r.fetched === 0
        ? "Δεν υπάρχουν νέα email."
        : `${r.fetched} νέα email: ${r.studio} του εργαστηρίου, ${r.personal} προσωπικά/άλλα${r.duplicate ? `, ${r.duplicate} ήδη υπήρχαν` : ""}.`;
  } catch (err) {
    return toState(err);
  }
  refresh();
  return { ok: summary };
}

// ---------------------------------------------------------------------------
// Drafts
// ---------------------------------------------------------------------------

const DraftSchema = z.object({
  subject: z.string().trim().min(1, { error: "Συμπληρώστε θέμα." }),
  body: z.string().trim().min(1, { error: "Το κείμενο είναι κενό." }),
});

async function saveEdits(draftId: string, formData: FormData) {
  const parsed = DraftSchema.safeParse({ subject: formData.get("subject"), body: formData.get("body") });
  if (!parsed.success) throw new UserError(parsed.error.issues[0].message);
  const draft = await db.replyDraft.findUniqueOrThrow({ where: { id: draftId } });
  if (draft.status !== "DRAFT") throw new UserError("Η απάντηση έχει ήδη σταλεί ή απορριφθεί.");
  return db.replyDraft.update({ where: { id: draftId }, data: parsed.data, include: { message: true } });
}

export async function saveDraft(draftId: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  let messageId: string;
  try {
    messageId = (await saveEdits(draftId, formData)).messageId;
  } catch (err) {
    return toState(err);
  }
  refresh(messageId);
  return { ok: "Αποθηκεύτηκε." };
}

export async function sendDraft(draftId: string, _state: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  let messageId: string;
  try {
    const draft = await saveEdits(draftId, formData);
    messageId = draft.messageId;
    // A real Message-ID looks like <...@...>; the mailbox:uid fallback is not one
    const original = draft.message.externalId.startsWith("<") ? draft.message.externalId : null;
    const sentMessageId = await sendEmail({
      to: draft.toEmail,
      subject: draft.subject,
      text: draft.body,
      inReplyTo: original,
      references: [draft.message.references, original].filter(Boolean).join(" ") || null,
    });
    await db.$transaction([
      db.replyDraft.update({
        where: { id: draftId },
        data: { status: "SENT", sentAt: new Date(), sentBy: user.name, sentMessageId, error: null },
      }),
      db.message.update({ where: { id: draft.messageId }, data: { status: "REPLIED" } }),
    ]);
  } catch (err) {
    if (err instanceof UserError) {
      await db.replyDraft.update({ where: { id: draftId }, data: { error: err.message } }).catch(() => {});
    }
    return toState(err);
  }
  refresh(messageId);
  return { ok: "Η απάντηση στάλθηκε." };
}

export async function discardDraft(draftId: string) {
  await requireUser();
  const draft = await db.replyDraft.update({ where: { id: draftId }, data: { status: "DISCARDED" } });
  const open = await db.replyDraft.count({ where: { messageId: draft.messageId, status: "DRAFT" } });
  const message = await db.message.findUniqueOrThrow({ where: { id: draft.messageId } });
  if (open === 0 && message.status === "DRAFTED") {
    await db.message.update({ where: { id: message.id }, data: { status: "NEW" } });
  }
  refresh(draft.messageId);
}

export async function createDraft(messageId: string, kind: "info" | "blank") {
  await requireUser();
  const message = await db.message.findUniqueOrThrow({ where: { id: messageId } });
  if (!message.fromEmail) throw new Error("Message has no sender address");
  const subject = message.subject ? (/^re:/i.test(message.subject) ? message.subject : `Re: ${message.subject}`) : "Xenaki Studio";
  const reply =
    kind === "info"
      ? buildInfoReply(await loadTemplateData(), {
          categories: message.categories as Category[],
          fromName: message.fromName,
          subject: message.subject,
        })
      : { subject, body: "Καλησπέρα σας,\n\n\n\nXENAKI CERAMIC ART&DESIGN" };
  await db.replyDraft.create({
    data: { messageId, toEmail: message.fromEmail, subject: reply.subject, body: reply.body, template: kind === "info" ? "info" : null },
  });
  if (message.status === "NEW") await db.message.update({ where: { id: messageId }, data: { status: "DRAFTED" } });
  refresh(messageId);
}

// ---------------------------------------------------------------------------
// Classification fixes
// ---------------------------------------------------------------------------

export async function setCategories(messageId: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const categories = formData.getAll("categories").filter((c): c is Category => ALL_CATEGORIES.includes(c as Category));
  await db.message.update({ where: { id: messageId }, data: { categories, manuallyClassified: true } });
  refresh(messageId);
  return { ok: "Αποθηκεύτηκε." };
}

// Personal mail's body isn't stored, so marking it as studio fetches the text again from the mailbox
export async function markAsStudio(messageId: string): Promise<FormState> {
  await requireAdmin();
  try {
    const message = await db.message.findUniqueOrThrow({ where: { id: messageId } });
    let text = message.bodyText;
    if (text === null && message.mailbox && message.uid !== null) {
      text = await refetchText(message.mailbox, message.uid, message.externalId);
    }
    if (text === null) throw new UserError("Το email δεν βρέθηκε πια στο γραμματοκιβώτιο.");
    const { categories } = classify({
      subject: message.subject ?? "",
      text,
      fromEmail: message.fromEmail,
      isBulk: false,
      knownContact: null,
      knownThread: true, // forces studio; we only want the categories
    });
    await db.message.update({
      where: { id: messageId },
      data: { isStudio: true, bodyText: text, categories, manuallyClassified: true, status: "NEW" },
    });
  } catch (err) {
    return toState(err);
  }
  refresh(messageId);
  return { ok: "Μεταφέρθηκε στα εισερχόμενα του εργαστηρίου." };
}

export async function markAsPersonal(messageId: string) {
  await requireUser();
  await db.$transaction([
    db.replyDraft.deleteMany({ where: { messageId, status: "DRAFT" } }),
    // Drop the stored text: personal mail keeps only sender, subject and date
    db.message.update({
      where: { id: messageId },
      data: { isStudio: false, bodyText: null, categories: [], manuallyClassified: true, status: "NEW" },
    }),
  ]);
  refresh(messageId);
}

export async function setMessageStatus(messageId: string, status: "NEW" | "IGNORED") {
  await requireUser();
  await db.message.update({ where: { id: messageId }, data: { status } });
  refresh(messageId);
}
