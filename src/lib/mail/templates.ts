// Reply templates, built from live CRM data so prices and schedule are always current.
// Wording follows the studio's standard info text (schedule.md).

import type { Category } from "@/lib/mail/classify";
import { DAY_NAMES, formatTimeRange } from "@/lib/schedule";

export type TemplateCourse = {
  code: string;
  name: string;
  kind: string;
  durationMin: number;
  monthlyPrice: number | null;
  perLessonPrice: number | null;
  includes: string[];
  notes: string | null;
};

export type TemplateSession = {
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
  courseName: string;
  courseKind: string;
  label: string | null;
  parentIndex: number | null;
};

export type TemplateData = {
  courses: TemplateCourse[];
  sessions: TemplateSession[];
  registrationFee: { adult: number; child: number };
  multiClassDiscount: number;
  forms: { adult: string; child: string };
  contact: { name: string; phone: string; area: string };
};

// Categories answered with the info template; others (products, orders, collaborations) are handled by hand
export const INFO_CATEGORIES: Category[] = ["SCHEDULE", "CLASS_INFO", "PRICES", "WHEEL", "CHILDREN", "TRIAL_REQUEST"];

export function wantsInfoReply(categories: Category[]): boolean {
  return categories.some((c) => INFO_CATEGORIES.includes(c));
}

function hours(min: number): string {
  const h = min / 60;
  const text = Number.isInteger(h) ? String(h) : h.toFixed(1).replace(".", ",");
  return `${text} ${h === 1 ? "ώρα" : h < 2 ? "ώρα" : "ώρες"}`;
}

