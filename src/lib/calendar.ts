import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { CourseKind } from "@/generated/prisma/enums";
import { dateKey, daysBetween, fromKey, isDateKey, isoWeekday } from "@/lib/dates";

type Client = Prisma.TransactionClient;

// One lesson on one date: a weekly class occurrence or a one-off event.
export type Occurrence = {
  // URL key: a Lesson id, or `${sessionId}_${date}` for a weekly class with no row yet
  key: string;
  lessonId: string | null;
  sessionId: string | null;
  parentSessionId: string | null;
  courseTypeId: string | null;
  kind: CourseKind | "EVENT";
  // Events only: the course kind picked for the event (seminar, school group...)
  eventKind: CourseKind | null;
  title: string;
  label: string | null;
  date: Date;
  dateKey: string;
  startMinute: number;
  endMinute: number;
  capacity: number;
  cancelled: boolean;
  // Regular students enrolled on this date
  enrolled: number;
  // Regular students marked absent
  absent: number;
  // Makeup and event attendees (not marked absent)
  guests: number;
  // Places used on this date = enrolled - absent + guests
  taken: number;
};

export function occurrenceKey(sessionId: string, date: Date): string {
  return `${sessionId}_${dateKey(date)}`;
}

export function parseOccurrenceKey(key: string): { lessonId: string } | { sessionId: string; date: Date } | null {
  const [a, b] = key.split("_");
  if (b === undefined) return a ? { lessonId: a } : null;
  return a && isDateKey(b) ? { sessionId: a, date: fromKey(b) } : null;
}

type EnrollmentSpan = { sessionId: string; startDate: Date; endDate: Date | null; status: string };

// Paused enrollments don't take a place; ended ones count up to their end date
export function attendsOn(e: EnrollmentSpan, date: Date): boolean {
  const t = date.getTime();
  return e.status !== "PAUSED" && e.startDate.getTime() <= t && (e.endDate === null || t <= e.endDate.getTime());
}

// Every lesson between two dates (inclusive), sorted by date and time
export async function getOccurrences(
  client: Client,
  opts: { from: Date; to: Date; sessionIds?: string[]; includeEvents?: boolean },
): Promise<Occurrence[]> {
  const { from, to, sessionIds, includeEvents = true } = opts;

  const sessions = await client.classSession.findMany({
    where: sessionIds ? { id: { in: sessionIds } } : { active: true },
    include: { courseType: true },
  });
  const ids = sessions.map((s) => s.id);

  const [enrollments, lessons] = await Promise.all([
    client.enrollment.findMany({
      where: {
        sessionId: { in: ids },
        status: { not: "PAUSED" },
        startDate: { lte: to },
        OR: [{ endDate: null }, { endDate: { gte: from } }],
      },
      select: { sessionId: true, startDate: true, endDate: true, status: true },
    }),
    client.lesson.findMany({
      where: {
        date: { gte: from, lte: to },
        OR: [{ sessionId: { in: ids } }, ...(includeEvents ? [{ sessionId: null }] : [])],
      },
      include: {
        attendees: { select: { role: true, status: true } },
        courseType: { select: { kind: true } },
      },
    }),
  ]);

  const lessonBySlot = new Map(
    lessons.filter((l) => l.sessionId).map((l) => [`${l.sessionId}_${dateKey(l.date)}`, l]),
  );

  const counts = (attendees: { role: string; status: string }[]) => ({
    absent: attendees.filter((a) => a.role === "REGULAR" && a.status === "ABSENT").length,
    guests: attendees.filter((a) => a.role !== "REGULAR" && a.status !== "ABSENT").length,
  });

  const out: Occurrence[] = [];
  for (const date of daysBetween(from, to)) {
    const weekday = isoWeekday(date);
    for (const s of sessions) {
      if (s.dayOfWeek !== weekday) continue;
      const lesson = lessonBySlot.get(`${s.id}_${dateKey(date)}`);
      // Inactive sessions only appear where something was already recorded
      if (!s.active && !lesson) continue;
      const enrolled = enrollments.filter((e) => e.sessionId === s.id && attendsOn(e, date)).length;
      const { absent, guests } = counts(lesson?.attendees ?? []);
      out.push({
        key: lesson?.id ?? occurrenceKey(s.id, date),
        lessonId: lesson?.id ?? null,
        sessionId: s.id,
        parentSessionId: s.parentSessionId,
        courseTypeId: s.courseTypeId,
        kind: s.courseType.kind,
        eventKind: null,
        title: s.courseType.name,
        label: s.label,
        date,
        dateKey: dateKey(date),
        startMinute: lesson?.startMinute ?? s.startMinute,
        endMinute: lesson?.endMinute ?? s.endMinute,
        capacity: lesson?.capacity ?? s.capacity,
        cancelled: lesson?.cancelled ?? false,
        enrolled,
        absent,
        guests,
        taken: enrolled - absent + guests,
      });
    }
  }

  for (const l of lessons) {
    if (l.sessionId) continue;
    const { guests } = counts(l.attendees);
    out.push({
      key: l.id,
      lessonId: l.id,
      sessionId: null,
      parentSessionId: null,
      courseTypeId: l.courseTypeId,
      kind: "EVENT",
      eventKind: l.courseType?.kind ?? null,
      title: l.title ?? "Εκδήλωση",
      label: null,
      date: l.date,
      dateKey: dateKey(l.date),
      startMinute: l.startMinute,
      endMinute: l.endMinute,
      capacity: l.capacity,
      cancelled: l.cancelled,
      enrolled: 0,
      absent: 0,
      guests,
      taken: guests,
    });
  }

  return out.sort((a, b) => a.date.getTime() - b.date.getTime() || a.startMinute - b.startMinute);
}

export async function getOccurrence(client: Client, key: string): Promise<Occurrence | null> {
  const ref = parseOccurrenceKey(key);
  if (!ref) return null;
  if ("sessionId" in ref) {
    const [occ] = await getOccurrences(client, { from: ref.date, to: ref.date, sessionIds: [ref.sessionId], includeEvents: false });
    return occ ?? null;
  }
  const lesson = await client.lesson.findUnique({ where: { id: ref.lessonId } });
  if (!lesson) return null;
  const all = await getOccurrences(client, {
    from: lesson.date,
    to: lesson.date,
    sessionIds: lesson.sessionId ? [lesson.sessionId] : [],
    includeEvents: !lesson.sessionId,
  });
  return all.find((o) => o.lessonId === lesson.id) ?? null;
}

// Creates the Lesson row for a weekly class occurrence the first time something is recorded
export async function ensureLesson(client: Client, occ: Occurrence): Promise<string> {
  if (occ.lessonId) return occ.lessonId;
  const row = await client.lesson.upsert({
    where: { sessionId_date: { sessionId: occ.sessionId!, date: occ.date } },
    update: {},
    create: {
      sessionId: occ.sessionId,
      courseTypeId: occ.courseTypeId,
      date: occ.date,
      startMinute: occ.startMinute,
      endMinute: occ.endMinute,
      capacity: occ.capacity,
    },
  });
  return row.id;
}
