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

export const MESSAGE_STATUS_LABELS = {
  NEW: "Νέο",
  DRAFTED: "Έτοιμη απάντηση",
  REPLIED: "Απαντήθηκε",
  IGNORED: "Αγνοήθηκε",
} as const;
