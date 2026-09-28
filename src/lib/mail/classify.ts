// Rule-based email classifier (Greek + English). Pure function, no I/O, so it can be
// unit-tested and later swapped for an AI classifier without touching the rest.

import type { LeadType, SenderType } from "@/generated/prisma/enums";

export type Category =
  | "SCHEDULE"
  | "CLASS_INFO"
  | "PRICES"
  | "WHEEL"
  | "CHILDREN"
  | "TRIAL_REQUEST"
  | "PRODUCT_INQUIRY"
  | "ORDER"
  | "COLLABORATION";

export type ClassifyInput = {
  subject: string;
  text: string;
  fromEmail: string | null;
  // Newsletter / mailing list / no-reply sender
  isBulk: boolean;
  // Sender is already a student (active/inactive), interested student, buyer or lead in the CRM
  knownContact: "student" | "interested" | "buyer" | "lead" | null;
  leadType?: LeadType | null;
  // Reply to an email the CRM sent
  knownThread: boolean;
  // Sender type set by hand for this address (SenderRule)
  senderRule?: SenderType | null;
};

export type ClassifyResult = {
  isStudio: boolean;
  senderType: SenderType | null;
  categories: Category[];
  reasons: string[];
  score: number;
};

// Lowercase, strip accents, final sigma -> sigma, so "Μαθήματα", "ΜΑΘΗΜΑΤΑ", "μαθηματα" all match
export function normalize(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/ς/g, "σ");
}

// Terms are word *beginnings* (stems), matched after normalize(), to cover Greek inflection:
// "μαθημα" matches μάθημα, μαθήματα, μαθημάτων.
type Rule = { stems: string[]; weight: number; label: string };

// Evidence that the email is about the studio at all
const STUDIO_TERMS: Rule[] = [
  { stems: ["xenaki", "ξενακη", "ceramicdesign"], weight: 5, label: "όνομα εργαστηρίου" },
  { stems: ["πηλοπλαστ", "κεραμικ", "ceramic", "pottery"], weight: 3, label: "κεραμική/πηλοπλαστική" },
  { stems: ["τροχο", "τροχου", "wheel throwing"], weight: 3, label: "τροχός" },
  { stems: ["πηλο", "πηλου", "clay", "υαλωμ", "γυαλωμ", "glaze"], weight: 2, label: "πηλός/υαλώματα" },
  { stems: ["εργαστηρι", "studio", "atelier"], weight: 2, label: "εργαστήριο" },
];

// Strong signs of personal/medical/other mail (the owner's lab results etc.)
const NEGATIVE_TERMS: Rule[] = [
  {
    stems: ["αιματολογ", "εξετασ", "μικροβιολογ", "βιοχημικ", "ιατρ", "γιατρ", "κλινικ", "διαγνωστικ", "νοσοκομει", "συνταγογραφ", "φαρμακει"],
    weight: -6,
    label: "ιατρικό/προσωπικό",
  },
  { stems: ["λογαριασμοσ ρευματοσ", "λογαριασμοσ νερου", "εφορια", "taxisnet", "e-εφκα", "τραπεζα", "κωδικοσ επαληθευσησ", "verification code", "password reset"], weight: -6, label: "λογαριασμοί/τράπεζα/κωδικοί" },
];

// Λογιστήριο: tax office, accountant, invoicing (the studio's ΟΙΚΟΝΟΜΙΚΑ / ΛΟΓΙΣΤΗΡΙΟ rules).
// Checked on the subject and sender address only, so a customer mentioning an invoice isn't caught.
const ACCOUNTING_STEMS = ["τιμολογ", "παραστατικ", "φπα", "ααδε", "gsis", "myoffice", "my office", "mydata", "εξωδικαστικ", "λογιστ", "invoice"];

// Subject words of promotional mail (the studio's SPAM RULES); bulk senders count too
const SPAM_STEMS = ["unsubscribe", "promotion", "giveaway", "winner", "κερδισατε", "κερδισε", "προσφορα περιορισμενου χρονου", "undelivered mail"];

const LESSON_CATEGORIES: Category[] = ["SCHEDULE", "CLASS_INFO", "PRICES", "WHEEL", "CHILDREN", "TRIAL_REQUEST"];
const BUYER_CATEGORIES: Category[] = ["PRODUCT_INQUIRY", "ORDER", "COLLABORATION"];

// What the sender is asking about
const INTENTS: { category: Category; stems: string[] }[] = [
  { category: "SCHEDULE", stems: ["προγραμμα", "ωραριο", "ποιεσ μερεσ", "τι μερεσ", "τι ωρα", "ποτε γινοντ", "ποιεσ ωρεσ", "schedule", "timetable", "what days", "what time"] },
  { category: "CLASS_INFO", stems: ["μαθημα", "τμημα", "εγγραφ", "αρχαρι", "προχωρημεν", "πληροφορι", "σεμιναρι", "workshop", "class", "lesson", "course"] },
  { category: "PRICES", stems: ["τιμη", "τιμεσ", "τιμων", "κοστ", "ποσο κανει", "ποσο κανουν", "ποσο κοστιζ", "διδακτρ", "συνδρομ", "χρεωσ", "price", "cost", "fee"] },
  { category: "WHEEL", stems: ["τροχο", "τροχου", "wheel"] },
  { category: "CHILDREN", stems: ["παιδι", "παιδικ", "παιδια", "κορη μου", "γιοσ μου", "γιο μου", "kids", "children", "child"] },
  { category: "TRIAL_REQUEST", stems: ["δοκιμαστικ", "trial"] },
  { category: "PRODUCT_INQUIRY", stems: ["κουπα", "κουπεσ", "βαζο", "μπολ", "πιατο", "πιατα", "πιατελ", "προιον", "διαθεσιμ", "eshop", "e-shop", "δωροκαρτ", "mug", "vase", "bowl", "product"] },
  { category: "ORDER", stems: ["παραγγελ", "αποστολ", "courier", "αντικαταβολ", "order", "shipping", "delivery"] },
  { category: "COLLABORATION", stems: ["συνεργασ", "χονδρικ", "b2b", "wholesale", "collaboration", "partnership"] },
];

