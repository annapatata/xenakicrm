"use client";

import Link from "next/link";
import { useState } from "react";
import { ActionForm } from "@/components/action-form";
import { ConfirmButton } from "@/components/confirm-button";
import { inputClass } from "@/components/ui";
import type { FormState } from "@/lib/forms";

export type LessonOption = { key: string; label: string; courseTypeId: string; sessionId: string };
export type SlotOption = LessonOption & { taken: number; capacity: number };
export type AbsenceItem = {
  id: string;
  lessonKey: string;
  label: string;
  courseTypeId: string;
  sessionId: string;
  notes: string | null;
  makeup: { key: string; label: string } | null;
  bookAction: (state: FormState, formData: FormData) => Promise<FormState>;
  clearAction: () => Promise<void>;
};

type Action = (state: FormState, formData: FormData) => Promise<FormState>;

// Makeup rules: same course type, a different session, same month (the slot list is already
// limited to the viewed month), with a free place. The server re-checks all of these.
function slotsFor(slots: SlotOption[], lesson: { courseTypeId: string; sessionId: string } | undefined) {
  if (!lesson) return [];
  return slots.filter((s) => s.courseTypeId === lesson.courseTypeId && s.sessionId !== lesson.sessionId);
}

function SlotSelect({ slots, name = "makeup", allowNone }: { slots: SlotOption[]; name?: string; allowNone?: boolean }) {
  return (
    <select name={name} className={inputClass} defaultValue="" required={!allowNone}>
      <option value="" disabled={!allowNone}>
        {allowNone ? "— Χωρίς αναπλήρωση ακόμη —" : "Επιλέξτε μάθημα..."}
      </option>
      {slots.map((s) => {
        const full = s.taken >= s.capacity;
        return (
          <option key={s.key} value={s.key} disabled={full}>
            {s.label} · {s.taken}/{s.capacity}
            {full ? " · γεμάτο" : ""}
          </option>
        );
      })}
    </select>
  );
}

export function AbsenceTools({
  recordAction,
  lessons,
  slots,
  absences,
}: {
  recordAction: Action;
  lessons: LessonOption[];
  slots: SlotOption[];
  absences: AbsenceItem[];
}) {
  const [lessonKey, setLessonKey] = useState("");
  const chosen = lessons.find((l) => l.key === lessonKey);
  const available = slotsFor(slots, chosen);

  return (
    <div className="space-y-5">
      {lessons.length > 0 ? (
        <ActionForm action={recordAction} submitLabel="Καταχώριση απουσίας" className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            <label className="block space-y-1">
              <span className="block text-sm font-medium">Μάθημα που χάνεται</span>
              <select
                name="lesson"
                className={inputClass}
                value={lessonKey}
                onChange={(e) => setLessonKey(e.target.value)}
                required
              >
                <option value="" disabled>
                  Επιλέξτε...
                </option>
                {lessons.map((l) => (
                  <option key={l.key} value={l.key}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="block text-sm font-medium">Αναπλήρωση (προαιρετικά)</span>
              {/* Re-mount when the lesson changes so the previous choice is cleared */}
              <SlotSelect key={lessonKey} slots={available} allowNone />
            </label>
          </div>
          {chosen && available.length === 0 && (
            <p className="text-xs text-amber-700">
              Δεν υπάρχει άλλο τμήμα του ίδιου τύπου μέσα στον μήνα για αναπλήρωση.
            </p>
          )}
          <input name="notes" placeholder="Σημείωση (π.χ. ειδοποίησε τηλεφωνικά)" className={inputClass} />
        </ActionForm>
      ) : (
        <p className="text-sm text-stone-500">Δεν υπάρχουν άλλα μαθήματα αυτόν τον μήνα για καταγραφή απουσίας.</p>
      )}

      {absences.length > 0 && (
        <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200">
          {absences.map((a) => {
            const options = slotsFor(slots, a);
            return (
              <li key={a.id} className="space-y-2 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-medium text-red-700">Απουσία:</span>{" "}
                    <Link href={`/lessons/${a.lessonKey}`} className="underline decoration-stone-300">
                      {a.label}
                    </Link>
                    {a.notes && <span className="text-stone-500"> · {a.notes}</span>}
                  </div>
                  <ConfirmButton action={a.clearAction} confirm="Αναίρεση της απουσίας (και της αναπλήρωσης);">
                    Αναίρεση
                  </ConfirmButton>
                </div>
                {a.makeup ? (
                  <p>
                    <span className="font-medium text-sky-700">Αναπλήρωση:</span>{" "}
                    <Link href={`/lessons/${a.makeup.key}`} className="underline decoration-stone-300">
                      {a.makeup.label}
                    </Link>
                  </p>
                ) : (
                  <p className="text-amber-700">Χωρίς αναπλήρωση ακόμη</p>
                )}
                {options.length > 0 && (
                  <ActionForm
                    action={a.bookAction}
                    submitLabel={a.makeup ? "Αλλαγή" : "Κλείσιμο αναπλήρωσης"}
                    secondary
                    className="flex flex-wrap items-center gap-2 [&>select]:max-w-md"
                  >
                    <SlotSelect slots={options} />
                  </ActionForm>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
