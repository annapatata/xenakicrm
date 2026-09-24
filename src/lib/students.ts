import "server-only";
import { db } from "@/lib/db";

// Balance = sum of ledger entries (positive = the student owes the studio)
export async function getBalances(studentIds: string[]): Promise<Map<string, number>> {
  if (studentIds.length === 0) return new Map();
  const rows = await db.balanceEntry.groupBy({
    by: ["studentId"],
    where: { studentId: { in: studentIds } },
    _sum: { amount: true },
  });
  return new Map(rows.map((r) => [r.studentId, Number(r._sum.amount ?? 0)]));
}

// Active sessions with their current occupancy, for enrollment pickers
export async function getSessionOptions() {
  const sessions = await db.classSession.findMany({
    where: { active: true },
    include: {
      courseType: true,
      _count: { select: { enrollments: { where: { status: "ACTIVE" } } } },
    },
    orderBy: [{ dayOfWeek: "asc" }, { startMinute: "asc" }],
  });
  return sessions.map((s) => ({
    id: s.id,
    dayOfWeek: s.dayOfWeek,
    startMinute: s.startMinute,
    endMinute: s.endMinute,
    label: s.label,
    courseName: s.courseType.name,
    capacity: s.capacity,
    taken: s._count.enrollments,
    isWheel: s.parentSessionId !== null,
  }));
}
