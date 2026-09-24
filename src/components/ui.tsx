import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

// Shared styling for the CRM screens (server-safe, no hooks)

export const inputClass =
  "w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm focus:border-stone-500 focus:outline-none";

export const buttonClass =
  "inline-flex items-center justify-center rounded-md bg-stone-800 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-60";

export const secondaryButtonClass =
  "inline-flex items-center justify-center rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-60";

export const linkClass = "text-stone-900 underline decoration-stone-300 hover:decoration-stone-900";

export function PageHeader({
  title,
  subtitle,
  back,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  back?: { href: string; label: string };
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6">
      {back && (
        <Link href={back.href} className="mb-2 inline-block text-sm text-stone-500 hover:text-stone-900">
          ← {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-stone-500">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  );
}

export function LinkButton({
  href,
  children,
  secondary,
}: {
  href: string;
  children: ReactNode;
  secondary?: boolean;
}) {
  return (
    <Link href={href} className={secondary ? secondaryButtonClass : buttonClass}>
      {children}
    </Link>
  );
}

export function Card({ title, actions, children }: { title?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-stone-200 bg-white p-5">
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="font-semibold">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

type FieldProps = ComponentProps<"input"> & { label: string; name: string; hint?: string };

export function Field({ label, hint, className, ...props }: FieldProps) {
  return (
    <label className={`block space-y-1 ${className ?? ""}`}>
      <span className="block text-sm font-medium">
        {label}
        {props.required && <span className="text-red-700"> *</span>}
      </span>
      <input className={inputClass} {...props} />
      {hint && <span className="block text-xs text-stone-500">{hint}</span>}
    </label>
  );
}

export function TextArea({
  label,
  className,
  ...props
}: ComponentProps<"textarea"> & { label: string; name: string }) {
  return (
    <label className={`block space-y-1 ${className ?? ""}`}>
      <span className="block text-sm font-medium">{label}</span>
      <textarea className={inputClass} rows={3} {...props} />
    </label>
  );
}

export function Select({
  label,
  className,
  children,
  ...props
}: ComponentProps<"select"> & { label: string; name: string }) {
  return (
    <label className={`block space-y-1 ${className ?? ""}`}>
      <span className="block text-sm font-medium">
        {label}
        {props.required && <span className="text-red-700"> *</span>}
      </span>
      <select className={inputClass} {...props}>
        {children}
      </select>
    </label>
  );
}

export function Checkbox({ label, ...props }: ComponentProps<"input"> & { label: string; name: string }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" className="h-4 w-4 accent-stone-800" {...props} />
      {label}
    </label>
  );
}

export function Table({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
      <table className="w-full text-sm">
        <thead className="bg-stone-50 text-left text-stone-500">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="whitespace-nowrap px-4 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">{children}</tbody>
      </table>
      {empty}
    </div>
  );
}

export function Td({ children, className }: { children: ReactNode; className?: string }) {
  return <td className={`px-4 py-2 align-top ${className ?? ""}`}>{children}</td>;
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="px-4 py-8 text-center text-sm text-stone-400">{children}</p>;
}

const BADGE_TONES = {
  gray: "bg-stone-100 text-stone-700",
  green: "bg-emerald-100 text-emerald-800",
  red: "bg-red-100 text-red-800",
  amber: "bg-amber-100 text-amber-800",
  blue: "bg-sky-100 text-sky-800",
};

export function Badge({ tone = "gray", children }: { tone?: keyof typeof BADGE_TONES; children: ReactNode }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium ${BADGE_TONES[tone]}`}>
      {children}
    </span>
  );
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: "red" | "green" }) {
  const color = tone === "red" ? "text-red-700" : tone === "green" ? "text-emerald-700" : "";
  return (
    <div>
      <p className="text-xs text-stone-500">{label}</p>
      <p className={`text-lg font-semibold ${color}`}>{value}</p>
    </div>
  );
}

// GET form for list pages; keeps other filters via hidden inputs
export function SearchBar({
  placeholder,
  q,
  children,
}: {
  placeholder: string;
  q?: string;
  children?: ReactNode;
}) {
  return (
    <form className="mb-4 flex flex-wrap items-end gap-2">
      <input name="q" defaultValue={q} placeholder={placeholder} className={`${inputClass} max-w-xs`} />
      {children}
      <button type="submit" className={secondaryButtonClass}>
        Αναζήτηση
      </button>
    </form>
  );
}

export function DetailList({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
      {items.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-stone-500">{label}</dt>
          <dd>{value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
