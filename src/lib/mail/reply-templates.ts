// Loads the studio's reply templates and turns one into a draft for a message: fills the
// greeting, signature and order details. Takes the Prisma client as a parameter (no server-only
// import) so mail sync and scripts can use it too.

import type { PrismaClient, ReplyTemplate } from "@/generated/prisma/client";
import { PREVIEW_BASE, escapeHtml } from "@/lib/mail/html";
import { DEFAULT_TEMPLATES, SIGNATURE, type Keyword } from "@/lib/mail/default-templates";
import type { ScorableTemplate } from "@/lib/mail/suggest";
import { formatDate, formatMoney } from "@/lib/format";

type Client = Pick<PrismaClient, "replyTemplate" | "order">;

// Adds any default template whose key isn't in the table yet (first run, or a new default).
// Templates edited or switched off in the CRM are left alone.
export async function ensureDefaultTemplates(client: Client): Promise<void> {
  const existing = new Set((await client.replyTemplate.findMany({ select: { key: true } })).map((t) => t.key));
  const missing = DEFAULT_TEMPLATES.filter((t) => !existing.has(t.key));
  if (missing.length === 0) return;
  await client.replyTemplate.createMany({
    data: missing.map((t) => ({
      key: t.key,
      name: t.name,
      group: t.group,
      subject: t.subject,
      body: t.body,
      keywords: t.keywords,
      audience: t.audience,
      needsAttachment: t.needsAttachment ?? false,
      autoDraft: t.autoDraft ?? true,
      sortOrder: DEFAULT_TEMPLATES.indexOf(t),
    })),
    skipDuplicates: true,
  });
}

// Without the html (60-90KB each): scoring and lists don't need it
export type TemplateInfo = Omit<ReplyTemplate, "html"> & { hasHtml: boolean };

export async function loadTemplates(client: Client, opts: { activeOnly?: boolean } = {}): Promise<TemplateInfo[]> {
  await ensureDefaultTemplates(client);
  const [templates, withHtml] = await Promise.all([
    client.replyTemplate.findMany({
      where: opts.activeOnly === false ? {} : { active: true },
      omit: { html: true },
      orderBy: [{ group: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    }),
    client.replyTemplate.findMany({ where: { html: { not: null } }, select: { key: true } }),
  ]);
  const hasHtml = new Set(withHtml.map((t) => t.key));
  return templates.map((t) => ({ ...t, hasHtml: hasHtml.has(t.key) }));
}

export function toScorable(t: Omit<ReplyTemplate, "html">): ScorableTemplate {
  return { key: t.key, name: t.name, keywords: t.keywords as Keyword[], audience: t.audience, autoDraft: t.autoDraft };
}

// "Μαρία Παπαδοπούλου" -> "Μαρία"; ignores things that look like addresses or company names
export function greetingName(fromName: string | null): string | null {
  const first = fromName?.trim().split(/\s+/)[0];
  if (!first || first.includes("@") || !/^\p{L}[\p{L}'-]{1,}$/u.test(first)) return null;
  return first;
}

export const PLACEHOLDER = /\{\{\s*([^}]+?)\s*\}\}/g;

export function unfilledPlaceholders(text: string): string[] {
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1]))];
}

// Templates whose email says the offer/order sheet is attached, so the order's PDF goes with them.
// (The invoice template also mentions an attachment, but that is the official invoice from accounting.)
export const ORDER_SHEET_TEMPLATES = new Set(["quote_retail", "quote_wholesale", "order_confirmation", "order_returning_partner"]);

// The order a reply is about: the one given, else an order number written in the email, else the sender's latest order
async function findOrder(client: Client, buyerId: string | null, text: string, orderId?: string | null) {
  const numbers = [...new Set(text.match(/\b\d{6}\b/g) ?? [])];
  const include = { items: true, payments: true } as const;
  if (orderId) return client.order.findUnique({ where: { id: orderId }, include });
  if (numbers.length) {
    const byNumber = await client.order.findFirst({
      where: { number: { in: numbers }, ...(buyerId ? { buyerId } : {}) },
      include,
    });
    if (byNumber) return byNumber;
  }
  if (!buyerId) return null;
  return client.order.findFirst({
    where: { buyerId, status: { not: "CANCELLED" } },
    orderBy: { orderDate: "desc" },
    include,
  });
}

