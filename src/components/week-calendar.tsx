import Link from "next/link";
import type { Occurrence } from "@/lib/calendar";
import { addDays, dateKey, daysBetween, formatShortDate, formatWeekdayShort } from "@/lib/dates";
import { formatMinutes, formatTimeRange } from "@/lib/schedule";

const KIND_STYLES: Record<Occurrence["kind"], string> = {
  POTTERY: "border-l-amber-500 bg-amber-50",
  WHEEL: "border-l-sky-500 bg-sky-50",
  CHILDREN: "border-l-rose-400 bg-rose-50",
  TRIAL: "border-l-stone-400 bg-stone-50",
  EVENT: "border-l-violet-500 bg-violet-50",
  SEMINAR: "border-l-emerald-500 bg-emerald-50",
  SCHOOL_GROUP: "border-l-orange-500 bg-orange-50",
  GROUP: "border-l-teal-500 bg-teal-50",
  DROP_IN: "border-l-fuchsia-500 bg-fuchsia-50",
};

export function WeekCalendar({
  weekStart,
  today,
  occurrences,
}: {
  weekStart: Date;
  today: string;
  occurrences: Occurrence[];
}) {
  const days = daysBetween(weekStart, addDays(weekStart, 6));
  const weekEnd = days[6];
  const prev = dateKey(addDays(weekStart, -7));
  const next = dateKey(addDays(weekStart, 7));

  return (
    <section className="rounded-lg border border-stone-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 px-4 py-3">
        <div className="flex items-center gap-2">
          <Link href={`/?week=${prev}`} className="rounded px-2 py-1 text-stone-600 hover:bg-stone-100" aria-label="Προηγούμενη εβδομάδα">
            ←
          </Link>
          <h2 className="font-semibold">
            {formatShortDate(weekStart)} – {formatShortDate(weekEnd)} {weekEnd.getUTCFullYear()}
          </h2>
          <Link href={`/?week=${next}`} className="rounded px-2 py-1 text-stone-600 hover:bg-stone-100" aria-label="Επόμενη εβδομάδα">
            →
          </Link>
          <Link href="/" className="ml-1 rounded border border-stone-300 px-2 py-0.5 text-xs text-stone-600 hover:bg-stone-100">
            Σήμερα
          </Link>
        </div>
        <Link
          href={`/lessons/new?date=${dateKey(weekStart) <= today && today <= dateKey(weekEnd) ? today : dateKey(weekStart)}`}
          className="rounded-md bg-stone-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-700"
        >
          + Εκδήλωση
        </Link>
      </div>

      <div className="grid grid-cols-1 divide-y divide-stone-100 md:grid-cols-7 md:divide-x md:divide-y-0">
        {days.map((day) => {
          const key = dateKey(day);
          const dayOccs = occurrences.filter((o) => o.dateKey === key);
          const tops = dayOccs.filter((o) => !o.parentSessionId);
          const isToday = key === today;
          return (
            <div key={key} className={`min-h-28 p-2 ${isToday ? "bg-amber-50/40" : ""}`}>
              <div className="mb-2 flex items-baseline gap-1 text-sm">
                <span className="font-medium capitalize">{formatWeekdayShort(day)}</span>
                <span
                  className={
                    isToday ? "rounded-full bg-stone-800 px-1.5 text-xs font-semibold text-white" : "text-stone-500"
                  }
                >
                  {day.getUTCDate()}
                </span>
              </div>
              <ul className="space-y-1.5">
                {tops.map((o) => (
                  <li key={o.key}>
                    <OccurrenceBlock occ={o} />
                    {dayOccs
                      .filter((c) => c.parentSessionId && c.parentSessionId === o.sessionId)
                      .map((c) => (
                        <div key={c.key} className="mt-1 ml-2">
                          <OccurrenceBlock occ={c} compact />
                        </div>
                      ))}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-4 border-t border-stone-200 px-4 py-2 text-xs text-stone-500">
        <Legend className="bg-amber-500" label="Πηλοπλαστική" />
        <Legend className="bg-sky-500" label="Τροχός" />
        <Legend className="bg-rose-400" label="Παιδικό" />
        <Legend className="bg-emerald-500" label="Σεμινάριο" />
        <Legend className="bg-orange-500" label="Σχολική ομάδα" />
        <Legend className="bg-teal-500" label="Ομαδικό" />
        <Legend className="bg-fuchsia-500" label="Drop-in" />
        <Legend className="bg-violet-500" label="Άλλη εκδήλωση" />
        <span>Αριθμός = θέσεις που καλύπτονται εκείνη τη μέρα / χωρητικότητα</span>
      </div>
    </section>
  );
}

function OccurrenceBlock({ occ, compact }: { occ: Occurrence; compact?: boolean }) {
  const full = occ.taken >= occ.capacity;
  return (
    <Link
      href={`/lessons/${occ.key}`}
      className={`block rounded border-l-4 px-2 py-1 text-xs hover:brightness-95 ${KIND_STYLES[occ.eventKind ?? occ.kind]} ${
        occ.cancelled ? "opacity-50" : ""
      }`}
      title={`${occ.title} ${formatTimeRange(occ.startMinute, occ.endMinute)}`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="font-medium text-stone-700">
          {compact ? formatTimeRange(occ.startMinute, occ.endMinute) : formatMinutes(occ.startMinute)}
        </span>
        {occ.cancelled ? (
          <span className="text-red-700">Ακύρωση</span>
        ) : (
          <span className={full ? "font-semibold text-red-700" : "text-stone-600"}>
            {occ.taken}/{occ.capacity}
          </span>
        )}
      </div>
      <div className={`truncate text-stone-800 ${occ.cancelled ? "line-through" : ""}`}>
        {compact ? occ.title.replace(/ αρχάριοι| προχωρημένοι/, "") : occ.title}
      </div>
    </Link>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className={`inline-block h-2.5 w-2.5 rounded-sm ${className}`} />
      {label}
    </span>
  );
}
