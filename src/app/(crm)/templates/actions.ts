"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { SenderType } from "@/generated/prisma/enums";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { UserError, type FormState } from "@/lib/forms";
import { normalize } from "@/lib/mail/classify";
import type { Keyword } from "@/lib/mail/default-templates";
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

export async function updateTemplate(key: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const text = (name: string) => String(formData.get(name) ?? "").trim();
  try {
    const name = text("name");
    const subject = text("subject");
    const body = String(formData.get("body") ?? "").replace(/\r\n/g, "\n").trim();
    if (!name || !subject || !body) throw new UserError("Όνομα, θέμα και κείμενο είναι υποχρεωτικά.");
    const keywords = parseKeywords(text("keywords"));
    const audience = formData.getAll("audience").filter((a): a is SenderType => ALL_SENDER_TYPES.includes(a as SenderType));
    await db.replyTemplate.update({
      where: { key },
      data: {
        name,
        subject,
        body,
        keywords,
        audience,
        needsAttachment: formData.get("needsAttachment") === "on",
        autoDraft: formData.get("autoDraft") === "on",
        active: formData.get("active") === "on",
      },
    });
  } catch (err) {
    if (err instanceof UserError) return { error: err.message };
    throw err;
  }
  revalidatePath("/templates");
  redirect("/templates");
}
