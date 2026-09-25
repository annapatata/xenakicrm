// Seeds reference data: course types, the weekly schedule, studio settings and the first admin.
// Safe to re-run: everything is upserted, and an existing admin password is never overwritten.
import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import type { CourseKind, CourseLevel } from "../src/generated/prisma/enums";
import { slotsOverlap, toMinutes } from "../src/lib/schedule";

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

// Capacity per class; the wheel adds 1 person on top (11 in total)
const CLASS_CAPACITY = 10;
const WHEEL_CAPACITY = 1;

const TUE = 2;
const THU = 4;
const SAT = 6;

type CourseSeed = {
  code: string;
  name: string;
  kind: CourseKind;
  level: CourseLevel | null;
  durationMin: number;
  monthlyPrice: number | null;
  perLessonPrice: number | null;
  includes?: string[];
  notes?: string;
};

// From schedule.md (prices exclude VAT)
const COURSE_TYPES: CourseSeed[] = [
  {
    code: "TRIAL",
    name: "Δοκιμαστικό πηλοπλαστικής",
    kind: "TRIAL",
    level: null,
    durationMin: 90,
    monthlyPrice: null,
    perLessonPrice: null,
    notes: "Δωρεάν, μόνο για νέους μαθητές και μόνο για πηλοπλαστική.",
  },
  {
    code: "POTTERY_BEG",
    name: "Πηλοπλαστική αρχάριοι",
    kind: "POTTERY",
    level: "BEGINNER",
    durationMin: 120,
    monthlyPrice: 90,
    perLessonPrice: 30,
    includes: [
      "Κουτί με την τεχνική φύλλο με συγκεκριμένες διαστάσεις και ποσότητα πηλού",
      "Μακαρόνι (κούπα ή κυλινδρικό βάζο) με συγκεκριμένη ποσότητα πηλού",
      "Τσιμπητό (3 μπολάκια) με συγκεκριμένη ποσότητα πηλού",
      "Ζύμωμα και ανακύκλωση πηλού",
      "Γυαλώματα",
      "Πυροχρώματα",
      "Χρήση συγκεκριμένων πηλών",
    ],
  },
  {
    code: "POTTERY_ADV",
    name: "Πηλοπλαστική προχωρημένοι",
    kind: "POTTERY",
    level: "ADVANCED",
    durationMin: 150,
    monthlyPrice: 120,
    perLessonPrice: 38,
    includes: [
      "Αντικείμενα χωρίς περιορισμό στις διαστάσεις, αλλά περιορισμό στα κιλά",
      "Επιλογή πηλών και γυαλιών",
      "Γεμίσματα καλουπιών",
      "Οξείδια",
    ],
  },
  {
    code: "WHEEL_BEG",
    name: "Τροχός αρχάριοι",
    kind: "WHEEL",
    level: "BEGINNER",
    durationMin: 60,
    monthlyPrice: 90,
    perLessonPrice: 30,
    notes: "1 άτομο εντός τμήματος πηλοπλαστικής.",
  },
  {
    code: "WHEEL_ADV",
    name: "Τροχός προχωρημένοι",
    kind: "WHEEL",
    level: "ADVANCED",
    durationMin: 90,
    monthlyPrice: 120,
    perLessonPrice: 38,
    notes: "Ατομικό.",
  },
  {
    code: "CHILDREN",
    name: "Παιδικό (γονέας–παιδί)",
    kind: "CHILDREN",
    level: null,
    durationMin: 60,
    monthlyPrice: 50,
    perLessonPrice: 15,
    notes: "Σάββατο: ο γονέας συνεργάζεται με το παιδί μέσω της δημιουργίας αντικειμένου.",
  },
  // Programs from the studio's ΥΠΗΡΕΣΙΕΣ sheet. They run as one-off events; prices and
  // durations are not in the sheet yet, so durations are placeholders until the studio confirms.
  {
    code: "SEMINAR_MOLDS",
    name: "Σεμινάριο καλουπιών",
    kind: "SEMINAR",
    level: null,
    durationMin: 180,
    monthlyPrice: null,
    perLessonPrice: null,
    notes: "Ανά τρίμηνο.",
  },
  {
    code: "SEMINAR_WHEEL",
    name: "Σεμινάριο τροχού",
    kind: "SEMINAR",
    level: null,
    durationMin: 180,
    monthlyPrice: null,
    perLessonPrice: null,
    notes: "Ανά τρίμηνο.",
  },
  {
    code: "SEMINAR_GLAZES",
    name: "Σεμινάριο υαλωμάτων",
    kind: "SEMINAR",
    level: null,
    durationMin: 180,
    monthlyPrice: null,
    perLessonPrice: null,
    notes: "Ανά τρίμηνο.",
  },
  {
    code: "SCHOOL_GROUP",
    name: "Εκπαιδευτικό πρόγραμμα σχολείων",
    kind: "SCHOOL_GROUP",
    level: null,
    durationMin: 120,
    monthlyPrice: null,
    perLessonPrice: null,
    notes: "Κατόπιν συνεννόησης.",
  },
  {
    code: "GROUP",
    name: "Ομαδικό πρόγραμμα",
    kind: "GROUP",
    level: null,
    durationMin: 150,
    monthlyPrice: null,
    perLessonPrice: null,
    notes: "Κατόπιν συνεννόησης (παρέες, team building).",
  },
  {
    code: "DROP_IN",
    name: "Drop-in μάθημα",
    kind: "DROP_IN",
    level: null,
    durationMin: 120,
    monthlyPrice: null,
    perLessonPrice: null,
    notes: "Μεμονωμένο μάθημα χωρίς εγγραφή.",
  },
];

