import Link from "next/link";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";

export default async function DashboardPage() {
  const user = await requireUser();

  const [students, sessions, buyers, openLeads] = await Promise.all([
    db.student.count({ where: { active: true } }),
    // Classes only; wheel slots run inside them
    db.classSession.count({ where: { active: true, parentSessionId: null } }),
    db.buyer.count(),
    db.lead.count({ where: { status: { in: ["NEW", "CONTACTED", "TRIAL_BOOKED"] } } }),
  ]);

  const stats = [
    { label: "Ενεργοί μαθητές", value: students, href: "/students" },
    { label: "Εβδομαδιαία τμήματα", value: sessions, href: "/classes" },
    { label: "Αγοραστές", value: buyers, href: "/buyers" },
    { label: "Ανοιχτά leads", value: openLeads, href: "/inbox" },
  ];

  return (
    <div>
      <h1 className="mb-1 text-2xl font-semibold">Καλώς ήρθες, {user.name}</h1>
      <p className="mb-8 text-stone-500">Xenaki Ceramic Art & Design · Ηλιούπολη</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <Link
            key={s.label}
            href={s.href}
            className="rounded-lg border border-stone-200 bg-white p-5 hover:border-stone-400"
          >
            <p className="text-sm text-stone-500">{s.label}</p>
            <p className="mt-1 text-3xl font-semibold">{s.value}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