export type BuiltDraft = {
  subject: string;
  body: string;
  html: string | null;
  orderNumber: string | null;
  // The order whose PDF should go with the email (order-sheet templates only)
  attachOrderId: string | null;
  missing: string[];
};

// Greeting and signature, used by every reply
export function basicValues(fromName: string | null): Record<string, string> {
  const name = greetingName(fromName);
  return { χαιρετισμός: `Καλησπέρα σας${name ? ` ${name}` : ""},`, υπογραφή: SIGNATURE };
}

// Unknown placeholders are left as {{...}} so they show up (and block sending)
export function fillPlaceholders(text: string, values: Record<string, string>): string {
  return text.replace(PLACEHOLDER, (whole, key: string) => values[key] ?? whole);
}

export function escapeValues(values: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).map(([k, v]) => [k, escapeHtml(v).replace(/\n/g, "<br>")]));
}

// Replies keep the customer's subject so the email stays in the same conversation
export function replySubject(original: string | null): string | null {
  const s = original?.trim();
  return s ? (/^re:/i.test(s) ? s : `Re: ${s}`) : null;
}

export async function buildDraft(
  client: Client,
  template: Omit<ReplyTemplate, "html">,
  message: { fromName: string | null; subject: string | null; bodyText: string | null; buyerId: string | null; orderId?: string | null },
): Promise<BuiltDraft> {
  const values = basicValues(message.fromName);
  let attachOrderId: string | null = null;

  if (template.group === "ORDERS") {
    const order = await findOrder(client, message.buyerId, `${message.subject ?? ""}\n${message.bodyText ?? ""}`, message.orderId);
    if (order) {
      // Only the sender's own order: a number quoted by an unknown sender must not send someone else's sheet
      const theirs = message.orderId === order.id || (message.buyerId !== null && order.buyerId === message.buyerId);
      if (ORDER_SHEET_TEMPLATES.has(template.key) && theirs) attachOrderId = order.id;
      const paid = order.payments.reduce((sum, p) => sum + Number(p.amount), 0);
      const deposit = order.depositAmount !== null ? Number(order.depositAmount) : null;
      const set = (key: string, value: string | null | undefined) => {
        if (value) values[key] = value;
      };
      set("αριθμός_παραγγελίας", order.number);
      set("σύνολο", formatMoney(order.total));
      set("προκαταβολή", deposit !== null ? formatMoney(deposit) : paid > 0 ? formatMoney(paid) : null);
      set("υπόλοιπο", formatMoney(Number(order.total) - paid));
      set("τεμάχια", String(order.items.reduce((sum, i) => sum + i.quantity, 0)));
      set("παράδοση", order.deliveryDate ? formatDate(order.deliveryDate) : order.deliveryTerms);
      set("αριθμός_τιμολογίου", order.invoiceNumber);
      set("μαρκ", order.myDataMark);
    }
  }

  const subject = replySubject(message.subject) ?? fillPlaceholders(template.subject, values);
  const body = fillPlaceholders(template.body, values);
  const source = (await client.replyTemplate.findUnique({ where: { key: template.key }, select: { html: true } }))?.html;
  const html = source ? fillPlaceholders(source, escapeValues(values)) : null;
  return {
    subject,
    body,
    html,
    orderNumber: values["αριθμός_παραγγελίας"] ?? null,
    attachOrderId,
    missing: unfilledPlaceholders(`${subject}\n${html ?? body}`),
  };
}

// The html as the CRM shows it: images from /api/template-images, links open in a new tab
export async function previewHtml(client: Pick<PrismaClient, "templateImage">, templateKey: string, html: string): Promise<string> {
  const images = await client.templateImage.findMany({ where: { templateKey }, select: { id: true, cid: true } });
  let out = html;
  for (const image of images) out = out.split(`cid:${image.cid}`).join(`/api/template-images/${image.id}`);
  return out.replace(/<head([^>]*)>/i, `<head$1>${PREVIEW_BASE}`);
}
