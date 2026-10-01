"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as z from "zod";
import { LEDGER_SIGN, buildMonthlyCharges } from "@/lib/billing";
import { requireAdmin, requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { ReferralSource, ShowWorkConsent, StudentGoal, StudentStatus } from "@/generated/prisma/enums";
import { getOccurrences } from "@/lib/calendar";
import { seasonOf } from "@/lib/dates";
import { formatDate, formatPeriod, parseDateInput, todayInput } from "@/lib/format";
import {
  UserError,
  checkbox,
  dateInput,
  firstIssue,
  formToObject,
  money,
  optionalDate,
  optionalEmail,
  optionalText,
  requiredText,
  type FormState,
} from "@/lib/forms";
import { DAY_NAMES, formatMinutes } from "@/lib/schedule";
import { getSetting } from "@/lib/settings";
import { SEASON_PATTERN, samePhone } from "@/lib/student-rules";

// Empty select = not answered
const optionalEnum = <T extends string>(values: readonly [T, ...T[]]) =>
  z
    .union([z.enum(values), z.literal("")])
    .optional()
    .transform((v) => (v ? v : null));

// "2024-25, 2025-26" -> ["2024-25", "2025-26"]
const seasonList = z
  .string()
  .optional()
  .transform((v) => [...new Set((v ?? "").split(/[\s,]+/).filter(Boolean))].sort())
  .refine((list) => list.every((s) => SEASON_PATTERN.test(s)), { error: "Οι σεζόν γράφονται π.χ. 2025-26." });

const StudentSchema = z
  .object({
    firstName: requiredText("Συμπληρώστε το όνομα."),
    // Interested students come from emails that often carry only a first name
    lastName: optionalText,
    email: optionalEmail,
    phone: optionalText,
    phone2: optionalText,
    birthdate: optionalDate,
    address: optionalText,
    area: optionalText,
    zipCode: optionalText,
    isChild: checkbox,
    parentName: optionalText,
    parentPhone: optionalText,
    emergencyName: optionalText,
    emergencyPhone: optionalText,
    emergencyPhone2: optionalText,
    allergies: optionalText,
    occupation: optionalText,
    socialHandle: optionalText,
    experience: optionalText,
    referralSource: optionalEnum(Object.values(ReferralSource) as [ReferralSource, ...ReferralSource[]]),
    goal: optionalEnum(Object.values(StudentGoal) as [StudentGoal, ...StudentGoal[]]),
    showWork: optionalEnum(Object.values(ShowWorkConsent) as [ShowWorkConsent, ...ShowWorkConsent[]]),
    seasons: seasonList,
    registrationDate: dateInput,
    notes: optionalText,
    status: z.enum(Object.values(StudentStatus) as [StudentStatus, ...StudentStatus[]]),
  })
  .superRefine((s, ctx) => {
    if (!s.lastName && s.status !== "INTERESTED") ctx.addIssue({ code: "custom", message: "Συμπληρώστε το επώνυμο." });
    if (!s.isChild) return;
    if (!s.parentPhone) ctx.addIssue({ code: "custom", message: "Για παιδί χρειάζεται τηλέφωνο γονέα." });
    if (!s.emergencyPhone) ctx.addIssue({ code: "custom", message: "Για παιδί χρειάζεται τηλέφωνο έκτακτης ανάγκης." });
    else if (samePhone(s.parentPhone, s.emergencyPhone)) {
      ctx.addIssue({ code: "custom", message: "Το τηλέφωνο έκτακτης ανάγκης πρέπει να είναι διαφορετικό από του γονέα." });
    }
    if (!s.allergies) {
      ctx.addIssue({ code: "custom", message: "Για παιδί συμπληρώστε τις αλλεργίες (ή «Καμία»)." });
    }
  });

function parseStudent(formData: FormData) {
  const parsed = StudentSchema.safeParse(formToObject(formData));
  if (!parsed.success) throw new UserError(firstIssue(parsed.error));
  const d = parsed.data;
  return {
    ...d,
    lastName: d.lastName ?? "",
    birthdate: d.birthdate ? parseDateInput(d.birthdate) : null,
    registrationDate: parseDateInput(d.registrationDate),
  };
}

function toState(err: unknown): FormState {
  if (err instanceof UserError) return { error: err.message };
  throw err;
}

export async function createStudent(_state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  let id: string;
  try {
    const data = parseStudent(formData);
    id = (await db.student.create({ data })).id;
  } catch (err) {
    return toState(err);
  }
  revalidatePath("/students");
  redirect(`/students/${id}`);
}

export async function updateStudent(id: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  try {
    const data = parseStudent(formData);
    await db.student.update({ where: { id }, data });
  } catch (err) {
    return toState(err);
  }
  revalidatePath("/students");
  redirect(`/students/${id}`);
}

// Interested students: whether the studio has got back to them yet
export async function setContacted(studentId: string, contacted: boolean) {
  await requireUser();
  await db.student.update({ where: { id: studentId }, data: { contactedAt: contacted ? new Date() : null } });
  revalidatePath("/students");
  revalidatePath(`/students/${studentId}`);
}

// ---------------------------------------------------------------------------
// Enrollments
// ---------------------------------------------------------------------------

const EnrollSchema = z.object({
  sessionId: z.string().min(1, { error: "Επιλέξτε τμήμα." }),
  billingMode: z.enum(["MONTHLY", "PER_LESSON"]),
  startDate: dateInput,
});

export async function enrollStudent(studentId: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  try {
    const parsed = EnrollSchema.safeParse(formToObject(formData));
    if (!parsed.success) throw new UserError(firstIssue(parsed.error));
    const { sessionId, billingMode, startDate } = parsed.data;

    await db.$transaction(async (tx) => {
      const session = await tx.classSession.findUnique({
        where: { id: sessionId },
        include: { courseType: true },
      });
      if (!session || !session.active) throw new UserError("Το τμήμα δεν βρέθηκε.");

      const already = await tx.enrollment.count({
        where: { studentId, sessionId, status: "ACTIVE" },
      });
      if (already > 0) throw new UserError("Ο μαθητής είναι ήδη γραμμένος σε αυτό το τμήμα.");

      const taken = await tx.enrollment.count({ where: { sessionId, status: "ACTIVE" } });
      if (taken >= session.capacity) {
        throw new UserError(
          `Το τμήμα είναι γεμάτο (${taken}/${session.capacity}). ${session.courseType.name}, ${DAY_NAMES[session.dayOfWeek]} ${formatMinutes(session.startMinute)}.`,
        );
      }

      // Future dates with makeup/event bookings may already be full on that day
      const start = parseDateInput(startDate);
      const booked = await tx.lesson.findMany({
        where: { sessionId, date: { gte: start }, attendees: { some: { role: { not: "REGULAR" } } } },
        select: { date: true },
        orderBy: { date: "asc" },
      });
      if (booked.length > 0) {
        const occurrences = await getOccurrences(tx, {
          from: booked[0].date,
          to: booked[booked.length - 1].date,
          sessionIds: [sessionId],
          includeEvents: false,
        });
        const full = occurrences.find((o) => o.taken >= o.capacity);
        if (full) {
          throw new UserError(
            `Στις ${formatDate(full.date)} το τμήμα είναι γεμάτο λόγω αναπληρώσεων (${full.taken}/${full.capacity}). Ξεκινήστε την εγγραφή μετά από αυτή την ημερομηνία.`,
          );
        }
      }

      await tx.enrollment.create({
        data: { studentId, sessionId, billingMode, startDate: start },
      });

      // Record the season so returning students can be found (and notified first) later
      const season = seasonOf(start);
      const student = await tx.student.findUniqueOrThrow({ where: { id: studentId }, select: { seasons: true, status: true } });
      if (!student.seasons.includes(season) || student.status !== "ACTIVE") {
        // Enrolling makes an interested or inactive student active again
        await tx.student.update({
          where: { id: studentId },
          data: { seasons: [...new Set([...student.seasons, season])].sort(), status: "ACTIVE" },
        });
      }
    });
  } catch (err) {
    return toState(err);
  }
  revalidatePath(`/students/${studentId}`);
  revalidatePath("/classes");
  revalidatePath("/");
  return { ok: "Η εγγραφή έγινε." };
}

export async function endEnrollment(enrollmentId: string) {
  await requireUser();
  const enrollment = await db.enrollment.update({
    where: { id: enrollmentId },
    data: { status: "ENDED", endDate: parseDateInput(todayInput()) },
  });
  revalidatePath(`/students/${enrollment.studentId}`);
  revalidatePath("/classes");
  revalidatePath("/");
}

// ---------------------------------------------------------------------------
// Balance ledger
// ---------------------------------------------------------------------------

const EntrySchema = z.object({
  type: z.enum(["PAYMENT", "LESSON_FEE", "MONTHLY_FEE", "ANNUAL_REGISTRATION", "DISCOUNT", "ADJUSTMENT"]),
  amount: money("Μη έγκυρο ποσό (π.χ. 90 ή 12,50)."),
  // Only for ADJUSTMENT: whether it increases or decreases what the student owes
  direction: z.enum(["charge", "credit"]).optional(),
  date: dateInput,
  description: optionalText,
});

export async function addLedgerEntry(studentId: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  try {
    const parsed = EntrySchema.safeParse(formToObject(formData));
    if (!parsed.success) throw new UserError(firstIssue(parsed.error));
    const { type, amount, direction, date, description } = parsed.data;

    const value = Number(amount);
    if (value === 0) throw new UserError("Το ποσό δεν μπορεί να είναι 0.");
    const sign = type === "ADJUSTMENT" ? (direction === "credit" ? -1 : 1) : LEDGER_SIGN[type];

    await db.balanceEntry.create({
      data: { studentId, type, amount: sign * value, date: parseDateInput(date), description },
    });
  } catch (err) {
    return toState(err);
  }
  revalidatePath(`/students/${studentId}`);
  revalidatePath("/students");
  return { ok: "Καταχωρήθηκε." };
}

export async function chargeMonth(studentId: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  let message: string;
  try {
    const period = String(formData.get("period") ?? "");
    if (!/^\d{4}-\d{2}$/.test(period)) throw new UserError("Επιλέξτε μήνα.");

    const existing = await db.balanceEntry.count({
      where: { studentId, type: "MONTHLY_FEE", period },
    });
    if (existing > 0) throw new UserError(`Ο ${formatPeriod(period)} έχει ήδη χρεωθεί.`);

    const enrollments = await db.enrollment.findMany({
      where: { studentId, status: "ACTIVE", billingMode: "MONTHLY" },
      include: { session: { include: { courseType: true } } },
      orderBy: { createdAt: "asc" },
    });
    if (enrollments.length === 0) {
      throw new UserError("Δεν υπάρχουν ενεργές μηνιαίες εγγραφές για χρέωση.");
    }

    const discount = await getSetting("multi_class_discount_percent");
    const charges = buildMonthlyCharges(
      enrollments.map((e) => ({
        id: e.id,
        courseName: e.session.courseType.name,
        sessionLabel: `${DAY_NAMES[e.session.dayOfWeek]} ${formatMinutes(e.session.startMinute)}`,
        monthlyPrice: Number(e.session.courseType.monthlyPrice ?? 0),
      })),
      period,
      discount,
    );

    const date = parseDateInput(`${period}-01`);
    await db.balanceEntry.createMany({
      data: charges
        .filter((c) => c.amount !== 0)
        .map((c) => ({ studentId, type: c.type, amount: c.amount, description: c.description, period, date })),
    });
    const total = charges.reduce((sum, c) => sum + c.amount, 0);
    message = `Χρεώθηκε ο ${formatPeriod(period)}: ${total.toFixed(2).replace(".", ",")} €`;
  } catch (err) {
    return toState(err);
  }
  revalidatePath(`/students/${studentId}`);
  revalidatePath("/students");
  return { ok: message };
}

export async function chargeRegistration(studentId: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  let message: string;
  try {
    const year = String(formData.get("year") ?? "");
    if (!/^\d{4}$/.test(year)) throw new UserError("Μη έγκυρο έτος.");

    const student = await db.student.findUniqueOrThrow({ where: { id: studentId } });
    const existing = await db.balanceEntry.count({
      where: { studentId, type: "ANNUAL_REGISTRATION", period: year },
    });
    if (existing > 0) throw new UserError(`Η ετήσια εγγραφή ${year} έχει ήδη χρεωθεί.`);

    const fees = await getSetting("annual_registration_fee");
    const amount = student.isChild ? fees.child : fees.adult;
    await db.balanceEntry.create({
      data: {
        studentId,
        type: "ANNUAL_REGISTRATION",
        amount,
        period: year,
        date: parseDateInput(todayInput()),
        description: `Ετήσια εγγραφή ${year} (${student.isChild ? "παιδική" : "ενηλίκων"})`,
      },
    });
    message = `Χρεώθηκε η ετήσια εγγραφή ${year}: ${amount} €`;
  } catch (err) {
    return toState(err);
  }
  revalidatePath(`/students/${studentId}`);
  revalidatePath("/students");
  return { ok: message };
}

// Mistakes are fixed by deleting the entry; admin only
export async function deleteLedgerEntry(entryId: string) {
  await requireAdmin();
  const entry = await db.balanceEntry.delete({ where: { id: entryId } });
  revalidatePath(`/students/${entry.studentId}`);
  revalidatePath("/students");
}

// Removes the student with their enrollments, attendance and balance; emails stay, unlinked
export async function deleteStudent(id: string) {
  await requireAdmin();
  await db.student.delete({ where: { id } });
  revalidatePath("/students");
  revalidatePath("/classes");
  revalidatePath("/");
  redirect("/students");
}
