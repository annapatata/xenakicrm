"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Αρχική" },
  { href: "/classes", label: "Τμήματα" },
  { href: "/students", label: "Μαθητές" },
  { href: "/buyers", label: "Αγοραστές" },
  { href: "/orders", label: "Παραγγελίες" },
  { href: "/products", label: "Προϊόντα" },
  { href: "/inbox", label: "Εισερχόμενα" },
];

export function NavLinks() {
  const pathname = usePathname();

  return (
    <nav className="flex flex-col gap-1">
      {LINKS.map((link) => {
        const active = link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            className={`rounded-md px-3 py-2 text-sm ${
              active ? "bg-stone-800 font-medium text-white" : "text-stone-700 hover:bg-stone-200"
            }`}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
