"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { requireAdmin, requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { UserError, type FormState } from "@/lib/forms";
import { classify, type Category } from "@/lib/mail/classify";
import type { SenderType } from "@/generated/prisma/enums";
import { ALL_CATEGORIES, ALL_SENDER_TYPES } from "@/lib/mail/labels";
import {
  basicValues,
  buildDraft,
  escapeValues,
  fillPlaceholders,
  loadTemplates,
  replySubject,
  unfilledPlaceholders,
} from "@/lib/mail/reply-templates";
import { referencedCids } from "@/lib/mail/html";
import { refetchText, sendEmail, syncMailbox } from "@/lib/mail/sync";
import { orderPdfAttachment } from "@/lib/pdf/order-pdf";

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

// Hand-written reply: saves the edits from the form, then sends
export async function sendDraft(draftId: string, _state: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  try {
    await saveEdits(draftId, formData);
  } catch (err) {
    return toState(err);
  }
  return deliver(draftId, user.name);
}

// Reply from a designed template: sent as it is shown in the preview
export async function sendPreparedDraft(draftId: string): Promise<FormState> {
  const user = await requireUser();
  return deliver(draftId, user.name);
}

// Fills the {{...}} a template couldn't fill from the CRM (e.g. an invoice number) with what staff typed
export async function fillDraftBlanks(draftId: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const draft = await db.replyDraft.findUniqueOrThrow({ where: { id: draftId } });
  if (draft.status !== "DRAFT") return { error: "Η απάντηση έχει ήδη σταλεί ή απορριφθεί." };
  const values: Record<string, string> = {};
  for (const name of unfilledPlaceholders(`${draft.subject}\n${draft.html ?? draft.body}`)) {
    const v = String(formData.get(`blank:${name}`) ?? "").trim();
    if (v) values[name] = v;
  }
  if (Object.keys(values).length === 0) return { error: "Συμπληρώστε τουλάχιστον ένα πεδίο." };
  await db.replyDraft.update({
    where: { id: draftId },
    data: {
      subject: fillPlaceholders(draft.subject, values),
      body: fillPlaceholders(draft.body, values),
      html: draft.html === null ? null : fillPlaceholders(draft.html, escapeValues(values)),
    },
  });
  refresh(draft.messageId);
  return { ok: "Συμπληρώθηκε." };
}