type WheelSeed = { course: string; start: string; end: string; label?: string };
type SessionSeed = {
  day: number;
  course: string;
  start: string;
  end: string;
  wheel?: WheelSeed[];
};

// Weekly schedule confirmed with the studio (no classes on Wednesday or Friday)
const SCHEDULE: SessionSeed[] = [
  {
    day: TUE,
    course: "POTTERY_BEG",
    start: "11:30",
    end: "13:30",
    wheel: [
      { course: "WHEEL_BEG", start: "11:30", end: "12:30", label: "1ο τμήμα" },
      { course: "WHEEL_BEG", start: "12:30", end: "13:30", label: "2ο τμήμα" },
    ],
  },
  {
    day: TUE,
    course: "POTTERY_BEG",
    start: "19:00",
    end: "21:00",
    wheel: [
      { course: "WHEEL_BEG", start: "19:00", end: "20:00", label: "1ο τμήμα" },
      { course: "WHEEL_BEG", start: "20:00", end: "21:00", label: "2ο τμήμα" },
    ],
  },
  { day: THU, course: "POTTERY_ADV", start: "10:30", end: "13:00" },
  { day: THU, course: "POTTERY_ADV", start: "13:00", end: "15:30" },
  {
    day: THU,
    course: "POTTERY_ADV",
    start: "18:30",
    end: "21:00",
    wheel: [{ course: "WHEEL_ADV", start: "18:30", end: "20:00" }],
  },
  { day: SAT, course: "CHILDREN", start: "12:30", end: "13:30" },
  {
    day: SAT,
    course: "POTTERY_ADV",
    start: "13:30",
    end: "16:00",
    wheel: [
      { course: "WHEEL_BEG", start: "13:30", end: "14:30", label: "1ο τμήμα" },
      { course: "WHEEL_BEG", start: "15:00", end: "16:00", label: "2ο τμήμα" },
    ],
  },
  { day: SAT, course: "POTTERY_BEG", start: "16:00", end: "18:00" },
];

const SETTINGS: Record<string, unknown> = {
  annual_registration_fee: { adult: 30, child: 20 },
  multi_class_discount_percent: 10,
  wheel_count: 1,
  registration_form_urls: {
    adult:
      "https://docs.google.com/forms/d/e/1FAIpQLSdBYb_vZPaRZAwrterzS-mv_TDMRlEcBukaevsU-DJAAeCV6A/viewform",
    child:
      "https://docs.google.com/forms/d/e/1FAIpQLScqZt15bYykX0_dzBRmrN96rPby9xagYHr99ZH7AzU4jGpfUQ/viewform",
  },
  studio_contact: {
    name: "XENAKI CERAMIC ART&DESIGN",
    email: "info@ceramicdesign.gr",
    phone: "210 9764234",
    area: "Ηλιούπολη",
  },
  // Deposit asked on product orders before production starts
  order_deposit_percent: 40,
};

