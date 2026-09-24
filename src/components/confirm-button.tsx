"use client";

import { useFormStatus } from "react-dom";

// A one-button form for simple actions (end enrollment, delete entry) with a confirm prompt
export function ConfirmButton({
  action,
  confirm,
  children,
  className,
}: {
  action: () => Promise<void>;
  confirm: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(confirm)) e.preventDefault();
      }}
    >
      <SubmitButton className={className}>{children}</SubmitButton>
    </form>
  );
}

function SubmitButton({ children, className }: { children: React.ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={className ?? "text-xs text-stone-500 underline hover:text-red-700 disabled:opacity-50"}
    >
      {children}
    </button>
  );
}
