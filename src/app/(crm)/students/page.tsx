import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { Badge, EmptyState, LinkButton, PageHeader, SearchBar, Table, Td, inputClass, linkClass } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { previousSeason, seasonOf } from "@/lib/dates";
import { formatDate, formatDateTime, formatMoney, fullName, parseDateInput, todayInput } from "@/lib/format";
import { getBalances } from "@/lib/students";
import { setContacted } from "./actions";

// "Όλοι" = active and inactive; interested people have their own tab
const TABS = {
  active: { label: "Ενεργοί", where: { status: "ACTIVE" } },
  inactive: { label: "Ανενεργοί", where: { status: "INACTIVE" } },
  interested: { label: "Ενδιαφερόμενοι", where: { status: "INTERESTED" } },
  all: { label: "Όλοι", where: { status: { in: ["ACTIVE", "INACTIVE"] } } },
} satisfies Record<string, { label: string; where: Prisma.StudentWhereInput }>;

type Tab = keyof typeof TABS;

const CONTACT_FILTERS = { any: "Όλοι", no: "Χωρίς επικοινωνία", yes: "Έγινε επικοινωνία" } as const;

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
  const tab: Tab = typeof sp.status === "string" && sp.status in TABS ? (sp.status as Tab) : "active";
  const contact = typeof sp.contact === "string" && sp.contact in CONTACT_FILTERS ? sp.contact : "any";
  const season = typeof sp.season === "string" && sp.season in SEASON_FILTERS ? sp.season : "any";
  const current = seasonOf(parseDateInput(todayInput()));
  const last = previousSeason(current);

  const where: Prisma.StudentWhereInput = { ...TABS[tab].where };
  if (tab === "interested" && contact !== "any") where.contactedAt = contact === "yes" ? { not: null } : null;
  if (tab !== "interested" && season === "both") where.seasons = { hasEvery: [last, current] };
  if (tab !== "interested" && season === "current") where.seasons = { has: current };
  if (tab !== "interested" && season === "lastOnly") where.AND = [{ seasons: { has: last } }, { NOT: { seasons: { has: current } } }];
  if (q) {
    where.OR = [
      { firstName: { contains: q, mode: "insensitive" } },
      { lastName: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
      { phone: { contains: q } },
      { parentName: { contains: q, mode: "insensitive" } },
    ];
  }

  const [students, counts] = await Promise.all([
    db.student.findMany({
      where,
      include: {
        _count: { select: { enrollments: { where: { status: "ACTIVE" } } } },
        // Interested tab: the email that brought them in
        messages: tab === "interested" ? { orderBy: { receivedAt: "desc" }, take: 1 } : false,
      },
      orderBy: tab === "interested" ? [{ createdAt: "desc" }] : [{ lastName: "asc" }, { firstName: "asc" }],
    }),
    Promise.all((Object.keys(TABS) as Tab[]).map(async (t) => [t, await db.student.count({ where: TABS[t].where })] as const)),
  ]);
  const countOf = Object.fromEntries(counts) as Record<Tab, number>;
  const balances = tab === "interested" ? new Map<string, number>() : await getBalances(students.map((s) => s.id));

  return (
    <div>
      <PageHeader
        title="Μαθητές"
        subtitle={`${students.length} ${students.length === 1 ? "μαθητής" : "μαθητές"}`}
        actions={<LinkButton href="/students/new">+ Νέος μαθητής</LinkButton>}
      />
      <nav className="mb-4 flex flex-wrap gap-1 border-b border-stone-200">
        {(Object.keys(TABS) as Tab[]).map((t) => (
          <Link
            key={t}
            href={t === "active" ? "/students" : `/students?status=${t}`}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${
              t === tab ? "border-stone-800 font-medium" : "border-transparent text-stone-500 hover:text-stone-800"
            }`}
          >
            {TABS[t].label} <span className="text-stone-400">({countOf[t]})</span>
          </Link>
        ))}
      </nav>

      <SearchBar placeholder="Όνομα, email, τηλέφωνο..." q={q}>
        <input type="hidden" name="status" value={tab} />
        {tab === "interested" ? (
          <select name="contact" defaultValue={contact} className={`${inputClass} w-auto`}>
            {Object.entries(CONTACT_FILTERS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        ) : (
          <select name="season" defaultValue={season} className={`${inputClass} w-auto`}>
            {Object.entries(SEASON_FILTERS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        )}
      </SearchBar>

      {tab === "interested" ? (
        <Table
          head={["Ονοματεπώνυμο", "Email", "Τηλέφωνο", "Ενδιαφέρον", "Επικοινωνία"]}
          empty={students.length === 0 && <EmptyState>Δεν υπάρχουν ενδιαφερόμενοι.</EmptyState>}
        >
          {students.map((s) => {
            const message = s.messages?.[0];
            return (
              <tr key={s.id} className="hover:bg-stone-50">
                <Td>
                  <Link href={`/students/${s.id}`} className={linkClass}>
                    {fullName(s)}
                  </Link>
                  <div className="text-xs text-stone-400">από {formatDate(s.createdAt)}</div>
                </Td>
                <Td>{s.email ?? "—"}</Td>
                <Td>{s.phone ?? "—"}</Td>
                <Td>
                  {message ? (
                    <>
                      <Link href={`/inbox/${message.id}`} className={linkClass}>
                        {message.subject ?? "(χωρίς θέμα)"}
                      </Link>
                      <div className="text-xs text-stone-400">{formatDateTime(message.receivedAt)}</div>
                    </>
                  ) : (
                    "—"
                  )}
                </Td>
                <Td>
                  <div className="flex flex-wrap items-center gap-2">
                    {s.contactedAt ? (
                      <Badge tone="green">Ναι · {formatDate(s.contactedAt)}</Badge>
                    ) : (
                      <Badge tone="amber">Όχι ακόμα</Badge>
                    )}
                    <form action={setContacted.bind(null, s.id, !s.contactedAt)}>
                      <button className="text-xs text-stone-500 underline hover:text-stone-800">
                        {s.contactedAt ? "αναίρεση" : "έγινε επικοινωνία"}
                      </button>
                    </form>
                  </div>
                </Td>
              </tr>
            );
          })}
        </Table>
      ) : (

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
                {tab === "all" && s.status === "INACTIVE" && (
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
      )}
    </div>
  );
}
