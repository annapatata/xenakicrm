"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as z from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { attendsOn, ensureLesson, getOccurrence, type Occurrence } from "@/lib/calendar";
import { requireUser } from "@/lib/dal";
import { dateKey, fromKey, periodOf } from "@/lib/dates";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { UserError, dateInput, firstIssue, formToObject, optionalText, requiredText, type FormState } from "@/lib/forms";
import { EVENT_COURSE_KINDS, toMinutes } from "@/lib/schedule";

type Tx = Prisma.TransactionClient;

function toState(err: unknown): FormState {
  if (err instanceof UserError) return { error: err.message };
  throw err;
}

// Dashboard calendar, lesson pages and student pages all show occupancy
function refresh(studentIds: string[] = []) {
  revalidatePath("/");
  revalidatePath("/lessons/[key]", "page");
  for (const id of studentIds) revalidatePath(`/students/${id}`);
}

async function loadOccurrence(tx: Tx, key: string): Promise<Occurrence> {
  const occ = await getOccurrence(tx, key);
  if (!occ) throw new UserError("Το μάθημα δεν βρέθηκε.");
  return occ;
}

function assertRoom(occ: Occurrence) {
  if (occ.cancelled) throw new UserError("Το μάθημα έχει ακυρωθεί.");
  if (occ.taken >= occ.capacity) {
    throw new UserError(`Δεν υπάρχει θέση: ${occ.title} ${formatDate(occ.date)} (${occ.taken}/${occ.capacity}).`);
  }
}

async function isRegularOn(tx: Tx, studentId: string, occ: Occurrence) {
  if (!occ.sessionId) return false;
  const enrollments = await tx.enrollment.findMany({
    where: { studentId, sessionId: occ.sessionId },
    select: { sessionId: true, startDate: true, endDate: true, status: true },
  });
  return enrollments.some((e) => attendsOn(e, occ.date));
}

// ---------------------------------------------------------------------------
// Attendance
// ---------------------------------------------------------------------------

const Status = z.enum(["EXPECTED", "PRESENT", "ABSENT"]);

export async function setAttendance(
  key: string,
  studentId: string,
  status: "EXPECTED" | "PRESENT" | "ABSENT",
): Promise<FormState> {
  await requireUser();
  try {
    Status.parse(status);
    await db.$transaction(async (tx) => {
      const occ = await loadOccurrence(tx, key);
      if (occ.cancelled) throw new UserError("Το μάθημα έχει ακυρωθεί.");
      const lessonId = await ensureLesson(tx, occ);
      const existing = await tx.lessonAttendee.findUnique({
        where: { lessonId_studentId: { lessonId, studentId } },
        include: { makeup: true },
      });

      if (existing) {
        if (existing.makeup && status !== "ABSENT") {
          throw new UserError("Υπάρχει κλεισμένη αναπλήρωση για αυτή την απουσία. Αφαιρέστε την πρώτα.");
        }
        // A guest who was marked absent takes a place again
        if (existing.role !== "REGULAR" && existing.status === "ABSENT" && status !== "ABSENT") assertRoom(occ);
        await tx.lessonAttendee.update({ where: { id: existing.id }, data: { status } });
        return;
      }
      if (!(await isRegularOn(tx, studentId, occ))) throw new UserError("Ο μαθητής δεν είναι γραμμένος σε αυτό το μάθημα.");
      await tx.lessonAttendee.create({ data: { lessonId, studentId, role: "REGULAR", status } });
    });
  } catch (err) {
    return toState(err);
  }
  refresh([studentId]);
  return undefined;
}

// ---------------------------------------------------------------------------
// Absences and makeups (αναπληρώσεις)
// ---------------------------------------------------------------------------

