import "server-only";
import { db } from "@/lib/db";
import type { TemplateData } from "@/lib/mail/templates";
import { EVENT_COURSE_KINDS } from "@/lib/schedule";
import { getSetting } from "@/lib/settings";

// Order matches the studio's info text: trial first, then pottery, wheel, children
const COURSE_ORDER = ["TRIAL", "POTTERY_BEG", "POTTERY_ADV", "WHEEL_BEG", "WHEEL_ADV", "CHILDREN"];

export async function loadTemplateData(): Promise<TemplateData> {
  const [courses, sessions, registrationFee, multiClassDiscount, forms, contact] = await Promise.all([
    // Seminars and groups have no fixed schedule or price yet, so they stay out of the info reply
    db.courseType.findMany({ where: { active: true, kind: { notIn: EVENT_COURSE_KINDS } } }),
    db.classSession.findMany({
      where: { active: true },
      include: { courseType: true },
      orderBy: [{ dayOfWeek: "asc" }, { startMinute: "asc" }],
    }),
    getSetting("annual_registration_fee"),
    getSetting("multi_class_discount_percent"),
    getSetting("registration_form_urls"),
    getSetting("studio_contact"),
  ]);

  const rank = (code: string) => {
    const i = COURSE_ORDER.indexOf(code);
    return i === -1 ? COURSE_ORDER.length : i;
  };
  const indexById = new Map(sessions.map((s, i) => [s.id, i]));

  return {
    courses: courses
      .sort((a, b) => rank(a.code) - rank(b.code))
      .map((c) => ({
        code: c.code,
        name: c.name,
        kind: c.kind,
        durationMin: c.durationMin,
        monthlyPrice: c.monthlyPrice === null ? null : Number(c.monthlyPrice),
        perLessonPrice: c.perLessonPrice === null ? null : Number(c.perLessonPrice),
        includes: c.includes,
        notes: c.notes,
      })),
    sessions: sessions.map((s) => ({
      dayOfWeek: s.dayOfWeek,
      startMinute: s.startMinute,
      endMinute: s.endMinute,
      courseName: s.courseType.name,
      courseKind: s.courseType.kind,
      label: s.label,
      parentIndex: s.parentSessionId ? (indexById.get(s.parentSessionId) ?? null) : null,
    })),
    registrationFee,
    multiClassDiscount,
    forms,
    contact,
  };
}
