import "server-only";
import { ImapFlow } from "imapflow";
import nodemailer from "nodemailer";
import { db } from "@/lib/db";
import { UserError } from "@/lib/forms";
import { getMailConfig, type MailConfig } from "@/lib/mail/config";
import { ingestEmail, parseEmailText, type IngestOutcome, type RawEmail } from "@/lib/mail/ingest";
import { loadTemplates } from "@/lib/mail/reply-templates";

// Only the start of each email is downloaded: enough for headers and text, skips big attachments
const MAX_SOURCE_BYTES = 256 * 1024;

export type SyncResult = Record<IngestOutcome, number> & { fetched: number };

function requireConfig(): MailConfig {
  const config = getMailConfig();
  if (!config) throw new UserError("Δεν έχουν οριστεί MAIL_USER και MAIL_PASSWORD στο αρχείο .env.");
  return config;
}

// A send that failed because of this one address (unknown mailbox, bad domain...): a mailing
// list marks it failed and goes on. Anything else (login, connection, quota) stops the sending.
export class SendError extends UserError {
  constructor(
    message: string,
    readonly recipientRejected: boolean,
  ) {
    super(message);
  }
}

function isRecipientRejection(err: unknown): boolean {
  const e = err as { code?: string; response?: string };
  // EENVELOPE: the server refused the recipient; 5.1.x: bad address or mailbox
  return e.code === "EENVELOPE" || /\b5\.1\.\d\b/.test(e.response ?? "");
}

function explain(err: unknown): string {
  const e = err as { authenticationFailed?: boolean; responseText?: string; response?: string; code?: string; message?: string };
  if (/\b5\.4\.5\b|quota|sending limit|limit exceeded/i.test(`${e.response} ${e.message}`)) {
    return "Ο server email σταμάτησε την αποστολή: έφτασε το όριο αποστολών της ημέρας. Συνεχίστε αύριο.";
  }
  if (e.authenticationFailed || /auth|credentials|invalid login|535/i.test(`${e.responseText} ${e.message}`)) {
    const user = process.env.MAIL_USER?.trim() || "?";
    const gmail = /gmail\.com$/i.test(user) ? " (για Gmail χρειάζεται App password)" : "";
    return `Αποτυχία σύνδεσης ως ${user}: ο server απέρριψε τον κωδικό. Ελέγξτε MAIL_PASSWORD${gmail}.`;
  }
  if (e.code === "ENOTFOUND" || e.code === "ECONNREFUSED" || e.code === "ETIMEDOUT") {
    return `Δεν ήταν δυνατή η σύνδεση με τον server (${e.code}).`;
  }
  return `Σφάλμα email: ${e.responseText || e.message || String(err)}`;
}

function imapClient(config: MailConfig) {
  return new ImapFlow({
    host: config.imap.host,
    port: config.imap.port,
    secure: true,
    auth: { user: config.user, pass: config.password },
    logger: false,
  });
}

