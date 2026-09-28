import Link from "next/link";
import { WeekCalendar } from "@/components/week-calendar";
import { getOccurrences } from "@/lib/calendar";
import { requireUser } from "@/lib/dal";
import { addDays, fromKey, isDateKey, startOfWeek } from "@/lib/dates";
import { db } from "@/lib/db";
import { formatMoney, todayInput } from "@/lib/format";

export default async function DashboardPage(props: PageProps<"/">) {
  const user = await requireUser();
  const sp = await props.searchParams;
  const today = todayInput();
  const weekStart = startOfWeek(fromKey(isDateKey(sp.week) ? sp.week : today));

  const [occurrences, students, buyers, openOrders, balances, ordersWithNotes] = await Promise.all([
    getOccurrences(db, { from: weekStart, to: addDays(weekStart, 6) }),
    db.student.count({ where: { status: "ACTIVE" } }),
    db.buyer.count(),
    db.order.count({ where: { status: { in: ["CONFIRMED", "READY"] } } }),
    db.balanceEntry.groupBy({ by: ["studentId"], _sum: { amount: true } }),
    db.order.count({ where: { todoNotes: { some: { doneAt: null } } } }),
  ]);

  const owing = balances.filter((b) => Number(b._sum.amount ?? 0) > 0);
  const totalOwed = owing.reduce((sum, b) => sum + Number(b._sum.amount), 0);

  const stats = [
    { label: "Ενεργοί μαθητές", value: students, href: "/students" },
    { label: `Οφειλές μαθητών (${owing.length})`, value: formatMoney(totalOwed), href: "/students" },
    { label: "Αγοραστές", value: buyers, href: "/buyers" },
    { label: "Ανοιχτές παραγγελίες", value: openOrders, href: "/orders?status=open" },
    { label: "📌 Παραγγελίες με εκκρεμότητα", value: ordersWithNotes, href: "/orders?status=notes" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Καλώς ήρθες, {user.name}</h1>
        <p className="text-stone-500">Xenaki Ceramic Art & Design · Ηλιούπολη</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {stats.map((s) => (
          <Link
            key={s.label}
            href={s.href}
            className="rounded-lg border border-stone-200 bg-white px-4 py-3 hover:border-stone-400"
          >
            <p className="text-xs text-stone-500">{s.label}</p>
            <p className="text-xl font-semibold">{s.value}</p>
          </Link>
        ))}
      </div>

      <WeekCalendar weekStart={weekStart} today={today} occurrences={occurrences} />
    </div>
  );
}
