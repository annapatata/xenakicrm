"use client";

import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";
import type { FormState } from "@/lib/forms";
import { buttonClass, secondaryButtonClass } from "@/components/ui";

type Action = (state: FormState, formData: FormData) => Promise<FormState>;

// Form wrapper for server actions: shows the returned error/success message
// and disables the submit button while saving (so a double click can't save twice).
// Submits via a transition instead of <form action> so React doesn't clear what
// the user typed when validation fails; the form is reset only after a success.
export function ActionForm({
  action,
  submitLabel,
  pendingLabel = "Αποθήκευση...",
  secondary,
  confirm,
  className,
  children,
}: {
  action: Action;
  submitLabel: string;
  pendingLabel?: string;
  secondary?: boolean;
  confirm?: string;
  className?: string;
  children?: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form
      ref={formRef}
      className={className ?? "space-y-4"}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        if (confirm && !window.confirm(confirm)) return;
        const formData = new FormData(e.currentTarget);
        startTransition(() => formAction(formData));
      }}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={secondary ? secondaryButtonClass : buttonClass}>
          {pending ? pendingLabel : submitLabel}
        </button>
        {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
        {state?.ok && !pending && <p className="text-sm text-emerald-700">{state.ok}</p>}
      </div>
    </form>
  );
}