export async function syncMailbox(): Promise<SyncResult> {
  const config = requireConfig();
  const client = imapClient(config);
  const raws: RawEmail[] = [];
  let uidValidity = BigInt(0);
  let maxUid = 0;

  try {
    await client.connect();
    const lock = await client.getMailboxLock(config.folder);
    try {
      const mailbox = client.mailbox;
      if (!mailbox) throw new Error(`Mailbox ${config.folder} not open`);
      uidValidity = mailbox.uidValidity;
      const state = await db.mailSyncState.findUnique({ where: { mailbox: config.folder } });

      // First sync (or the mailbox was rebuilt): only recent mail. Afterwards: everything new.
      const fresh = !state || state.uidValidity !== uidValidity;
      const found = fresh
        ? await client.search({ since: new Date(Date.now() - config.syncDays * 24 * 60 * 60 * 1000) }, { uid: true })
        : await client.search({ uid: `${state.lastUid + 1}:*` }, { uid: true });
      const uids = (found || [])
        .filter((u) => fresh || u > state!.lastUid)
        .sort((a, b) => a - b)
        .slice(-config.syncMax);

      if (uids.length > 0) {
        for await (const msg of client.fetch(
          uids.join(","),
          { uid: true, internalDate: true, source: { maxLength: MAX_SOURCE_BYTES } },
          { uid: true },
        )) {
          if (!msg.source) continue;
          raws.push({
            source: msg.source,
            mailbox: config.folder,
            uid: msg.uid,
            uidValidity,
            internalDate: msg.internalDate ? new Date(msg.internalDate) : null,
          });
          maxUid = Math.max(maxUid, msg.uid);
        }
      }
      maxUid = Math.max(maxUid, fresh ? 0 : state!.lastUid);
    } finally {
      lock.release();
    }
    await client.logout();
  } catch (err) {
    await db.mailSyncState.updateMany({ where: { mailbox: config.folder }, data: { lastError: explain(err) } });
    throw new UserError(explain(err));
  }

  // Process after the IMAP connection is closed (DB work doesn't hold the mailbox open)
  const templates = await loadTemplates(db);
  const result: SyncResult = { fetched: raws.length, duplicate: 0, "own-reply": 0, studio: 0, personal: 0 };
  for (const raw of raws) {
    result[await ingestEmail(db, raw, { templates })]++;
  }

  await db.mailSyncState.upsert({
    where: { mailbox: config.folder },
    update: { uidValidity, lastUid: maxUid, lastSyncAt: new Date(), lastError: null },
    create: { mailbox: config.folder, uidValidity, lastUid: maxUid, lastSyncAt: new Date() },
  });
  return result;
}

// Fetch the text of one email again (its body is not stored while it is classified as personal)
export async function refetchText(mailbox: string, uid: number, expectedMessageId: string): Promise<string | null> {
  const config = requireConfig();
  const client = imapClient(config);
  try {
    await client.connect();
    const lock = await client.getMailboxLock(mailbox);
    try {
      const msg = await client.fetchOne(String(uid), { source: { maxLength: MAX_SOURCE_BYTES } }, { uid: true });
      if (!msg || !msg.source) return null;
      const { messageId, text } = await parseEmailText(msg.source);
      // UIDs can change if the mailbox is rebuilt; make sure it is the same email
      if (messageId && messageId !== expectedMessageId) return null;
      return text;
    } finally {
      lock.release();
      await client.logout();
    }
  } catch (err) {
    throw new UserError(explain(err));
  }
}

export async function sendEmail(opts: {
  to: string;
  subject: string;
  text: string;
  // The designed email; images in it are cid: references to `inlineImages`
  html?: string | null;
  inlineImages?: { cid: string; fileName: string; contentType: string; data: Uint8Array }[];
  // Regular attachments (the order's PDF)
  attachments?: { fileName: string; contentType: string; data: Uint8Array }[];
  inReplyTo: string | null;
  references: string | null;
  // Mailing-list email: adds the List-Unsubscribe header (a reply to the studio asking to be removed)
  unsubscribe?: boolean;
}): Promise<string> {
  const config = requireConfig();
  if (!config.sendEnabled) throw new UserError("Η αποστολή είναι απενεργοποιημένη (MAIL_SEND_ENABLED=false).");
  const transport = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    auth: { user: config.user, pass: config.password },
  });
  try {
    const info = await transport.sendMail({
      from: { name: config.fromName, address: config.user },
      to: opts.to,
      subject: opts.subject,
      text: opts.text,
      html: opts.html ?? undefined,
      attachments: [
        ...(opts.inlineImages ?? []).map((i) => ({
          cid: i.cid,
          filename: i.fileName,
          contentType: i.contentType,
          content: Buffer.from(i.data),
          contentDisposition: "inline" as const,
        })),
        ...(opts.attachments ?? []).map((a) => ({
          filename: a.fileName,
          contentType: a.contentType,
          content: Buffer.from(a.data),
        })),
      ],
      // Keeps the reply in the customer's conversation thread
      inReplyTo: opts.inReplyTo ?? undefined,
      references: opts.references ?? undefined,
      list: opts.unsubscribe
        ? { unsubscribe: { url: `mailto:${config.user}?subject=unsubscribe`, comment: "Unsubscribe" } }
        : undefined,
    });
    return info.messageId;
  } catch (err) {
    throw new SendError(explain(err), isRecipientRejection(err));
  }
}
