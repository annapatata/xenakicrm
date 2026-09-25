import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { COURSE_KIND_LABELS, DAY_NAMES, EVENT_COURSE_KINDS, STUDIO_DAYS, formatTimeRange } from "@/lib/schedule";

const activeEnrollments = {
  _count: { select: { enrollments: { where: { status: "ACTIVE" as const } } } },
};

function formatPrice(value: { toString(): string } | null) {
  return value === null ? "—" : `${value.toString().replace(/\.00$/, "")}€`;
}

export default async function ClassesPage() {
  await requireUser();

  const [sessions, courseTypes] = await Promise.all([
    db.classSession.findMany({
      where: { active: true, parentSessionId: null },
      include: {
        courseType: true,
        ...activeEnrollments,
        childSessions: {
          where: { active: true },
          include: { courseType: true, ...activeEnrollments },
          orderBy: { startMinute: "asc" },
        },
      },
      orderBy: [{ dayOfWeek: "asc" }, { startMinute: "asc" }],
    }),
    db.courseType.findMany({ where: { active: true }, orderBy: { code: "asc" } }),
  ]);
  const weeklyTypes = courseTypes.filter((c) => !EVENT_COURSE_KINDS.includes(c.kind));
  const eventTypes = courseTypes.filter((c) => EVENT_COURSE_KINDS.includes(c.kind));

  return (
    <div className="space-y-10">
      <section>
        <h1 className="mb-1 text-2xl font-semibold">Εβδομαδιαίο πρόγραμμα</h1>
        <p className="mb-6 text-sm text-stone-500">
          Πληρότητα = ενεργές εγγραφές / χωρητικότητα. Ο τροχός είναι 1 άτομο μέσα στο τμήμα
          πηλοπλαστικής.
        </p>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {STUDIO_DAYS.map((day) => {
            const daySessions = sessions.filter((s) => s.dayOfWeek === day);
            return (
              <div key={day} className="rounded-lg border border-stone-200 bg-white p-4">
                <h2 className="mb-3 font-semibold">{DAY_NAMES[day]}</h2>
                {daySessions.length === 0 && (
                  <p className="text-sm text-stone-400">Δεν υπάρχουν τμήματα</p>
                )}
                <ul className="space-y-3">
                  {daySessions.map((s) => {
                    const totalCapacity =
                      s.capacity + s.childSessions.reduce((sum, c) => sum + c.capacity, 0);
                    return (
                      <li key={s.id} className="rounded-md bg-stone-50 p-3">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-medium">{s.courseType.name}</span>
                          <Occupancy used={s._count.enrollments} capacity={s.capacity} />
                        </div>
                        <p className="text-sm text-stone-500">
                          {formatTimeRange(s.startMinute, s.endMinute)}
                          {s.childSessions.length > 0 && ` · έως ${totalCapacity} άτομα συνολικά`}
                        </p>
                        {s.childSessions.length > 0 && (
                          <ul className="mt-2 space-y-1 border-l-2 border-stone-200 pl-3">
                            {s.childSessions.map((c) => (
                              <li key={c.id} className="flex justify-between gap-2 text-sm">
                                <span>
                                  {c.courseType.name} {formatTimeRange(c.startMinute, c.endMinute)}
                                  {c.label && <span className="text-stone-400"> ({c.label})</span>}
                                </span>
                                <Occupancy used={c._count.enrollments} capacity={c.capacity} />
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-xl font-semibold">Τμήματα & τιμές</h2>
        <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 text-left text-stone-500">
              <tr>
                <th className="px-4 py-2 font-medium">Τμήμα</th>
                <th className="px-4 py-2 font-medium">Διάρκεια</th>
                <th className="px-4 py-2 font-medium">Μήνας</th>
                <th className="px-4 py-2 font-medium">Μάθημα</th>
              </tr>
            </thead>
            <tbody>
              {weeklyTypes.map((c) => (
                <tr key={c.id} className="border-t border-stone-100">
                  <td className="px-4 py-2">{c.name}</td>
                  <td className="px-4 py-2">{c.durationMin}′</td>
                  <td className="px-4 py-2">{formatPrice(c.monthlyPrice)}</td>
                  <td className="px-4 py-2">
                    {c.kind === "TRIAL" ? "Δωρεάν" : formatPrice(c.perLessonPrice)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-stone-500">Οι τιμές είναι χωρίς ΦΠΑ.</p>
      </section>

      <section>
        <h2 className="mb-1 text-xl font-semibold">Σεμινάρια & ομάδες</h2>
        <p className="mb-3 text-sm text-stone-500">
          Δεν έχουν σταθερή ώρα: μπαίνουν στο ημερολόγιο ως εκδηλώσεις με την αντίστοιχη κατηγορία.
        </p>
        <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 text-left text-stone-500">
              <tr>
                <th className="px-4 py-2 font-medium">Πρόγραμμα</th>
                <th className="px-4 py-2 font-medium">Κατηγορία</th>
                <th className="px-4 py-2 font-medium">Διάρκεια</th>
                <th className="px-4 py-2 font-medium">Τιμή</th>
              </tr>
            </thead>
            <tbody>
              {eventTypes.map((c) => (
                <tr key={c.id} className="border-t border-stone-100">
                  <td className="px-4 py-2">{c.name}</td>
                  <td className="px-4 py-2">{COURSE_KIND_LABELS[c.kind]}</td>
                  <td className="px-4 py-2">{c.durationMin}′</td>
                  <td className="px-4 py-2">
                    {c.perLessonPrice === null ? "Κατόπιν συνεννόησης" : formatPrice(c.perLessonPrice)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Occupancy({ used, capacity }: { used: number; capacity: number }) {
  const full = used >= capacity;
  return (
    <span
      className={`shrink-0 rounded px-2 py-0.5 text-xs font-medium ${
        full ? "bg-red-100 text-red-800" : "bg-emerald-100 text-emerald-800"
      }`}
    >
      {used}/{capacity}
    </span>
  );
}
