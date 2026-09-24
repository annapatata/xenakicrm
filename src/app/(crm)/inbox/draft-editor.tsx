"use client";

import { startTransition, useActionState, useState } from "react";
import { buttonClass, inputClass, secondaryButtonClass } from "@/components/ui";
import type { FormState } from "@/lib/forms";

type Action = (state: FormState, formData: FormData) => Promise<FormState>;

// Edit a reply, then save it or send it. Sending asks for confirmation and saves the edits first.
export function DraftEditor({
  to,
  subject,
  body,
  saveAction,
  sendAction,
  sendEnabled,
}: {
  to: string;
  subject: string;
  body: string;
  saveAction: Action;
  sendAction: Action;
  sendEnabled: boolean;
}) {
  const [values, setValues] = useState({ subject, body });
  const [saveState, save, saving] = useActionState(saveAction, undefined);
  const [sendState, send, sending] = useActionState(sendAction, undefined);
  const [last, setLast] = useState<"save" | "send">("save");
  const busy = saving || sending;

  const submit = (which: "save" | "send") => {
    const fd = new FormData();
    fd.set("subject", values.subject);
    fd.set("body", values.body);
    setLast(which);
    startTransition(() => (which === "send" ? send : save)(fd));
  };
  // Show the result of whichever button was pressed last
  const state = last === "send" ? sendState : saveState;

  return (
    <div className="space-y-3">
      <p className="text-sm">
        <span className="text-stone-500">Προς:</span> {to}
      </p>
      <label className="block space-y-1">
        <span className="block text-sm font-medium">Θέμα</span>
        <input
          className={inputClass}
          value={values.subject}
          onChange={(e) => setValues((v) => ({ ...v, subject: e.target.value }))}
        />
      </label>
      <label className="block space-y-1">
        <span className="block text-sm font-medium">Κείμενο</span>
        <textarea
          className={`${inputClass} font-mono text-[13px] leading-relaxed`}
          rows={22}
          value={values.body}
          onChange={(e) => setValues((v) => ({ ...v, body: e.target.value }))}
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={buttonClass}
          disabled={busy || !sendEnabled}
          title={sendEnabled ? undefined : "Η αποστολή είναι απενεργοποιημένη (MAIL_SEND_ENABLED=false)"}
          onClick={() => {
            if (window.confirm(`Αποστολή της απάντησης στο ${to};`)) submit("send");
          }}
        >
          {sending ? "Αποστολή..." : "Αποστολή"}
        </button>
        <button type="button" className={secondaryButtonClass} disabled={busy} onClick={() => submit("save")}>
          {saving ? "Αποθήκευση..." : "Αποθήκευση"}
        </button>
        {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
        {state?.ok && !busy && <p className="text-sm text-emerald-700">{state.ok}</p>}
      </div>
    </div>
  );
}
