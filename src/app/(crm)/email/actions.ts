"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as z from "zod";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { UserError, type FormState } from "@/lib/forms";
import { referencedCids } from "@/lib/mail/html";
import {
  basicValues,
  buildDraft,
  escapeValues,
  fillPlaceholders,
  loadTemplates,
  unfilledPlaceholders,
} from "@/lib/mail/reply-templates";
import { loadRecipient, type Recipient } from "@/lib/mail/recipients";
import { sendEmail } from "@/lib/mail/sync";
import { orderPdfAttachment } from "@/lib/pdf/order-pdf";

function contactHref(email: { studentId: string | null; buyerId: string | null }) {
  return email.studentId ? `/students/${email.studentId}` : email.buyerId ? `/buyers/${email.buyerId}` : "/";
}

function refresh(email: { id: string; studentId: string | null; buyerId: string | null }) {
  revalidatePath(`/email/${email.id}`);
  revalidatePath(contactHref(email));
}

function toState(err: unknown): FormState {
  if (err instanceof UserError) return { error: err.message };
  throw err;
}

// Starts an email from a template (the "template" field) or a blank one, then opens it for editing
export async function createOutgoing(recipient: Recipient, formData: FormData) {
  await requireUser();
  const contact = await loadRecipient(recipient);
  if (!contact) throw new Error("Contact not found");
  const to = String(formData.get("to") ?? "");
  if (!contact.emails.includes(to)) throw new Error("Address does not belong to the contact");
  const picked = formData.get("template");
  const key = typeof picked === "string" && picked ? picked : null;
  // The order chosen to go with the email (its PDF is attached; order templates are filled from it)
  const pickedOrder = formData.get("order");
  const orderId = typeof pickedOrder === "string" && pickedOrder ? pickedOrder : null;
  if (orderId) {
    const order = await db.order.findUnique({ where: { id: orderId }, select: { buyerId: true } });
    if (!order || recipient.kind !== "buyer" || order.buyerId !== recipient.id) throw new Error("Order of another buyer");
  }

  let email: { subject: string; body: string; html?: string | null; attachOrderId?: string | null };
  if (key) {
    const template = (await loadTemplates(db)).find((t) => t.key === key);
    if (!template) throw new Error(`Unknown template ${key}`);
    email = await buildDraft(db, template, {
      fromName: contact.greetingName,
      subject: null,
      bodyText: null,
      buyerId: contact.buyerId,
      orderId,
    });
  } else {
    email = {
      subject: "",
      body: fillPlaceholders("{{χαιρετισμός}}\n\n\n\n{{υπογραφή}}", basicValues(contact.greetingName)),
    };
  }

  const created = await db.outgoingEmail.create({
    data: {
      studentId: recipient.kind === "student" ? recipient.id : null,
      buyerId: recipient.kind === "buyer" ? recipient.id : null,
      toEmail: to,
      subject: email.subject,
      body: email.body,
      html: email.html ?? null,
      template: key,
      attachOrderId: orderId ?? email.attachOrderId ?? null,
    },
  });
  revalidatePath(contact.href);
  redirect(`/email/${created.id}`);
}

const EditSchema = z.object({
  subject: z.string().trim().min(1, { error: "Συμπληρώστε θέμα." }),
  body: z.string().trim().min(1, { error: "Το κείμενο είναι κενό." }),
});

async function saveEdits(id: string, formData: FormData) {
  const parsed = EditSchema.safeParse({ subject: formData.get("subject"), body: formData.get("body") });
  if (!parsed.success) throw new UserError(parsed.error.issues[0].message);
  const email = await db.outgoingEmail.findUniqueOrThrow({ where: { id } });
  if (email.status !== "DRAFT") throw new UserError("Το email έχει ήδη σταλεί ή απορριφθεί.");
  return db.outgoingEmail.update({ where: { id }, data: parsed.data });
}

export async function saveOutgoing(id: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  try {
    refresh(await saveEdits(id, formData));
  } catch (err) {
    return toState(err);
  }
  return { ok: "Αποθηκεύτηκε." };
}

// Hand-written email: saves the edits from the form, then sends
export async function sendOutgoing(id: string, _state: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  try {
    await saveEdits(id, formData);
  } catch (err) {
    return toState(err);
  }
  return deliver(id, user.name);
}