export function matches(text: string, stem: string): boolean {
  const s = normalize(stem).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${s}`, "u").test(text);
}

// Drop quoted history ("> ..." lines, "On ... wrote:", "Στις ... έγραψε:") so our own
// earlier reply doesn't drive the classification of the customer's answer
export function stripQuoted(text: string): string {
  const lines = text.split(/\r?\n/);
  const out: string[] = [];
  for (const line of lines) {
    if (/^\s*(on .+wrote|στισ? .+εγραψε|-{2,}\s*original message|απο:\s|from:\s.+@)/i.test(normalize(line))) break;
    if (/^\s*>/.test(line)) continue;
    out.push(line);
  }
  return out.join("\n");
}

const STUDIO_THRESHOLD = 3;

export function classify(input: ClassifyInput): ClassifyResult {
  const text = normalize(`${input.subject}\n${stripQuoted(input.text)}`);
  const reasons: string[] = [];
  let score = 0;

  for (const rule of [...STUDIO_TERMS, ...NEGATIVE_TERMS]) {
    const hit = rule.stems.find((s) => matches(text, s));
    if (hit) {
      score += rule.weight;
      reasons.push(`${rule.weight > 0 ? "+" : ""}${rule.weight} ${rule.label} («${hit}»)`);
    }
  }

  const categories = INTENTS.filter((i) => i.stems.some((s) => matches(text, s))).map((i) => i.category);
  // Each distinct intent adds a little, capped so a long email can't talk itself into "studio"
  const intentPoints = Math.min(categories.length, 3);
  if (intentPoints > 0) {
    score += intentPoints;
    reasons.push(`+${intentPoints} θέματα: ${categories.join(", ")}`);
  }

  const header = normalize(`${input.subject}\n${input.fromEmail ?? ""}`);
  const accountingHit = ACCOUNTING_STEMS.find((s) => matches(header, s));
  const spamHit = SPAM_STEMS.find((s) => matches(header, s));

  let isStudio: boolean;
  if (input.senderRule === "SPAM") {
    isStudio = false;
    reasons.unshift("αποστολέας χαρακτηρισμένος ως σπαμ");
  } else if (input.senderRule) {
    isStudio = true;
    reasons.unshift("αποστολέας χαρακτηρισμένος χειροκίνητα");
  } else if (input.knownThread) {
    isStudio = true;
    reasons.unshift("απάντηση σε email του εργαστηρίου");
  } else if (input.knownContact) {
    isStudio = true;
    const who = { student: "μαθητής", interested: "ενδιαφερόμενος μαθητής", buyer: "αγοραστής", lead: "ενδιαφερόμενος" }[
      input.knownContact
    ];
    reasons.unshift(`γνωστός ${who}`);
  } else if (accountingHit) {
    isStudio = true;
    reasons.unshift(`λογιστήριο («${accountingHit}»)`);
  } else if (input.isBulk) {
    isStudio = false;
    reasons.unshift("μαζική αποστολή / newsletter");
  } else {
    isStudio = score >= STUDIO_THRESHOLD;
  }

  const kept = isStudio ? categories : [];
  const senderType = senderTypeFor(input, kept, { accounting: Boolean(accountingHit), spam: Boolean(spamHit) });
  return { isStudio, senderType, categories: kept, reasons, score };
}

// ΤΑΥΤΟΤΗΤΑ ΑΠΟΣΤΟΛΕΑ: a hand-set type wins, then a match in the CRM's students/buyers,
// then keywords. Only matched contacts are STUDENT / BUYER; everyone else is a "possible" type.
function senderTypeFor(
  input: ClassifyInput,
  categories: Category[],
  hits: { accounting: boolean; spam: boolean },
): SenderType | null {
  if (input.senderRule) return input.senderRule;
  if (input.knownContact === "student") return "STUDENT";
  if (input.knownContact === "interested") return "POSSIBLE_STUDENT";
  if (input.knownContact === "buyer") return "BUYER";
  if (input.knownContact === "lead" && input.leadType === "POSSIBLE_STUDENT") return "POSSIBLE_STUDENT";
  if (input.knownContact === "lead" && (input.leadType === "POSSIBLE_BUYER" || input.leadType === "COLLABORATOR")) {
    return "POSSIBLE_BUYER";
  }
  if (hits.accounting) return "ACCOUNTING";
  if (input.isBulk || hits.spam) return "POSSIBLE_SPAM";

  // The subject says best what the email is about ("Παραγγελία 252845" often mentions lessons
  // in the signature); if it doesn't settle it, the side with more topics in the text wins
  const subject = normalize(input.subject);
  const inSubject = INTENTS.filter((i) => i.stems.some((s) => matches(subject, s))).map((i) => i.category);
  for (const cats of [inSubject, categories]) {
    const lesson = cats.filter((c) => LESSON_CATEGORIES.includes(c)).length;
    const buyer = cats.filter((c) => BUYER_CATEGORIES.includes(c)).length;
    if (lesson > buyer) return "POSSIBLE_STUDENT";
    if (buyer > lesson) return "POSSIBLE_BUYER";
  }
  return null;
}
