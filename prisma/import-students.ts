// Imports students and interested contacts from the studio's Excel (sheet ΜΑΘΗΤΕΣ).
//
//   npx tsx prisma/import-students.ts            dry run: prints what would happen + data problems
//   npx tsx prisma/import-students.ts --apply    writes to the database
//   --file <path>                                 another workbook (default: excels/ΒΑΣΗ_ΔΕΔΟΜΕΝΩΝ_ΑΡΧΕΙΟ.xlsm)
//
// Rows are one per enrollment (NAME_ID = person). People with a class group become inactive
// students (last season's enrollments are kept only as a note, their trial date and their seasons);
// ΕΝΔΙΑΦΕΡΟΜΕΝΟΣ rows become leads. Safe to re-run: students already imported (same NAME_ID)
// and leads whose email/phone already exists are skipped, so CRM edits are never overwritten.
import "dotenv/config";
import type ExcelJS from "exceljs";
import { PrismaPg } from "@prisma/adapter-pg";
import { date as excelDate, emails, fold, openWorkbook, readSheet, text, type Row } from "./excel";
import { PrismaClient, type Prisma } from "../src/generated/prisma/client";
import type { LeadStatus, ReferralSource, ShowWorkConsent, StudentGoal } from "../src/generated/prisma/enums";
import { dateKey, seasonOf } from "../src/lib/dates";
import { missingChildInfo, normalizePhone } from "../src/lib/student-rules";

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const FILE = args.includes("--file") ? args[args.indexOf("--file") + 1] : "excels/ΒΑΣΗ_ΔΕΔΟΜΕΝΩΝ_ΑΡΧΕΙΟ.xlsm";
const SHEET = "ΜΑΘΗΤΕΣ";
// Every student row in the sheet belongs to the 2025-26 class groups
const SHEET_SEASON = "2025-26";
const DEFAULT_REGISTRATION = new Date(Date.UTC(2025, 8, 1));

const problems: string[] = [];
const warn = (who: string, message: string) => problems.push(`${who}: ${message}`);

// ---------------------------------------------------------------------------
// Cell cleaning (shared helpers in ./excel.ts, with the student as context for warnings)
// ---------------------------------------------------------------------------

function date(value: ExcelJS.CellValue, who: string, column: string): Date | null {
  return excelDate(value, (m) => warn(who, m), column);
}

function phone(value: ExcelJS.CellValue, who: string): string | null {
  const s = text(value);
  if (!s) return null;
  const digits = normalizePhone(s);
  if (digits.length !== 10) warn(who, `ύποπτο τηλέφωνο «${s}» (${digits.length} ψηφία)`);
  return s;
}

// Two addresses in one cell: the first is kept
function email(value: ExcelJS.CellValue, who: string): string | null {
  const valid = emails(value, (m) => warn(who, m));
  if (valid.length > 1) warn(who, `πολλά email, κρατήθηκε το ${valid[0]}`);
  return valid[0] ?? null;
}

function mapAnswer<T extends string>(
  value: string | null,
  rules: [RegExp, T][],
  who: string,
  column: string,
  unmapped: string[],
): T | null {
  if (!value) return null;
  const f = fold(value);
  for (const [pattern, result] of rules) if (pattern.test(f)) return result;
  warn(who, `άγνωστη τιμή στο ${column}: «${value}» (κρατήθηκε στις σημειώσεις)`);
  unmapped.push(`${column}: ${value}`);
  return null;
}

const REFERRAL_RULES: [RegExp, ReferralSource][] = [
  [/φιλ/, "FRIEND"],
  [/site|ιστοσελ/, "WEBSITE"],
  [/insta/, "INSTAGRAM"],
  [/^fb$|facebook/, "FACEBOOK"],
  [/εκθεσ|bazaar|βαζαρ|βαζζαρ/, "EXHIBITION"],
  [/αλλο/, "OTHER"],
];

const GOAL_RULES: [RegExp, StudentGoal][] = [
  [/art.?therapy/, "ART_THERAPY"],
  [/hobby|χομπ/, "HOBBY"],
  [/επαγγελμ/, "PROFESSIONAL"],
  [/αγαπη/, "LOVE_OF_ART"],
  [/δημ.*απασχολ/, "CREATIVE_TIME"],
  [/κανεν/, "NONE"],
];

