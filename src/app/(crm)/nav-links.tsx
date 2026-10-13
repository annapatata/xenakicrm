"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Αρχική" },
  { href: "/todo", label: "To-do" },
  { href: "/classes", label: "Τμήματα" },
  { href: "/students", label: "Μαθητές" },
  { href: "/buyers", label: "Αγοραστές" },
  { href: "/orders", label: "Παραγγελίες" },
  { href: "/products", label: "Προϊόντα" },
  { href: "/display", label: "Έκθεση" },
  { href: "/money", label: "Οικονομικά", adminOnly: true },
  { href: "/inbox", label: "Εισερχόμενα" },
  { href: "/campaigns", label: "Μαζικά email" },
  { href: "/templates", label: "Πρότυπα email" },
];

export function NavLinks({ badges = {}, admin = false }: { badges?: Record<string, number>; admin?: boolean }) {
  const pathname = usePathname();

  return (
    <nav className="flex flex-col gap-1">
      {LINKS.filter((link) => admin || !link.adminOnly).map((link) => {
        const active = link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            className={`flex items-center justify-between rounded-md px-3 py-2 text-sm ${
              active ? "bg-stone-800 font-medium text-white" : "text-stone-700 hover:bg-stone-200"
            }`}
          >
            {link.label}
            {badges[link.href] ? (
              <span className="rounded-full bg-amber-500 px-1.5 text-xs font-semibold text-white">{badges[link.href]}</span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
