import "server-only";
import type { AttendanceStatus, AttendeeRole } from "@/generated/prisma/enums";
import { attendsOn, getOccurrences, type Occurrence } from "@/lib/calendar";
import { monthBounds } from "@/lib/dates";
import { db } from "@/lib/db";

export type StudentLesson = {
  occ: Occurrence;
  role: AttendeeRole;
  status: AttendanceStatus;
  attendeeId: string | null;
  notes: string | null;
  // For REGULAR absences: the booked makeup, if any
  makeup: { key: string; date: Date; startMinute: number; endMinute: number; title: string } | null;
};

// Everything the student page needs for one month
export async function getStudentMonth(studentId: string, period: string) {
  const { start, end } = monthBounds(period);

  const enrollments = await db.enrollment.findMany({
    where: {
      studentId,
      status: { not: "PAUSED" },
      startDate: { lte: end },
      OR: [{ endDate: null }, { endDate: { gte: start } }],
    },
    include: { session: true },
  });
  const courseTypeIds = [...new Set(enrollments.map((e) => e.session.courseTypeId))];
  const sameTypeSessions = await db.classSession.findMany({
    where: { courseTypeId: { in: courseTypeIds }, active: true },
    select: { id: true },
  });
  const sessionIds = [...new Set([...enrollments.map((e) => e.sessionId), ...sameTypeSessions.map((s) => s.id)])];

  const [occurrences, attendances] = await Promise.all([
    getOccurrences(db, { from: start, to: end, sessionIds }),
    db.lessonAttendee.findMany({
      where: { studentId, lesson: { date: { gte: start, lte: end } } },
      include: { makeup: { include: { lesson: { include: { courseType: true } } } } },
    }),
  ]);
  const attendanceByLesson = new Map(attendances.map((a) => [a.lessonId, a]));
  const isRegular = (o: Occurrence) =>
    o.sessionId !== null && enrollments.some((e) => e.sessionId === o.sessionId && attendsOn(e, o.date));

  const lessons: StudentLesson[] = [];
  for (const occ of occurrences) {
    const a = occ.lessonId ? attendanceByLesson.get(occ.lessonId) : undefined;
    if (isRegular(occ)) {
      lessons.push({
        occ,
        role: "REGULAR",
        status: a?.status ?? "EXPECTED",
        attendeeId: a?.id ?? null,
        notes: a?.notes ?? null,
        makeup: a?.makeup
          ? {
              key: a.makeup.lesson.id,
              date: a.makeup.lesson.date,
              startMinute: a.makeup.lesson.startMinute,
              endMinute: a.makeup.lesson.endMinute,
              title: a.makeup.lesson.courseType?.name ?? "",
            }
          : null,
      });
    } else if (a && a.role !== "REGULAR") {
      lessons.push({ occ, role: a.role, status: a.status, attendeeId: a.id, notes: a.notes, makeup: null });
    }
  }

  // Candidate makeup lessons: same course types, not the student's own lessons, not cancelled
  const makeupSlots = occurrences.filter(
    (o) =>
      o.sessionId &&
      o.courseTypeId &&
      courseTypeIds.includes(o.courseTypeId) &&
      !o.cancelled &&
      !isRegular(o) &&
      !(o.lessonId && attendanceByLesson.has(o.lessonId)),
  );

  return { lessons, makeupSlots };
}