const euro = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(2).replace(".", ",")}€`;

// "Μαρία Παπαδοπούλου" -> "Μαρία"; ignores things that look like addresses or company names
export function greetingName(fromName: string | null): string | null {
  const first = fromName?.trim().split(/\s+/)[0];
  if (!first || first.includes("@") || !/^\p{L}[\p{L}'-]{1,}$/u.test(first)) return null;
  return first;
}

function openingLine(categories: Category[]): string {
  if (categories.includes("TRIAL_REQUEST")) {
    return "Με χαρά να κανονίσουμε ένα δωρεάν δοκιμαστικό μάθημα πηλοπλαστικής. Πείτε μας ποια ημέρα και ώρα από το παρακάτω πρόγραμμα σας εξυπηρετεί.";
  }
  if (categories.includes("CHILDREN")) {
    return "Σας στέλνουμε πληροφορίες για τα τμήματά μας, μαζί με το παιδικό τμήμα του Σαββάτου (γονέας–παιδί).";
  }
  if (categories.includes("PRICES")) return "Παρακάτω θα βρείτε τα τμήματα, τις τιμές και το εβδομαδιαίο πρόγραμμα.";
  if (categories.includes("SCHEDULE")) return "Παρακάτω θα βρείτε το εβδομαδιαίο πρόγραμμα των μαθημάτων μαζί με τις τιμές.";
  return "Σας στέλνουμε πληροφορίες για τα μαθήματα του εργαστηρίου.";
}

export function buildInfoReply(
  data: TemplateData,
  opts: { categories: Category[]; fromName: string | null; subject: string | null },
): { subject: string; body: string } {
  const name = greetingName(opts.fromName);
  const lines: string[] = [];
  const push = (...l: string[]) => lines.push(...l);

  push(`Καλησπέρα σας${name ? ` ${name}` : ""},`, "");
  push(`Ευχαριστούμε για το ενδιαφέρον σας για το ${data.contact.name} Studio. ${openingLine(opts.categories)}`, "");
  push(
    "Το εργαστήριο είναι ένας χώρος πειραματισμού και μελέτης των δυνατοτήτων του πηλού. Στο ίδιο πλαίσιο βασίζεται και η διδασκαλία, δίνοντας έμφαση στον πειραματισμό, την αναζήτηση και το προσωπικό ύφος του μαθητή.",
    "",
  );

  push("ΤΜΗΜΑΤΑ ΜΑΘΗΜΑΤΩΝ (μία φορά την εβδομάδα)");
  for (const c of data.courses) {
    const price =
      c.kind === "TRIAL"
        ? "Δωρεάν"
        : [c.monthlyPrice !== null && `${euro(c.monthlyPrice)}/μήνα`, c.perLessonPrice !== null && `${euro(c.perLessonPrice)}/μάθημα`]
            .filter(Boolean)
            .join(" ή ");
    push(`• ${c.name}: ${hours(c.durationMin)} | ${price}${c.notes && c.kind === "WHEEL" ? ` (${c.notes.replace(/\.$/, "")})` : ""}`);
    for (const inc of c.includes) push(`    - ${inc}`);
  }
  push("Οι τιμές είναι χωρίς ΦΠΑ.");
  push(`Ετήσια εγγραφή: ενήλικες ${euro(data.registrationFee.adult)}, παιδικό τμήμα ${euro(data.registrationFee.child)}.`);
  if (data.multiClassDiscount > 0) {
    push(`Για συμμετοχή σε περισσότερα από ένα τμήματα υπάρχει έκπτωση ${data.multiClassDiscount}% (για μαθητές με μηνιαία συνδρομή).`);
  }
  push("");

  push("ΕΒΔΟΜΑΔΙΑΙΟ ΠΡΟΓΡΑΜΜΑ");
  const days = [...new Set(data.sessions.map((s) => s.dayOfWeek))].sort();
  for (const day of days) {
    push(DAY_NAMES[day]);
    data.sessions.forEach((s, i) => {
      if (s.dayOfWeek !== day || s.parentIndex !== null) return;
      const wheels = data.sessions.filter((w) => w.parentIndex === i);
      const wheelText = wheels.length
        ? ` — ${wheels[0].courseName}: ${wheels.map((w) => formatTimeRange(w.startMinute, w.endMinute)).join(" ή ")}`
        : "";
      push(`    ${formatTimeRange(s.startMinute, s.endMinute)} ${s.courseName}${wheelText}`);
    });
  }
  push("");

  push(
    "ΑΝΑΠΛΗΡΩΣΕΙΣ",
    "Σε περίπτωση που δεν μπορέσετε να παρακολουθήσετε το μάθημά σας, υπάρχει η δυνατότητα αναπλήρωσης εφόσον μας ειδοποιήσετε εγκαίρως. Η αναπλήρωση ισχύει μέσα στον τρέχοντα μήνα, σε συγκεκριμένη μέρα και ώρα, σε άλλο τμήμα.",
    "",
    "ΓΕΝΙΚΕΣ ΠΛΗΡΟΦΟΡΙΕΣ",
    "Η ετήσια εγγραφή περιλαμβάνει τις αμοιβές δασκάλων και βοηθητικού προσωπικού, πηλό, χρώματα, υαλώματα, λοιπά υλικά και τα έξοδα ρεύματος του φούρνου. Κάθε μήνα δίνεται δωρεάν συγκεκριμένη ποσότητα ανακυκλωμένου πηλού.",
    "",
    "ΔΩΡΕΑΝ ΔΟΚΙΜΑΣΤΙΚΟ ΜΑΘΗΜΑ",
    "Το δωρεάν δοκιμαστικό αφορά νέους ενδιαφερόμενους, ώστε να μας γνωρίσετε και να αποφασίσετε αν θέλετε να παρακολουθήσετε το πρόγραμμα (μόνο για πηλοπλαστική). Ενημερώστε μας εγκαίρως για να ορίσουμε ημερομηνία και ώρα.",
    "",
  );

  const childFirst = opts.categories.includes("CHILDREN");
  push("ΦΟΡΜΑ ΕΓΓΡΑΦΗΣ");
  if (childFirst && data.forms.child) push(`Παιδικό τμήμα: ${data.forms.child}`);
  if (data.forms.adult) push(`Ενήλικες: ${data.forms.adult}`);
  if (!childFirst && data.forms.child) push(`Παιδικό τμήμα: ${data.forms.child}`);
  push("");

  push(`Για οποιαδήποτε άλλη διευκρίνιση είμαστε στη διάθεσή σας στο ${data.contact.phone}.`);
  push("Θα είναι χαρά μας να γνωριστούμε από κοντά!", "");
  push(data.contact.name, data.contact.area);

  const subject = opts.subject?.trim() ? (/^re:/i.test(opts.subject.trim()) ? opts.subject.trim() : `Re: ${opts.subject.trim()}`) : "Πληροφορίες για τα μαθήματα κεραμικής";
  return { subject, body: lines.join("\n") };
}