async function deliver(draftId: string, userName: string): Promise<FormState> {
  let messageId: string;
  try {
    const draft = await db.replyDraft.findUniqueOrThrow({ where: { id: draftId }, include: { message: true } });
    messageId = draft.messageId;
    if (draft.status !== "DRAFT") throw new UserError("Η απάντηση έχει ήδη σταλεί ή απορριφθεί.");
    const missing = unfilledPlaceholders(`${draft.subject}\n${draft.body}\n${draft.html ?? ""}`);
    if (missing.length) throw new UserError(`Συμπληρώστε πρώτα: ${missing.map((m) => `{{${m}}}`).join(", ")}.`);

    const images =
      draft.html && draft.template
        ? (await db.templateImage.findMany({ where: { templateKey: draft.template } })).filter((i) =>
            referencedCids(draft.html!).has(i.cid),
          )
        : [];
    const attachment = draft.attachOrderId ? await orderPdfAttachment(draft.attachOrderId) : null;
    // A real Message-ID looks like <...@...>; the mailbox:uid fallback is not one
    const original = draft.message.externalId.startsWith("<") ? draft.message.externalId : null;
    const sentMessageId = await sendEmail({
      to: draft.toEmail,
      subject: draft.subject,
      text: draft.body,
      html: draft.html,
      inlineImages: images,
      attachments: attachment ? [attachment] : [],
      inReplyTo: original,
      references: [draft.message.references, original].filter(Boolean).join(" ") || null,
    });
    await db.$transaction([
      db.replyDraft.update({
        where: { id: draftId },
        data: {
          status: "SENT",
          sentAt: new Date(),
          sentBy: userName,
          sentMessageId,
          error: null,
          attachmentName: attachment?.fileName ?? null,
        },
      }),
      db.message.update({ where: { id: draft.messageId }, data: { status: "REPLIED" } }),
      // Replying to an interested student counts as getting back to them
      db.student.updateMany({
        where: { id: draft.message.studentId ?? "", status: "INTERESTED", contactedAt: null },
        data: { contactedAt: new Date() },
      }),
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

// Starts a reply from a template (key, or the "template" field of the picker form), or a blank
// one when neither is given. Replaces the reply being written, if any.
export async function createDraft(messageId: string, templateKey: string | null, formData?: FormData) {
  await requireUser();
  const message = await db.message.findUniqueOrThrow({ where: { id: messageId } });
  if (!message.fromEmail) throw new Error("Message has no sender address");
  const picked = templateKey ?? formData?.get("template");
  const key = typeof picked === "string" && picked ? picked : null;

  let reply: { subject: string; body: string; html?: string | null; attachOrderId?: string | null };
  if (key) {
    const template = (await loadTemplates(db)).find((t) => t.key === key);
    if (!template) throw new Error(`Unknown template ${key}`);
    reply = await buildDraft(db, template, message);
  } else {
    reply = {
      subject: replySubject(message.subject) ?? "Xenaki Studio",
      body: fillPlaceholders("{{χαιρετισμός}}\n\n\n\n{{υπογραφή}}", basicValues(message.fromName)),
    };
  }

  await db.$transaction([
    db.replyDraft.updateMany({ where: { messageId, status: "DRAFT" }, data: { status: "DISCARDED" } }),
    db.replyDraft.create({
      data: {
        messageId,
        toEmail: message.fromEmail,
        subject: reply.subject,
        body: reply.body,
        html: reply.html ?? null,
        template: key,
        attachOrderId: reply.attachOrderId ?? null,
      },
    }),
    ...(message.status === "NEW" ? [db.message.update({ where: { id: messageId }, data: { status: "DRAFTED" } })] : []),
  ]);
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
    const { categories, senderType } = classify({
      subject: message.subject ?? "",
      text,
      fromEmail: message.fromEmail,
      isBulk: false,
      knownContact: null,
      knownThread: true, // forces studio; we only want the categories
    });
    await db.message.update({
      where: { id: messageId },
      data: {
        isStudio: true,
        bodyText: text,
        categories,
        senderType: message.senderType ?? senderType,
        manuallyClassified: true,
        status: "NEW",
      },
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

// Sets the sender type for the message's address and remembers it (SenderRule), so all past
// and future mail from that address gets the same type. Spam is emptied and hidden.
export async function setSenderType(messageId: string, _state: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const value = formData.get("senderType");
  if (typeof value !== "string" || !ALL_SENDER_TYPES.includes(value as SenderType)) {
    return { error: "Επιλέξτε ταυτότητα αποστολέα." };
  }
  const type = value as SenderType;
  try {
    const message = await db.message.findUniqueOrThrow({ where: { id: messageId } });
    const email = message.fromEmail;
    // Mail without an address can only be typed on its own
    const sameSender = email ? { fromEmail: email } : { id: messageId };

    if (type === "SPAM") {
      await db.$transaction([
        ...(email
          ? [db.senderRule.upsert({ where: { email }, create: { email, type, createdBy: user.name }, update: { type, createdBy: user.name } })]
          : []),
        db.replyDraft.deleteMany({ where: { message: sameSender, status: "DRAFT" } }),
        db.message.updateMany({
          where: { ...sameSender, status: { not: "REPLIED" } },
          data: { senderType: "SPAM", isStudio: false, bodyText: null, status: "IGNORED", manuallyClassified: true },
        }),
        db.message.updateMany({ where: { ...sameSender, status: "REPLIED" }, data: { senderType: "SPAM", manuallyClassified: true } }),
      ]);
    } else {
      // Filtered mail (bulk, spam) has no stored text: fetch it again to bring it into the studio inbox
      let text = message.bodyText;
      if (!message.isStudio && text === null && message.mailbox && message.uid !== null) {
        text = await refetchText(message.mailbox, message.uid, message.externalId);
      }
      if (!message.isStudio && text === null) throw new UserError("Το email δεν βρέθηκε πια στο γραμματοκιβώτιο.");
      const categories = message.isStudio
        ? message.categories
        : classify({ subject: message.subject ?? "", text: text ?? "", fromEmail: email, isBulk: false, knownContact: null, knownThread: true })
            .categories;

      await db.$transaction([
        ...(email
          ? [db.senderRule.upsert({ where: { email }, create: { email, type, createdBy: user.name }, update: { type, createdBy: user.name } })]
          : []),
        db.message.updateMany({ where: sameSender, data: { senderType: type } }),
        db.message.update({
          where: { id: messageId },
          data: {
            isStudio: true,
            bodyText: text,
            categories,
            manuallyClassified: true,
            ...(message.status === "IGNORED" && message.senderType === "SPAM" ? { status: "NEW" } : {}),
          },
        }),
      ]);
    }
  } catch (err) {
    return toState(err);
  }
  refresh(messageId);
  return { ok: "Αποθηκεύτηκε για όλα τα email αυτού του αποστολέα." };
}

export async function setMessageStatus(messageId: string, status: "NEW" | "IGNORED") {
  await requireUser();
  await db.message.update({ where: { id: messageId }, data: { status } });
  refresh(messageId);
}

// Attaches an order's PDF to the reply (one of the sender's orders), or removes it (null)
export async function setDraftAttachment(draftId: string, orderId: string | null) {
  await requireUser();
  const draft = await db.replyDraft.findUniqueOrThrow({ where: { id: draftId }, include: { message: true } });
  if (draft.status !== "DRAFT") return;
  if (orderId) {
    const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    if (!draft.message.buyerId || order.buyerId !== draft.message.buyerId) throw new Error("Order of another buyer");
  }
  await db.replyDraft.update({ where: { id: draftId }, data: { attachOrderId: orderId } });
  refresh(draft.messageId);
}

export async function attachDraftOrder(draftId: string, formData: FormData) {
  const orderId = formData.get("order");
  if (typeof orderId === "string" && orderId) await setDraftAttachment(draftId, orderId);
}
