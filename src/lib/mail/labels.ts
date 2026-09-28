import type { Prisma } from "@/generated/prisma/client";
import type { SenderType, TemplateGroup } from "@/generated/prisma/enums";
import type { Category } from "@/lib/mail/classify";

export const CATEGORY_LABELS: Record<Category, string> = {
  SCHEDULE: "Πρόγραμμα",
  CLASS_INFO: "Πληροφορίες μαθημάτων",
  PRICES: "Τιμές",
  WHEEL: "Τροχός",
  CHILDREN: "Παιδικό",
  TRIAL_REQUEST: "Δοκιμαστικό",
  PRODUCT_INQUIRY: "Προϊόντα",
  ORDER: "Παραγγελία",
  COLLABORATION: "Συνεργασία",
};

export const ALL_CATEGORIES = Object.keys(CATEGORY_LABELS) as Category[];

// Order = order in the filter and the "change sender" menu
export const SENDER_TYPE_LABELS: Record<SenderType, string> = {
  STUDENT: "Μαθητής",
  POSSIBLE_STUDENT: "Πιθανός μαθητής",
  BUYER: "Αγοραστής",
  POSSIBLE_BUYER: "Πιθανός αγοραστής",
  ACCOUNTING: "Λογιστήριο",
  SUPPLIER: "Προμηθευτής",
  POSSIBLE_SPAM: "Πιθανό σπαμ",
  SPAM: "Σπαμ",
};

export const SENDER_TYPE_TONES = {
  STUDENT: "green",
  POSSIBLE_STUDENT: "amber",
  BUYER: "blue",
  POSSIBLE_BUYER: "amber",
  ACCOUNTING: "gray",
  SUPPLIER: "gray",
  POSSIBLE_SPAM: "red",
  SPAM: "red",
} as const satisfies Record<SenderType, string>;

export const ALL_SENDER_TYPES = Object.keys(SENDER_TYPE_LABELS) as SenderType[];

// Studio mail that still needs an answer (spam and possible spam never do)
export const AWAITING_REPLY: Prisma.MessageWhereInput = {
  isStudio: true,
  status: { in: ["NEW", "DRAFTED"] },
  OR: [{ senderType: null }, { senderType: { notIn: ["SPAM", "POSSIBLE_SPAM"] } }],
};

export const TEMPLATE_GROUP_LABELS: Record<TemplateGroup, string> = {
  STUDIO: "Μαθήματα, σεμινάρια, εργαστήριο",
  SALES: "Πωλήσεις & κατάλογοι",
  ORDERS: "Προσφορές, παραγγελίες, τιμολόγια",
};

export const MESSAGE_STATUS_LABELS = {
  NEW: "Νέο",
  DRAFTED: "Έτοιμη απάντηση",
  REPLIED: "Απαντήθηκε",
  IGNORED: "Αγνοήθηκε",
} as const;
