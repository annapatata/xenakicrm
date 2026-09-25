import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { Badge, EmptyState, LinkButton, PageHeader, SearchBar, Table, Td, inputClass, linkClass } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { previousSeason, seasonOf } from "@/lib/dates";
import { formatMoney, fullName, parseDateInput, todayInput } from "@/lib/format";
import { getBalances } from "@/lib/students";

const STATUS_FILTERS = { active: "Ενεργοί", inactive: "Ανενεργοί", all: "Όλοι" } as const;

const SEASON_FILTERS = {
  any: "Όλες οι σεζόν",
  both: "Πέρσι & φέτος",
  current: "Φέτος",
  lastOnly: "Πέρσι, όχι φέτος",
} as const;

export default async function StudentsPage(props: PageProps<"/students">) {
  await requireUser();
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const status = typeof sp.status === "string" && sp.status in STATUS_FILTERS ? sp.status : "active";
  const season = typeof sp.season === "string" && sp.season in SEASON_FILTERS ? sp.season : "any";
  const current = seasonOf(parseDateInput(todayInput()));
  const last = previousSeason(current);

  const where: Prisma.StudentWhereInput = {};
  if (status !== "all") where.active = status === "active";
  if (season === "both") where.seasons = { hasEvery: [last, current] };
  if (season === "current") where.seasons = { has: current };
  if (season === "lastOnly") where.AND = [{ seasons: { has: last } }, { NOT: { seasons: { has: current } } }];
  if (q) {
    where.OR = [
      { firstName: { contains: q, mode: "insensitive" } },
      { lastName: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
      { phone: { contains: q } },
      { parentName: { contains: q, mode: "insensitive" } },
    ];
  }

  const students = await db.student.findMany({
    where,
    include: { _count: { select: { enrollments: { where: { status: "ACTIVE" } } } } },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });
  const balances = await getBalances(students.map((s) => s.id));

  return (
    <div>
      <PageHeader
        title="Μαθητές"
        subtitle={`${students.length} ${students.length === 1 ? "μαθητής" : "μαθητές"}`}
        actions={<LinkButton href="/students/new">+ Νέος μαθητής</LinkButton>}
      />
      <SearchBar placeholder="Όνομα, email, τηλέφωνο..." q={q}>
        <select name="status" defaultValue={status} className={`${inputClass} w-auto`}>
          {Object.entries(STATUS_FILTERS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select name="season" defaultValue={season} className={`${inputClass} w-auto`}>
          {Object.entries(SEASON_FILTERS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </SearchBar>

      <Table
        head={["Ονοματεπώνυμο", "Τηλέφωνο", "Email", "Σεζόν", "Τμήματα", "Υπόλοιπο"]}
        empty={students.length === 0 && <EmptyState>Δεν βρέθηκαν μαθητές.</EmptyState>}
      >
        {students.map((s) => {
          const balance = balances.get(s.id) ?? 0;
          return (
            <tr key={s.id} className="hover:bg-stone-50">
              <Td>
                <Link href={`/students/${s.id}`} className={linkClass}>
                  {fullName(s)}
                </Link>
                {s.isChild && (
                  <span className="ml-2">
                    <Badge tone="blue">Παιδί</Badge>
                  </span>
                )}
                {!s.active && (
                  <span className="ml-2">
                    <Badge>Ανενεργός</Badge>
                  </span>
                )}
              </Td>
              <Td>{s.phone ?? s.parentPhone ?? "—"}</Td>
              <Td>{s.email ?? "—"}</Td>
              <Td className="whitespace-nowrap">{s.seasons.join(", ") || "—"}</Td>
              <Td>{s._count.enrollments}</Td>
              <Td className={balance > 0 ? "font-medium text-red-700" : balance < 0 ? "text-emerald-700" : ""}>
                {formatMoney(balance)}
              </Td>
            </tr>
          );
        })}
      </Table>
    </div>
  );
}
