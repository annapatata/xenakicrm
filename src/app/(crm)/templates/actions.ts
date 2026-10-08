"use server";

import { revalidatePath } from "next/cache";
import type { SenderType } from "@/generated/prisma/enums";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { UserError, type FormState } from "@/lib/forms";
import { normalize } from "@/lib/mail/classify";
import type { Keyword } from "@/lib/mail/default-templates";
import { htmlFromEditor, htmlToText } from "@/lib/mail/html";
import { ALL_SENDER_TYPES } from "@/lib/mail/labels";

// One keyword per line: "καλούπι = 4", "καλούπι 4" or just "καλούπι" (weight 2)
function parseKeywords(text: string): Keyword[] {
  const out = new Map<string, number>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^(.+?)\s*(?:[=:]\s*|\s+)(\d+(?:[.,]\d+)?)$/);
    const term = normalize((m ? m[1] : line).trim());
    const weight = m ? Number(m[2].replace(",", ".")) : 2;
    if (!term) continue;
    if (!(weight > 0 && weight <= 10)) throw new UserError(`Το βάρος στη γραμμή «${line}» πρέπει να είναι από 1 έως 10.`);
    out.set(term, weight);
  }
  return [...out].map(([term, weight]) => ({ term, weight }));
}

// Versions kept per template
const KEEP_VERSIONS = 30;

type Content = { subject: string; body: string; html: string | null };

// Saves the template's content, keeping what it was before as a version (when it changed)
async function replaceContent(key: string, next: Content & Record<string, unknown>, userName: string) {
  const current = await db.replyTemplate.findUniqueOrThrow({ where: { key }, select: { subject: true, body: true, html: true } });
  const changed = current.subject !== next.subject || current.body !== next.body || current.html !== next.html;
  await db.$transaction([
    ...(changed ? [db.replyTemplateVersion.create({ data: { templateKey: key, ...current, replacedBy: userName } })] : []),
    db.replyTemplate.update({ where: { key }, data: next }),
  ]);
  if (changed) {
    const old = await db.replyTemplateVersion.findMany({
      where: { templateKey: key },
      orderBy: { createdAt: "desc" },
      skip: KEEP_VERSIONS,
      select: { id: true },
    });
    if (old.length) await db.replyTemplateVersion.deleteMany({ where: { id: { in: old.map((v) => v.id) } } });
  }
}

function refresh(key: string) {
  revalidatePath("/templates");
  revalidatePath(`/templates/${encodeURIComponent(key)}`);
}

export async function updateTemplate(key: string, _state: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const text = (name: string) => String(formData.get(name) ?? "").trim();
  try {
    const name = text("name");
    const subject = text("subject");
    const current = await db.replyTemplate.findUniqueOrThrow({ where: { key }, select: { html: true } });

    // Designed email: the edited html from the editor; the text version is made from it
    let html = current.html;
    let body = String(formData.get("body") ?? "").replace(/\r\n/g, "\n").trim();
    const edited = String(formData.get("html") ?? "");
    if (current.html !== null) {
      if (!edited) throw new UserError("Το email δεν φορτώθηκε σωστά. Ανανεώστε τη σελίδα και δοκιμάστε ξανά.");
      const images = await db.templateImage.findMany({ where: { templateKey: key }, select: { id: true, cid: true } });
      html = htmlFromEditor(current.html, edited, images);
      body = htmlToText(html);
    }
    if (!name || !subject || !body) throw new UserError("Όνομα, θέμα και κείμενο είναι υποχρεωτικά.");
    const keywords = parseKeywords(text("keywords"));
    const audience = formData.getAll("audience").filter((a): a is SenderType => ALL_SENDER_TYPES.includes(a as SenderType));
    await replaceContent(
      key,
      {
        name,
        subject,
        body,
        html,
        keywords,
        audience,
        needsAttachment: formData.get("needsAttachment") === "on",
        autoDraft: formData.get("autoDraft") === "on",
        active: formData.get("active") === "on",
      },
      user.name,
    );
  } catch (err) {
    if (err instanceof UserError) return { error: err.message };
    throw err;
  }
  refresh(key);
  return { ok: "Αποθηκεύτηκε." };
}

// Brings back an earlier version; the current one becomes a version itself, so this can be undone too
export async function restoreTemplateVersion(versionId: string) {
  const user = await requireUser();
  const version = await db.replyTemplateVersion.findUniqueOrThrow({ where: { id: versionId } });
  await replaceContent(version.templateKey, { subject: version.subject, body: version.body, html: version.html }, user.name);
  refresh(version.templateKey);
}