const SHOW_WORK_RULES: [RegExp, ShowWorkConsent][] = [
  [/^(ναι|nai|yes)$/, "YES"],
  [/^ισωσ$/, "MAYBE"],
  [/^(οχι|no)$/, "NO"],
];

function experience(value: string | null): string | null {
  if (!value) return null;
  return /^(καμια|kamia)$/.test(fold(value)) ? "Καμία" : value;
}

function allergies(value: string | null): string | null {
  if (!value) return null;
  return /^(οχι|καμια|no)$/.test(fold(value)) ? "Καμία" : value;
}

// "Μαρία Χριστίνα Γεωργιάδου" -> first "Μαρία Χριστίνα", last "Γεωργιάδου".
// All-caps names come from the phone system and are written surname first.
function splitName(full: string, who: string): { firstName: string; lastName: string } {
  const words = full.split(" ");
  if (words.length === 1) {
    warn(who, `μόνο ένα όνομα «${full}», χρειάζεται επώνυμο`);
    return { firstName: full, lastName: "" };
  }
  const allCaps = full === full.toUpperCase() && full !== full.toLowerCase();
  if (words.length > 2) warn(who, `έλεγχος ονόματος/επωνύμου «${full}»`);
  const title = (w: string) => w.charAt(0) + w.slice(1).toLowerCase();
  if (allCaps) {
    return { lastName: title(words[0]), firstName: words.slice(1).map(title).join(" ") };
  }
  return { firstName: words.slice(0, -1).join(" "), lastName: words[words.length - 1] };
}

// ---------------------------------------------------------------------------
// Reading the sheet
// ---------------------------------------------------------------------------

async function readRows(): Promise<Row[]> {
  const rows = await readSheet(await openWorkbook(FILE), SHEET, ["NAME_ID", "LOGO/ONOMA", "ΟΜΑΔΑ", "MAIL"]);
  return rows.filter((r) => text(r.get("NAME_ID")) || text(r.get("LOGO/ONOMA")));
}

// ---------------------------------------------------------------------------
// Students
// ---------------------------------------------------------------------------

type StudentPlan = {
  legacyId: string;
  data: Prisma.StudentCreateInput;
  trialDate: Date | null;
};

