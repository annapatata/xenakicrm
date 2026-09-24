import Link from "next/link";
import { dateKey, daysBetween, isoWeekday, monthBounds, shiftPeriod } from "@/lib/dates";
import { formatPeriod } from "@/lib/format";
import { formatMinutes, formatTimeRange } from "@/lib/schedule";
import type { StudentLesson } from "@/lib/student-calendar";

const WEEKDAYS = ["Δε", "Τρ", "Τε", "Πε", "Πα", "Σα", "Κυ"];

function tone(l: StudentLesson): { dot: string; label: string } {
  if (l.occ.cancelled) return { dot: "bg-stone-300", label: "ακυρώθηκε" };
  if (l.role === "MAKEUP") return { dot: "bg-sky-500", label: "αναπλήρωση" };
  if (l.role === "EVENT") return { dot: "bg-violet-500", label: "εκδήλωση" };
  if (l.status === "ABSENT") return { dot: "bg-red-500", label: l.makeup ? "απουσία (με αναπλήρωση)" : "απουσία" };
  if (l.status === "PRESENT") return { dot: "bg-emerald-600", label: "παρών" };
  return { dot: "bg-emerald-300", label: "μάθημα" };
}

// Small month view for one student: a coloured dot per lesson, linking to the lesson
export function StudentCalendar({
  studentId,
  period,
  today,
  lessons,
}: {
  studentId: string;
  period: string;
  today: string;
  lessons: StudentLesson[];
}) {
  const { start, end } = monthBounds(period);
  const days = daysBetween(start, end);
  const leadingBlanks = isoWeekday(start) - 1;

  return (
    <div className="w-full max-w-sm">
      <div className="mb-2 flex items-center justify-between">
        <Link href={`/students/${studentId}?month=${shiftPeriod(period, -1)}`} className="rounded px-2 py-0.5 text-stone-600 hover:bg-stone-100" aria-label="Προηγούμενος μήνας">
          ←
        </Link>
        <span className="text-sm font-semibold">{formatPeriod(period)}</span>
        <Link href={`/students/${studentId}?month=${shiftPeriod(period, 1)}`} className="rounded px-2 py-0.5 text-stone-600 hover:bg-stone-100" aria-label="Επόμενος μήνας">
          →
        </Link>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs">
        {WEEKDAYS.map((w) => (
          <div key={w} className="py-1 text-stone-400">
            {w}
          </div>
        ))}
        {Array.from({ length: leadingBlanks }, (_, i) => (
          <div key={`blank-${i}`} />
        ))}
        {days.map((day) => {
          const key = dateKey(day);
          const dayLessons = lessons.filter((l) => l.occ.dateKey === key);
          const regular = dayLessons.some((l) => l.role === "REGULAR" && !l.occ.cancelled && l.status !== "ABSENT");
          const absent = dayLessons.some((l) => l.status === "ABSENT");
          const guest = dayLessons.some((l) => l.role !== "REGULAR");
          const bg = absent && !regular ? "bg-red-50" : regular ? "bg-emerald-50" : guest ? "bg-sky-50" : "";
          return (
            <div
              key={key}
              className={`flex min-h-11 flex-col items-center rounded p-0.5 ${bg} ${
                key === today ? "ring-2 ring-stone-800" : ""
              }`}
            >
              <span className={dayLessons.length ? "font-medium" : "text-stone-400"}>{day.getUTCDate()}</span>
              <span className="mt-0.5 flex flex-wrap justify-center gap-0.5">
                {dayLessons.map((l) => {
                  const t = tone(l);
                  return (
                    <Link
                      key={l.occ.key}
                      href={`/lessons/${l.occ.key}`}
                      title={`${l.occ.title} ${formatTimeRange(l.occ.startMinute, l.occ.endMinute)} · ${t.label}`}
                      aria-label={`${l.occ.title} ${formatMinutes(l.occ.startMinute)}, ${t.label}`}
                      className={`block h-2.5 w-2.5 rounded-full ${t.dot} hover:ring-2 hover:ring-stone-400`}
                    />
                  );
                })}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-stone-500">
        <Dot className="bg-emerald-300" label="μάθημα" />
        <Dot className="bg-emerald-600" label="παρών" />
        <Dot className="bg-red-500" label="απουσία" />
        <Dot className="bg-sky-500" label="αναπλήρωση" />
        <Dot className="bg-violet-500" label="εκδήλωση" />
      </div>
    </div>
  );
}

function Dot({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className={`inline-block h-2 w-2 rounded-full ${className}`} />
      {label}
    </span>
  );
}