function assertNoWheelOverlap() {
  const wheelSlots = SCHEDULE.flatMap((s) =>
    (s.wheel ?? []).map((w) => ({
      dayOfWeek: s.day,
      startMinute: toMinutes(w.start),
      endMinute: toMinutes(w.end),
      name: `${w.course} ${s.day} ${w.start}`,
    })),
  );
  for (let i = 0; i < wheelSlots.length; i++) {
    for (let j = i + 1; j < wheelSlots.length; j++) {
      if (slotsOverlap(wheelSlots[i], wheelSlots[j])) {
        throw new Error(`Wheel slots overlap (studio has 1 wheel): ${wheelSlots[i].name} / ${wheelSlots[j].name}`);
      }
    }
  }
}

async function seedCourseTypes() {
  const ids: Record<string, string> = {};
  for (const c of COURSE_TYPES) {
    const data = {
      name: c.name,
      kind: c.kind,
      level: c.level,
      durationMin: c.durationMin,
      monthlyPrice: c.monthlyPrice,
      perLessonPrice: c.perLessonPrice,
      includes: c.includes ?? [],
      notes: c.notes ?? null,
    };
    const row = await db.courseType.upsert({
      where: { code: c.code },
      update: data,
      create: { code: c.code, ...data },
    });
    ids[c.code] = row.id;
  }
  return ids;
}

async function upsertSession(input: {
  courseTypeId: string;
  dayOfWeek: number;
  start: string;
  end: string;
  capacity: number;
  label?: string;
  parentSessionId?: string;
}) {
  const startMinute = toMinutes(input.start);
  const data = {
    endMinute: toMinutes(input.end),
    capacity: input.capacity,
    label: input.label ?? null,
    parentSessionId: input.parentSessionId ?? null,
    active: true,
  };
  return db.classSession.upsert({
    where: {
      courseTypeId_dayOfWeek_startMinute: {
        courseTypeId: input.courseTypeId,
        dayOfWeek: input.dayOfWeek,
        startMinute,
      },
    },
    update: data,
    create: { courseTypeId: input.courseTypeId, dayOfWeek: input.dayOfWeek, startMinute, ...data },
  });
}

async function seedSchedule(courseIds: Record<string, string>) {
  let count = 0;
  for (const s of SCHEDULE) {
    const parent = await upsertSession({
      courseTypeId: courseIds[s.course],
      dayOfWeek: s.day,
      start: s.start,
      end: s.end,
      capacity: CLASS_CAPACITY,
    });
    count++;
    for (const w of s.wheel ?? []) {
      await upsertSession({
        courseTypeId: courseIds[w.course],
        dayOfWeek: s.day,
        start: w.start,
        end: w.end,
        capacity: WHEEL_CAPACITY,
        label: w.label,
        parentSessionId: parent.id,
      });
      count++;
    }
  }
  return count;
}

async function seedSettings() {
  for (const [key, value] of Object.entries(SETTINGS)) {
    await db.setting.upsert({
      where: { key },
      update: { value: value as object },
      create: { key, value: value as object },
    });
  }
}

async function seedAdmin() {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) {
    console.warn("SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set, skipping admin user");
    return;
  }
  await db.user.upsert({
    where: { email },
    update: { role: "ADMIN", active: true },
    create: {
      email,
      name: "Διαχειριστής",
      role: "ADMIN",
      passwordHash: await bcrypt.hash(password, 12),
    },
  });
  console.log(`Admin login: ${email}`);
}

async function main() {
  assertNoWheelOverlap();
  const courseIds = await seedCourseTypes();
  const sessionCount = await seedSchedule(courseIds);
  await seedSettings();
  await seedAdmin();
  console.log(
    `Seeded ${COURSE_TYPES.length} course types, ${sessionCount} weekly sessions, ${Object.keys(SETTINGS).length} settings.`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