function planStudent(legacyId: string, rows: Row[]): StudentPlan {
  const r = rows[0];
  const fullName = text(r.get("LOGO/ONOMA")) ?? legacyId;
  const who = `${legacyId} ${fullName} (γραμμή ${r.line})`;
  const isChild = text(r.get("ΤΜΗΜΑ")) === "ΠΑΙΔΙΚΟ";
  const unmapped: string[] = [];

  const trialDate = date(r.get("ΔΟΚΙΜΑΣΤΙΚΟ"), who, "ΔΟΚΙΜΑΣΤΙΚΟ");
  const startDate = date(r.get("ΕΝΑΡΞΗ_ΜΑΘΗΜΑΤΩΝ"), who, "ΕΝΑΡΞΗ_ΜΑΘΗΜΑΤΩΝ");
  if (trialDate && startDate && trialDate > startDate) {
    warn(who, `το δοκιμαστικό (${dateKey(trialDate)}) είναι μετά την έναρξη (${dateKey(startDate)})`);
  }

  const mainPhone = phone(r.get("ΤΗΛΕΦΩΝΟ"), who);
  const seasons = new Set([SHEET_SEASON]);
  if (startDate) seasons.add(seasonOf(startDate));

  // Last season's groups, kept for context when the studio re-enrolls the student
  const groups = rows.map((row) => {
    const amount = text(row.get("ΠΟΣΟ_ΧΡΕΩΣΗΣ"));
    return [text(row.get("ΟΜΑΔΑ")), text(row.get("ΤΡΟΠΟΣ_ΠΛΗΡΩΜΗΣ")), amount && `${amount}€`].filter(Boolean).join(" · ");
  });
  if (rows.length > 1) warn(who, `${rows.length} γραμμές (τμήματα) ενώθηκαν σε έναν μαθητή`);

  const data = {
    legacyId,
    ...splitName(fullName, who),
    email: email(r.get("MAIL"), who),
    phone: isChild ? null : mainPhone,
    phone2: phone(r.get("ΤΗΛΕΦΩΝΟ 2"), who),
    birthdate: date(r.get("ΗΜ_ΓΕΝΝΗΣΗΣ"), who, "ΗΜ_ΓΕΝΝΗΣΗΣ"),
    address: text(r.get("ΔΙΕΥΘΥΝΣΗ")),
    area: text(r.get("ΠΕΡΙΟΧΗ")),
    zipCode: text(r.get("ΤΚ")),
    isChild,
    // For children the sheet's phone is the parent's
    parentName: text(r.get("ΟΝΟΜΑ_ΚΗΔΕΜΟΝΑ")),
    parentPhone: isChild ? mainPhone : null,
    emergencyName: text(r.get("Ον. Εκτ. Αναγκης2")),
    emergencyPhone: text(r.get("ΤΗΛ_ΕΚΤΑΚΤΗΣ_ΑΝΑΓΚΗΣ")),
    emergencyPhone2: text(r.get("ΤΗΛ2_ΕΚΤΑΚΤΗΣ_ΑΝΑΓΚΗΣ")),
    allergies: allergies(text(r.get("ΑΛΛΕΡΓΙΕΣ_ΙΔΙΑΙΤΕΡΟΤΗΤΕΣ"))),
    occupation: text(r.get("ΙΔΙΟΤΗΤΑ_ΕΠΑΓΓΕΛΜΑ")),
    socialHandle: text(r.get("SOCIAL_MEDIA")),
    experience: experience(text(r.get("ΕΜΠΕΙΡΙΑ"))),
    referralSource: mapAnswer(text(r.get("ΑΠΟ_ΜΑΣ_ΕΜΑΘΕ")), REFERRAL_RULES, who, "ΑΠΟ_ΜΑΣ_ΕΜΑΘΕ", unmapped),
    goal: mapAnswer(text(r.get("ΣΤΟΧΟΣ_ΠΡΟΓΡ")), GOAL_RULES, who, "ΣΤΟΧΟΣ_ΠΡΟΓΡ", unmapped),
    showWork: mapAnswer(text(r.get("ΠΡΟΒΟΛΗ_ΕΡΓΩΝ")), SHOW_WORK_RULES, who, "ΠΡΟΒΟΛΗ_ΕΡΓΩΝ", unmapped),
    seasons: [...seasons].sort(),
    registrationDate: startDate ?? trialDate ?? DEFAULT_REGISTRATION,
    notes: [`Excel ${SHEET_SEASON}: ${groups.join(" | ")}`, ...unmapped].join("\n"),
    status: "INACTIVE" as const,
  };

  const missing = missingChildInfo(data);
  if (missing.length) warn(who, `παιδί χωρίς: ${missing.join(", ")}`);

  return { legacyId, data, trialDate };
}

// ---------------------------------------------------------------------------
// Leads (ΕΝΔΙΑΦΕΡΟΜΕΝΟΣ)
// ---------------------------------------------------------------------------

type LeadPlan = { key: string; data: Prisma.LeadCreateManyInput };

function planLead(r: Row): LeadPlan | null {
  const legacyId = text(r.get("NAME_ID")) ?? "";
  const label = text(r.get("LOGO/ONOMA")) ?? "";
  const who = `${legacyId} ${label} (γραμμή ${r.line})`;
  const mail = email(r.get("MAIL"), who);
  const tel = phone(r.get("ΤΗΛΕΦΩΝΟ"), who);
  if (!mail && !tel) {
    warn(who, "ενδιαφερόμενος χωρίς email και τηλέφωνο, παραλείφθηκε");
    return null;
  }
  // For email-only rows the name column just repeats the email
  const name = label.includes("@") ? null : label || null;
  const mailing = text(r.get("ΠΡΟΓΡΑΜΜΑ_EMAIL"));
  const lastTry = date(r.get("ΤΕΛΕΥΤΑΙΑ_ΠΡΟΣΠΑΘΕΙΑ_EMAIL"), who, "ΤΕΛΕΥΤΑΙΑ_ΠΡΟΣΠΑΘΕΙΑ_EMAIL");
  const status: LeadStatus = mailing === "ΣΤΑΛΘΗΚΕ" ? "CONTACTED" : "NEW";
  const notes = [
    `Excel ${legacyId}`,
    mailing && `Ενημερωτικό 2026-27: ${mailing}${lastTry ? ` (${dateKey(lastTry)})` : ""}`,
    text(r.get("ΚΑΤΑΣΤΑΣΗ")) === "ΝΕΟΣ" && "Νέος ενδιαφερόμενος (Σεπτ. 2026)",
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    key: mail ?? `tel:${normalizePhone(tel)}`,
    data: { name, email: mail, phone: tel, channel: "EMAIL", type: "POSSIBLE_STUDENT", status, notes },
  };
}