// Rules from schedule.md: same calendar month, another session of the same course type,
// and a free place on that date.
async function createMakeup(tx: Tx, absenceId: string, targetKey: string) {
  const absence = await tx.lessonAttendee.findUnique({
    where: { id: absenceId },
    include: { lesson: true, makeup: true },
  });
  if (!absence || absence.role !== "REGULAR" || absence.status !== "ABSENT") {
    throw new UserError("Η απουσία δεν βρέθηκε.");
  }
  // Rescheduling: replace the previous makeup booking
  if (absence.makeup) await tx.lessonAttendee.delete({ where: { id: absence.makeup.id } });

  const target = await loadOccurrence(tx, targetKey);
  if (!target.sessionId) throw new UserError("Η αναπλήρωση γίνεται σε τακτικό τμήμα, όχι σε εκδήλωση.");
  if (target.sessionId === absence.lesson.sessionId) throw new UserError("Η αναπλήρωση γίνεται σε άλλο τμήμα.");
  if (target.courseTypeId !== absence.lesson.courseTypeId) {
    throw new UserError("Η αναπλήρωση γίνεται σε τμήμα του ίδιου τύπου μαθήματος.");
  }
  if (periodOf(target.date) !== periodOf(absence.lesson.date)) {
    throw new UserError("Η αναπλήρωση ισχύει μόνο μέσα στον ίδιο μήνα.");
  }
  if (await isRegularOn(tx, absence.studentId, target)) {
    throw new UserError("Ο μαθητής είναι ήδη γραμμένος σε αυτό το μάθημα.");
  }
  assertRoom(target);

  const lessonId = await ensureLesson(tx, target);
  const clash = await tx.lessonAttendee.findUnique({
    where: { lessonId_studentId: { lessonId, studentId: absence.studentId } },
  });
  if (clash) throw new UserError("Ο μαθητής έχει ήδη κράτηση σε αυτό το μάθημα.");

  await tx.lessonAttendee.create({
    data: { lessonId, studentId: absence.studentId, role: "MAKEUP", makeupForId: absence.id },
  });
}

export async function recordAbsence(studentId: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const lessonKey = String(formData.get("lesson") ?? "");
  const makeupKey = String(formData.get("makeup") ?? "");
  const notes = String(formData.get("notes") ?? "").trim() || null;
  try {
    if (!lessonKey) throw new UserError("Επιλέξτε το μάθημα που χάνεται.");
    await db.$transaction(async (tx) => {
      const occ = await loadOccurrence(tx, lessonKey);
      if (occ.cancelled) throw new UserError("Το μάθημα έχει ακυρωθεί, δεν χρειάζεται απουσία.");
      if (!(await isRegularOn(tx, studentId, occ))) throw new UserError("Ο μαθητής δεν είναι γραμμένος σε αυτό το μάθημα.");

      const lessonId = await ensureLesson(tx, occ);
      const absence = await tx.lessonAttendee.upsert({
        where: { lessonId_studentId: { lessonId, studentId } },
        update: { status: "ABSENT", notes },
        create: { lessonId, studentId, role: "REGULAR", status: "ABSENT", notes },
      });
      if (makeupKey) await createMakeup(tx, absence.id, makeupKey);
    });
  } catch (err) {
    return toState(err);
  }
  refresh([studentId]);
  return { ok: makeupKey ? "Καταχωρήθηκε η απουσία και η αναπλήρωση." : "Καταχωρήθηκε η απουσία." };
}

export async function bookMakeup(absenceId: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const targetKey = String(formData.get("makeup") ?? "");
  let studentId: string;
  try {
    if (!targetKey) throw new UserError("Επιλέξτε μάθημα αναπλήρωσης.");
    studentId = await db.$transaction(async (tx) => {
      await createMakeup(tx, absenceId, targetKey);
      return (await tx.lessonAttendee.findUniqueOrThrow({ where: { id: absenceId } })).studentId;
    });
  } catch (err) {
    return toState(err);
  }
  refresh([studentId]);
  return { ok: "Κλείστηκε η αναπλήρωση." };
}

// Undo an absence (also removes its makeup booking)
export async function clearAbsence(absenceId: string) {
  await requireUser();
  const absence = await db.lessonAttendee.delete({ where: { id: absenceId } });
  refresh([absence.studentId]);
}