// Email from a designed template: sent as it is shown in the preview
export async function sendPreparedOutgoing(id: string): Promise<FormState> {
  const user = await requireUser();
  return deliver(id, user.name);
}

// Fills the {{...}} a template couldn't fill from the CRM with what staff typed
export async function fillOutgoingBlanks(id: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const email = await db.outgoingEmail.findUniqueOrThrow({ where: { id } });
  if (email.status !== "DRAFT") return { error: "Το email έχει ήδη σταλεί ή απορριφθεί." };
  const values: Record<string, string> = {};
  for (const name of unfilledPlaceholders(`${email.subject}\n${email.html ?? email.body}`)) {
    const v = String(formData.get(`blank:${name}`) ?? "").trim();
    if (v) values[name] = v;
  }
  if (Object.keys(values).length === 0) return { error: "Συμπληρώστε τουλάχιστον ένα πεδίο." };
  await db.outgoingEmail.update({
    where: { id },
    data: {
      subject: fillPlaceholders(email.subject, values),
      body: fillPlaceholders(email.body, values),
      html: email.html === null ? null : fillPlaceholders(email.html, escapeValues(values)),
    },
  });
  refresh(email);
  return { ok: "Συμπληρώθηκε." };
}

async function deliver(id: string, userName: string): Promise<FormState> {
  const email = await db.outgoingEmail.findUniqueOrThrow({ where: { id } });
  try {
    if (email.status !== "DRAFT") throw new UserError("Το email έχει ήδη σταλεί ή απορριφθεί.");
    const missing = unfilledPlaceholders(`${email.subject}\n${email.body}\n${email.html ?? ""}`);
    if (missing.length) throw new UserError(`Συμπληρώστε πρώτα: ${missing.map((m) => `{{${m}}}`).join(", ")}.`);

    const images =
      email.html && email.template
        ? (await db.templateImage.findMany({ where: { templateKey: email.template } })).filter((i) =>
            referencedCids(email.html!).has(i.cid),
          )
        : [];
    const attachment = email.attachOrderId ? await orderPdfAttachment(email.attachOrderId) : null;
    const sentMessageId = await sendEmail({
      to: email.toEmail,
      subject: email.subject,
      text: email.body,
      html: email.html,
      inlineImages: images,
      attachments: attachment ? [attachment] : [],
      inReplyTo: null,
      references: null,
    });
    await db.$transaction([
      db.outgoingEmail.update({
        where: { id },
        data: {
          status: "SENT",
          sentAt: new Date(),
          sentBy: userName,
          sentMessageId,
          error: null,
          attachmentName: attachment?.fileName ?? null,
        },
      }),
      // Emailing an interested student counts as getting back to them
      db.student.updateMany({
        where: { id: email.studentId ?? "", status: "INTERESTED", contactedAt: null },
        data: { contactedAt: new Date() },
      }),
    ]);
  } catch (err) {
    if (err instanceof UserError) {
      await db.outgoingEmail.update({ where: { id }, data: { error: err.message } }).catch(() => {});
    }
    return toState(err);
  }
  refresh(email);
  return { ok: "Το email στάλθηκε." };
}

export async function discardOutgoing(id: string) {
  await requireUser();
  const email = await db.outgoingEmail.update({ where: { id }, data: { status: "DISCARDED" } });
  refresh(email);
  redirect(contactHref(email));
}

// Attaches one of the buyer's orders as PDF, or removes it (null)
export async function setOutgoingAttachment(id: string, orderId: string | null) {
  await requireUser();
  const email = await db.outgoingEmail.findUniqueOrThrow({ where: { id } });
  if (email.status !== "DRAFT") return;
  if (orderId) {
    const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    if (!email.buyerId || order.buyerId !== email.buyerId) throw new Error("Order of another buyer");
  }
  await db.outgoingEmail.update({ where: { id }, data: { attachOrderId: orderId } });
  refresh(email);
}

export async function attachOutgoingOrder(id: string, formData: FormData) {
  const orderId = formData.get("order");
  if (typeof orderId === "string" && orderId) await setOutgoingAttachment(id, orderId);
}