// ---------------------------------------------------------------------------

async function main() {
  const rows = await readRows();
  const isInterested = (r: Row) => text(r.get("ΟΜΑΔΑ")) === "ΕΝΔΙΑΦΕΡΟΜΕΝΟΣ";

  const byPerson = new Map<string, Row[]>();
  for (const r of rows.filter((r) => !isInterested(r))) {
    const id = text(r.get("NAME_ID"));
    if (!id) {
      warn(`γραμμή ${r.line}`, "μαθητής χωρίς NAME_ID, παραλείφθηκε");
      continue;
    }
    byPerson.set(id, [...(byPerson.get(id) ?? []), r]);
  }
  const studentPlans = [...byPerson].map(([id, group]) => planStudent(id, group));

  const [existingStudents, existingLeads] = await Promise.all([
    db.student.findMany({ select: { legacyId: true, email: true, phone: true, parentPhone: true } }),
    db.lead.findMany({ select: { email: true, phone: true } }),
  ]);
  const importedIds = new Set(existingStudents.map((s) => s.legacyId).filter(Boolean));
  const newStudents = studentPlans.filter((p) => !importedIds.has(p.legacyId));

  // A lead is skipped when the person is already a student or lead (by email or phone)
  const known = new Set<string>();
  for (const s of [...existingStudents, ...studentPlans.map((p) => p.data)]) {
    if (s.email) known.add(s.email.toLowerCase());
    for (const p of [s.phone, s.parentPhone]) if (p) known.add(`tel:${normalizePhone(p)}`);
  }
  for (const l of existingLeads) {
    if (l.email) known.add(l.email.toLowerCase());
    if (l.phone) known.add(`tel:${normalizePhone(l.phone)}`);
  }
  let skippedLeads = 0;
  const leadPlans: LeadPlan[] = [];
  for (const r of rows.filter(isInterested)) {
    const plan = planLead(r);
    if (!plan) continue;
    const phoneKey = plan.data.phone ? `tel:${normalizePhone(plan.data.phone)}` : null;
    if (known.has(plan.key) || (phoneKey && known.has(phoneKey))) {
      skippedLeads++;
      continue;
    }
    known.add(plan.key);
    if (phoneKey) known.add(phoneKey);
    leadPlans.push(plan);
  }

  const trials = newStudents.filter((p) => p.trialDate).length;
  console.log(`\n${APPLY ? "ΕΙΣΑΓΩΓΗ" : "ΔΟΚΙΜΗ (χωρίς αλλαγές, τρέξτε με --apply)"} από ${FILE}\n`);
  console.log(`Μαθητές:      ${newStudents.length} νέοι, ${studentPlans.length - newStudents.length} ήδη εισηγμένοι`);
  console.log(`  παιδιά:     ${newStudents.filter((p) => p.data.isChild).length}`);
  console.log(`Δοκιμαστικά:  ${trials}`);
  console.log(`Leads:        ${leadPlans.length} νέα, ${skippedLeads} υπάρχουν ήδη ως μαθητές/leads`);
  console.log(`\nΘέματα προς έλεγχο (${problems.length}):`);
  for (const p of problems) console.log(`  - ${p}`);

  if (!APPLY) return;

  await db.$transaction(
    async (tx) => {
      for (const p of newStudents) {
        const student = await tx.student.create({ data: p.data });
        if (p.trialDate) {
          await tx.trialLesson.create({ data: { studentId: student.id, date: p.trialDate, outcome: "ENROLLED" } });
        }
      }
      await tx.lead.createMany({ data: leadPlans.map((p) => p.data) });
    },
    { timeout: 60_000 },
  );
  console.log("\nΈτοιμο.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
