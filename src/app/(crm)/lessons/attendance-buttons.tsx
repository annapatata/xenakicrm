"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/forms";

type Status = "EXPECTED" | "PRESENT" | "ABSENT";

const OPTIONS: { status: Status; label: string; active: string }[] = [
  { status: "PRESENT", label: "Παρών", active: "bg-emerald-600 text-white border-emerald-600" },
  { status: "ABSENT", label: "Απών", active: "bg-red-600 text-white border-red-600" },
];

// Present/absent toggle for one student in one lesson. Clicking the active choice resets it.
export function AttendanceButtons({
  current,
  actions,
  disabled,
}: {
  current: Status;
  actions: Record<Status, (state: FormState) => Promise<FormState>>;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      {OPTIONS.map((o) => (
        <Choice
          key={o.status}
          label={o.label}
          activeClass={o.active}
          active={current === o.status}
          action={actions[current === o.status ? "EXPECTED" : o.status]}
          disabled={disabled}
        />
      ))}
    </div>
  );
}

function Choice({
  label,
  active,
  activeClass,
  action,
  disabled,
}: {
  label: string;
  active: boolean;
  activeClass: string;
  action: (state: FormState) => Promise<FormState>;
  disabled?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form action={formAction} className="contents">
      <button
        type="submit"
        disabled={disabled || pending}
        className={`rounded border px-2 py-0.5 text-xs disabled:opacity-50 ${
          active ? activeClass : "border-stone-300 bg-white text-stone-600 hover:bg-stone-100"
        }`}
      >
        {label}
      </button>
      {state?.error && <span className="basis-full text-xs text-red-700">{state.error}</span>}
    </form>
  );
}
