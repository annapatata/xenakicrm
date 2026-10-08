import "server-only";

// Mailbox settings come only from .env, so switching from the test Gmail to
// info@ceramicdesign.gr is a config change, not a code change.
export type MailConfig = {
  user: string;
  password: string;
  imap: { host: string; port: number };
  smtp: { host: string; port: number };
  folder: string;
  fromName: string;
  syncDays: number;
  syncMax: number;
  sendEnabled: boolean;
  // Most emails the mailbox may send in 24 hours (mailing lists stop there; replies are counted too)
  dailyLimit: number;
};

const int = (v: string | undefined, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export function getMailConfig(): MailConfig | null {
  const user = process.env.MAIL_USER?.trim();
  // Gmail shows app passwords with spaces ("abcd efgh ..."); they work without them
  const password = process.env.MAIL_PASSWORD?.replace(/\s+/g, "");
  if (!user || !password) return null;
  return {
    user,
    password,
    imap: { host: process.env.MAIL_IMAP_HOST || "imap.gmail.com", port: int(process.env.MAIL_IMAP_PORT, 993) },
    smtp: { host: process.env.MAIL_SMTP_HOST || "smtp.gmail.com", port: int(process.env.MAIL_SMTP_PORT, 465) },
    folder: process.env.MAIL_FOLDER || "INBOX",
    fromName: process.env.MAIL_FROM_NAME || "XENAKI CERAMIC ART&DESIGN",
    syncDays: int(process.env.MAIL_SYNC_DAYS, 14),
    syncMax: int(process.env.MAIL_SYNC_MAX, 200),
    sendEnabled: process.env.MAIL_SEND_ENABLED !== "false",
    dailyLimit: int(process.env.MAIL_DAILY_LIMIT, 100),
  };
}