// Remove a makeup or event booking (for a makeup, the absence stays, without a makeup)
export async function removeGuest(attendeeId: string) {
  await requireUser();
  const guest = await db.lessonAttendee.findUniqueOrThrow({ where: { id: attendeeId } });
  if (guest.role === "REGULAR") throw new Error("Not a guest booking");
  await db.lessonAttendee.delete({ where: { id: attendeeId } });
  refresh([guest.studentId]);
}

// ---------------------------------------------------------------------------
// Cancel / restore a single date
// ---------------------------------------------------------------------------

export async function setCancelled(key: string, cancelled: boolean): Promise<FormState> {
  await requireUser();
  try {
    await db.$transaction(async (tx) => {
      const occ = await loadOccurrence(tx, key);
      if (cancelled && occ.guests > 0) {
        throw new UserError("Υπάρχουν κρατήσεις (αναπληρώσεις ή συμμετοχές). Αφαιρέστε τις πρώτα.");
      }
      const lessonId = await ensureLesson(tx, occ);
      await tx.lesson.update({ where: { id: lessonId }, data: { cancelled } });
    });
  } catch (err) {
    return toState(err);
  }
  refresh();
  return { ok: cancelled ? "Το μάθημα ακυρώθηκε." : "Το μάθημα επανήλθε." };
}

// ---------------------------------------------------------------------------
// One-off events
// ---------------------------------------------------------------------------

const time = z.string().regex(/^\d{2}:\d{2}$/, { error: "Μη έγκυρη ώρα." });

const EventSchema = z
  .object({
    title: requiredText("Συμπληρώστε τίτλο."),
    date: dateInput,
    start: time,
    end: time,
    capacity: z.coerce.number().int().min(1, { error: "Η χωρητικότητα πρέπει να είναι τουλάχιστον 1." }),
    courseTypeId: optionalText,
    notes: optionalText,
  })
  .refine((e) => toMinutes(e.start) < toMinutes(e.end), { error: "Η ώρα λήξης πρέπει να είναι μετά την έναρξη." });

export async function createEvent(_state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const parsed = EventSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const e = parsed.data;

  if (e.courseTypeId) {
    const courseType = await db.courseType.findUnique({ where: { id: e.courseTypeId } });
    if (!courseType || !EVENT_COURSE_KINDS.includes(courseType.kind)) return { error: "Μη έγκυρη κατηγορία." };
  }

  const lesson = await db.lesson.create({
    data: {
      courseTypeId: e.courseTypeId,
      title: e.title,
      date: fromKey(e.date),
      startMinute: toMinutes(e.start),
      endMinute: toMinutes(e.end),
      capacity: e.capacity,
      notes: e.notes,
    },
  });
  refresh();
  redirect(`/lessons/${lesson.id}`);
}

export async function deleteEvent(lessonId: string) {
  await requireUser();
  const lesson = await db.lesson.findUniqueOrThrow({ where: { id: lessonId } });
  if (lesson.sessionId) throw new Error("Weekly class dates are cancelled, not deleted");
  await db.lesson.delete({ where: { id: lessonId } });
  refresh();
  redirect(`/?week=${dateKey(lesson.date)}`);
}

export async function addEventParticipant(lessonId: string, _state: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const studentId = String(formData.get("studentId") ?? "");
  try {
    if (!studentId) throw new UserError("Επιλέξτε μαθητή.");
    await db.$transaction(async (tx) => {
      const occ = await loadOccurrence(tx, lessonId);
      if (occ.kind !== "EVENT") throw new UserError("Μόνο για εκδηλώσεις.");
      assertRoom(occ);
      const existing = await tx.lessonAttendee.findUnique({
        where: { lessonId_studentId: { lessonId, studentId } },
      });
      if (existing) throw new UserError("Ο μαθητής είναι ήδη δηλωμένος.");
      await tx.lessonAttendee.create({ data: { lessonId, studentId, role: "EVENT" } });
    });
  } catch (err) {
    return toState(err);
  }
  refresh([studentId]);
  return { ok: "Προστέθηκε." };
}
