"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as z from "zod";
import { requireAdmin, requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { UserError, type FormState } from "@/lib/forms";
import {
  BATCH_SIZE,
  addRecipients,
  buyerFilter,
  campaignBlanks,
  dailyQuota,
  leadFilter,
  normaliseEmail,
  personalise,
  studentFilter,
} from "@/lib/mail/campaigns";
import { getMailConfig } from "@/lib/mail/config";
import { referencedCids } from "@/lib/mail/html";
import { SIGNATURE } from "@/lib/mail/default-templates";
import { escapeValues, fillPlaceholders, loadTemplates } from "@/lib/mail/reply-templates";
import { SendError, sendEmail } from "@/lib/mail/sync";

function refresh(campaignId?: string) {
  revalidatePath("/campaigns");
  if (campaignId) revalidatePath(`/campaigns/${campaignId}`);
}

// ---------------------------------------------------------------------------
// The list and its email
// ---------------------------------------------------------------------------

// A template's email for a list: the signature is the same for everyone, the greeting is filled per recipient
async function templateContent(key: string | null) {
  let content = { subject: "", body: "{{χαιρετισμός}}\n\n\n\n{{υπογραφή}}", html: null as string | null };
  if (key) {
    const template = await db.replyTemplate.findUnique({ where: { key }, select: { subject: true, body: true, html: true } });
    if (!template) throw new UserError("Το πρότυπο δεν βρέθηκε.");
    content = template;
  }
  const signature = { υπογραφή: SIGNATURE };
  return {
    subject: fillPlaceholders(content.subject, signature),
    body: fillPlaceholders(content.body, signature),
    html: content.html === null ? null : fillPlaceholders(content.html, escapeValues(signature)),
  };
}

export async function createCampaign(_state: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const name = String(formData.get("name") ?? "").trim();
  const key = String(formData.get("template") ?? "") || null;
  let campaign;
  try {
    const content = await templateContent(key);
    const templateName = key ? (await loadTemplates(db)).find((t) => t.key === key)?.name : null;
    campaign = await db.campaign.create({
      data: { name: name || templateName || "Νέα λίστα", template: key, ...content, createdBy: user.name },
    });
  } catch (err) {
    if (err instanceof UserError) return { error: err.message };
    throw err;
  }
  refresh();
  redirect(`/campaigns/${campaign.id}`);
}

// The list keeps its own copy of the email; this takes the template's current version (after edits)
export async function reloadCampaignTemplate(id: string) {
  await requireUser();
  const campaign = await db.campaign.findUniqueOrThrow({ where: { id } });
  if (!campaign.template) return;
  await db.campaign.update({ where: { id }, data: await templateContent(campaign.template) });
  refresh(id);
}

const ContentSchema = z.object({
  name: z.string().trim().min(1, { error: "Συμπληρώστε όνομα." }),
  subject: z.string().trim().min(1, { error: "Συμπληρώστε θέμα." }),
  body: z.string().trim().min(1, { error: "Το κείμενο είναι κενό." }).optional(),
});

// Name and subject; the text too for an email written by hand (a template's design is sent as is)
export async function saveCampaignContent(id: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const parsed = ContentSchema.safeParse({
    name: formData.get("name"),
    subject: formData.get("subject"),
    body: formData.get("body") ?? undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  await db.campaign.update({ where: { id }, data: parsed.data });
  refresh(id);
  return { ok: "Αποθηκεύτηκε." };
}

export async function fillCampaignBlanks(id: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const campaign = await db.campaign.findUniqueOrThrow({ where: { id } });
  const values: Record<string, string> = {};
  for (const name of campaignBlanks(campaign)) {
    const v = String(formData.get(`blank:${name}`) ?? "").trim();
    if (v) values[name] = v;
  }
  if (Object.keys(values).length === 0) return { error: "Συμπληρώστε τουλάχιστον ένα πεδίο." };
  await db.campaign.update({
    where: { id },
    data: {
      subject: fillPlaceholders(campaign.subject, values),
      body: fillPlaceholders(campaign.body, values),
      html: campaign.html === null ? null : fillPlaceholders(campaign.html, escapeValues(values)),
    },
  });
  refresh(id);
  return { ok: "Συμπληρώθηκε." };
}

export async function deleteCampaign(id: string) {
  await requireAdmin();
  // Emails already sent stay in each contact's history
  await db.campaign.delete({ where: { id } });
  refresh();
  redirect("/campaigns");
}

// ---------------------------------------------------------------------------
// Recipients
// ---------------------------------------------------------------------------

function addedMessage(r: { added: number; alreadyListed: number; optedOut: number; alreadyReceived: number }): FormState {
  const extra = [
    r.alreadyListed && `${r.alreadyListed} ήταν ήδη στη λίστα`,
    r.alreadyReceived && `${r.alreadyReceived} έχουν ήδη λάβει αυτό το email`,
    r.optedOut && `${r.optedOut} δεν θέλουν email`,
  ].filter(Boolean);
  return { ok: `Προστέθηκαν ${r.added}${extra.length ? ` (${extra.join(", ")})` : ""}.` };
}

// The "skip those who already got this template" box on the add forms
async function skipTemplateOf(campaignId: string, formData: FormData) {
  if (formData.get("skipReceived") !== "on") return null;
  return (await db.campaign.findUniqueOrThrow({ where: { id: campaignId }, select: { template: true } })).template;
}

export async function addStudentRecipients(id: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const students = await db.student.findMany({
    where: studentFilter(formData),
    select: { id: true, firstName: true, lastName: true, email: true },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });
  const result = await addRecipients(
    id,
    students.map((s) => ({
      studentId: s.id,
      buyerId: null,
      email: s.email!,
      name: `${s.firstName} ${s.lastName}`,
      greetingName: s.firstName,
    })),
    await skipTemplateOf(id, formData),
  );
  refresh(id);
  return addedMessage(result);
}

export async function addBuyerRecipients(id: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const buyers = await db.buyer.findMany({
    where: buyerFilter(formData),
    select: { id: true, name: true, email: true, email2: true },
    orderBy: { name: "asc" },
  });
  const result = await addRecipients(
    id,
    buyers.map((b) => ({
      studentId: null,
      buyerId: b.id,
      email: (b.email ?? b.email2)!,
      name: b.name,
      // Contact names are often written surname first ("Παπανδρέου Θεοδώρα") or are a company,
      // so lists greet buyers with a plain "Καλησπέρα σας,"
      greetingName: null,
    })),
    await skipTemplateOf(id, formData),
  );
  refresh(id);
  return addedMessage(result);
}

export async function addLeadRecipients(id: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const leads = await db.lead.findMany({
    where: leadFilter(formData),
    select: { id: true, name: true, email: true },
    orderBy: { createdAt: "asc" },
  });
  const result = await addRecipients(
    id,
    leads.map((l) => ({
      studentId: null,
      buyerId: null,
      leadId: l.id,
      email: l.email!,
      name: l.name ?? l.email!,
      // Mostly just an address; a name from an email header isn't reliable enough to greet with
      greetingName: null,
    })),
    await skipTemplateOf(id, formData),
  );
  refresh(id);
  return addedMessage(result);
}

export async function removeRecipient(recipientId: string) {
  await requireUser();
  const r = await db.campaignRecipient.delete({ where: { id: recipientId, status: { in: ["PENDING", "FAILED", "SKIPPED"] } } });
  refresh(r.campaignId);
}

export async function removePendingRecipients(campaignId: string) {
  await requireUser();
  await db.campaignRecipient.deleteMany({ where: { campaignId, status: "PENDING" } });
  refresh(campaignId);
}

export async function retryFailed(campaignId: string) {
  await requireUser();
  await db.campaignRecipient.updateMany({ where: { campaignId, status: "FAILED" }, data: { status: "PENDING", error: null } });
  refresh(campaignId);
}

// A send interrupted half-way (closed tab, timeout): staff check the Sent folder and decide
export async function resolveStuck(recipientId: string, sent: boolean) {
  await requireUser();
  const r = await db.campaignRecipient.update({
    where: { id: recipientId, status: "SENDING" },
    data: sent ? { status: "SENT", sentAt: new Date() } : { status: "PENDING" },
  });
  refresh(r.campaignId);
}

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------

export type BatchResult = {
  sent: number;
  failed: number;
  skipped: number;
  // Still waiting in the list, and still allowed today, after this batch
  pending: number;
  remaining: number;
  error?: string;
};

// Sends the next few waiting recipients (at most BATCH_SIZE, and never past the daily limit).
// The page calls it again and again, so a long list never runs into a server timeout.
export async function sendCampaignBatch(campaignId: string, max: number): Promise<BatchResult> {
  const user = await requireUser();
  const counts = { sent: 0, failed: 0, skipped: 0 };
  let error: string | undefined;

  const campaign = await db.campaign.findUniqueOrThrow({ where: { id: campaignId } });
  const blanks = campaignBlanks(campaign);
  const quota = await dailyQuota();
  const take = Math.max(0, Math.min(Math.floor(max), BATCH_SIZE, quota.remaining));

  if (!getMailConfig()?.sendEnabled) {
    error = "Η αποστολή είναι απενεργοποιημένη (MAIL_SEND_ENABLED=false).";
  } else if (blanks.length) {
    error = `Συμπληρώστε πρώτα: ${blanks.map((b) => `{{${b}}}`).join(", ")}.`;
  } else if (quota.remaining === 0) {
    error = `Έφτασε το όριο των ${quota.limit} email τις τελευταίες 24 ώρες. Συνεχίστε αργότερα.`;
  } else if (take > 0) {
    const batch = await db.campaignRecipient.findMany({
      where: { campaignId, status: "PENDING" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take,
    });
    const optedOut = new Set(
      (await db.emailOptOut.findMany({ where: { email: { in: batch.map((r) => r.email) } } })).map((o) => o.email),
    );
    const images =
      campaign.html && campaign.template
        ? (await db.templateImage.findMany({ where: { templateKey: campaign.template } })).filter((i) =>
            referencedCids(campaign.html!).has(i.cid),
          )
        : [];

    for (const r of batch) {
      if (optedOut.has(r.email)) {
        await db.campaignRecipient.update({ where: { id: r.id }, data: { status: "SKIPPED" } });
        counts.skipped++;
        continue;
      }
      // Claim the recipient first, so a second open tab can't send to them too
      const claimed = await db.campaignRecipient.updateMany({ where: { id: r.id, status: "PENDING" }, data: { status: "SENDING" } });
      if (claimed.count === 0) continue;

      const email = personalise(campaign, r.greetingName);
      try {
        const sentMessageId = await sendEmail({
          to: r.email,
          subject: email.subject,
          text: email.text,
          html: email.html,
          inlineImages: images,
          inReplyTo: null,
          references: null,
          unsubscribe: true,
        });
        const now = new Date();
        await db.$transaction([
          // Kept in the contact's history; the design itself is on the list's page
          db.outgoingEmail.create({
            data: {
              campaignId,
              studentId: r.studentId,
              buyerId: r.buyerId,
              leadId: r.leadId,
              toEmail: r.email,
              subject: email.subject,
              body: email.text,
              template: campaign.template,
              status: "SENT",
              sentAt: now,
              sentBy: user.name,
              sentMessageId,
            },
          }),
          db.campaignRecipient.update({ where: { id: r.id }, data: { status: "SENT", sentAt: now, error: null } }),
          // A mailing-list contact that got an email is no longer waiting in the queue
          db.lead.updateMany({ where: { id: r.leadId ?? "", status: "NEW" }, data: { status: "CONTACTED" } }),
        ]);
        counts.sent++;
      } catch (err) {
        if (err instanceof SendError && err.recipientRejected) {
          await db.campaignRecipient.update({ where: { id: r.id }, data: { status: "FAILED", error: err.message } });
          counts.failed++;
          continue;
        }
        // Login, connection or quota problem: nothing more will go through, stop here
        await db.campaignRecipient.update({ where: { id: r.id }, data: { status: "PENDING" } });
        if (!(err instanceof UserError)) throw err;
        error = err.message;
        break;
      }
    }
  }

  const [pending, after] = await Promise.all([
    db.campaignRecipient.count({ where: { campaignId, status: "PENDING" } }),
    dailyQuota(),
  ]);
  refresh(campaignId);
  return { ...counts, pending, remaining: after.remaining, error };
}

// ---------------------------------------------------------------------------
// Opt-out (from a student's or buyer's page)
// ---------------------------------------------------------------------------

export async function setEmailOptOut(email: string, optOut: boolean, contactPath: string) {
  const user = await requireUser();
  const address = normaliseEmail(email);
  if (optOut) {
    await db.$transaction([
      db.emailOptOut.upsert({ where: { email: address }, create: { email: address, createdBy: user.name }, update: {} }),
      db.campaignRecipient.updateMany({ where: { email: address, status: "PENDING" }, data: { status: "SKIPPED" } }),
    ]);
  } else {
    await db.emailOptOut.deleteMany({ where: { email: address } });
  }
  revalidatePath(contactPath);
  refresh();
}
