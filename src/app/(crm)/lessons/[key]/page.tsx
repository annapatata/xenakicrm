import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { ConfirmButton } from "@/components/confirm-button";
import { Badge, Card, EmptyState, PageHeader, Select, Stat, Table, Td, linkClass } from "@/components/ui";
import { attendsOn, getOccurrence } from "@/lib/calendar";
import { requireUser } from "@/lib/dal";
import { dateKey, formatLongDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { formatDate, fullName } from "@/lib/format";
import { COURSE_KIND_LABELS, formatTimeRange } from "@/lib/schedule";
import { AttendanceButtons } from "../attendance-buttons";
import { addEventParticipant, deleteEvent, removeGuest, setAttendance, setCancelled } from "../actions";

const ROLE_LABELS = { REGULAR: "Τακτικός", MAKEUP: "Αναπλήρωση", EVENT: "Συμμετοχή" };

export default async function LessonPage(props: PageProps<"/lessons/[key]">) {
  await requireUser();
  const { key } = await props.params;
  const occ = await getOccurrence(db, key);
  if (!occ) notFound();

  const [enrollments, attendees] = await Promise.all([
    occ.sessionId
      ? db.enrollment.findMany({
          where: { sessionId: occ.sessionId },
          include: { student: true },
        })
      : Promise.resolve([]),
    occ.lessonId
      ? db.lessonAttendee.findMany({
          where: { lessonId: occ.lessonId },
          include: {
            student: true,
            makeupFor: { include: { lesson: { include: { courseType: true } } } },
            makeup: { include: { lesson: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  const byStudent = new Map(attendees.map((a) => [a.studentId, a]));
  const regulars = enrollments
    .filter((e) => attendsOn(e, occ.date))
    .map((e) => ({ student: e.student, attendee: byStudent.get(e.studentId) }))
    .sort((a, b) => a.student.lastName.localeCompare(b.student.lastName, "el"));
  const guests = attendees.filter((a) => a.role !== "REGULAR");

  const statusActions = (studentId: string) => ({
    EXPECTED: setAttendance.bind(null, occ.key, studentId, "EXPECTED"),
    PRESENT: setAttendance.bind(null, occ.key, studentId, "PRESENT"),
    ABSENT: setAttendance.bind(null, occ.key, studentId, "ABSENT"),
  });

  const present = attendees.filter((a) => a.status === "PRESENT").length;
  const isEvent = occ.kind === "EVENT";
  const participantIds = new Set(guests.map((g) => g.studentId));
  const students = isEvent
    ? await db.student.findMany({ where: { status: "ACTIVE" }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }] })
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={
          <>
            {occ.title}
            {occ.label && <span className="text-stone-400"> ({occ.label})</span>}{" "}
            {occ.cancelled && <Badge tone="red">Ακυρώθηκε</Badge>}
            {isEvent && <Badge tone="blue">{occ.eventKind ? COURSE_KIND_LABELS[occ.eventKind] : "Εκδήλωση"}</Badge>}
          </>
        }
        subtitle={<span className="capitalize">{`${formatLongDate(occ.date)} · ${formatTimeRange(occ.startMinute, occ.endMinute)}`}</span>}
        back={{ href: `/?week=${dateKey(occ.date)}`, label: "Ημερολόγιο" }}
        actions={
          isEvent ? (
            <ConfirmButton
              action={deleteEvent.bind(null, occ.lessonId!)}
              confirm="Διαγραφή της εκδήλωσης και όλων των συμμετοχών;"
              className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm text-stone-700 hover:bg-red-50 hover:text-red-700"
            >
              Διαγραφή εκδήλωσης
            </ConfirmButton>
          ) : (
            <ActionForm
              action={setCancelled.bind(null, occ.key, !occ.cancelled)}
              submitLabel={occ.cancelled ? "Επαναφορά μαθήματος" : "Ακύρωση αυτής της ημερομηνίας"}
              pendingLabel="..."
              secondary
              confirm={occ.cancelled ? undefined : "Ακύρωση του μαθήματος μόνο για αυτή την ημερομηνία;"}
              className="flex flex-col items-end gap-1"
            />
          )
        }
      />

      <Card>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label="Θέσεις" value={`${occ.taken}/${occ.capacity}`} tone={occ.taken >= occ.capacity ? "red" : undefined} />
          {!isEvent && <Stat label="Τακτικοί" value={occ.enrolled} />}
          {!isEvent && <Stat label="Απόντες" value={occ.absent} />}
          <Stat label={isEvent ? "Συμμετοχές" : "Αναπληρώσεις"} value={occ.guests} />
          <Stat label="Παρόντες" value={present} tone={present > 0 ? "green" : undefined} />
        </div>
        {occ.cancelled && (
          <p className="mt-3 text-sm text-stone-500">Το μάθημα δεν γίνεται αυτή την ημερομηνία. Δεν χρειάζεται καταγραφή απουσιών.</p>
        )}
      </Card>

      {!isEvent && (
        <Card title="Τακτικοί μαθητές">
          <Table
            head={["Μαθητής", "Τηλέφωνο", "Παρουσία", "Αναπλήρωση"]}
            empty={regulars.length === 0 && <EmptyState>Κανείς γραμμένος αυτή την ημερομηνία.</EmptyState>}
          >
            {regulars.map(({ student, attendee }) => (
              <tr key={student.id}>
                <Td>
                  <Link href={`/students/${student.id}`} className={linkClass}>
                    {fullName(student)}
                  </Link>
                </Td>
                <Td>{student.phone ?? student.parentPhone ?? "—"}</Td>
                <Td>
                  <AttendanceButtons
                    current={attendee?.status ?? "EXPECTED"}
                    actions={statusActions(student.id)}
                    disabled={occ.cancelled}
                  />
                </Td>
                <Td>
                  {attendee?.makeup ? (
                    <Link href={`/lessons/${attendee.makeup.lesson.id}`} className={linkClass}>
                      {formatDate(attendee.makeup.lesson.date)} {formatTimeRange(attendee.makeup.lesson.startMinute, attendee.makeup.lesson.endMinute)}
                    </Link>
                  ) : attendee?.status === "ABSENT" ? (
                    <Link href={`/students/${student.id}`} className="text-xs text-amber-700 underline">
                      Χωρίς αναπλήρωση · κλείσιμο από τη σελίδα μαθητή
                    </Link>
                  ) : (
                    "—"
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}

      <Card title={isEvent ? "Συμμετέχοντες" : "Αναπληρώσεις σε αυτό το μάθημα"}>
        {isEvent && (
          <ActionForm
            action={addEventParticipant.bind(null, occ.lessonId!)}
            submitLabel="Προσθήκη"
            className="mb-4 flex flex-wrap items-end gap-3"
          >
            <Select label="Μαθητής" name="studentId" defaultValue="" className="w-72">
              <option value="" disabled>
                Επιλέξτε...
              </option>
              {students
                .filter((s) => !participantIds.has(s.id))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {fullName(s)}
                  </option>
                ))}
            </Select>
          </ActionForm>
        )}
        <Table
          head={["Μαθητής", "Τύπος", "Παρουσία", ""]}
          empty={guests.length === 0 && <EmptyState>{isEvent ? "Κανείς δηλωμένος ακόμη." : "Καμία αναπλήρωση."}</EmptyState>}
        >
          {guests.map((g) => (
            <tr key={g.id}>
              <Td>
                <Link href={`/students/${g.studentId}`} className={linkClass}>
                  {fullName(g.student)}
                </Link>
              </Td>
              <Td>
                {ROLE_LABELS[g.role]}
                {g.makeupFor && (
                  <span className="block text-xs text-stone-500">
                    για {g.makeupFor.lesson.courseType?.name} {formatDate(g.makeupFor.lesson.date)}
                  </span>
                )}
              </Td>
              <Td>
                <AttendanceButtons current={g.status} actions={statusActions(g.studentId)} disabled={occ.cancelled} />
              </Td>
              <Td className="text-right">
                <ConfirmButton action={removeGuest.bind(null, g.id)} confirm={`Αφαίρεση ${fullName(g.student)};`}>
                  Αφαίρεση
                </ConfirmButton>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
