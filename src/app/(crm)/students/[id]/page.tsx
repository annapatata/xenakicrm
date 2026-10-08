import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { ConfirmButton } from "@/components/confirm-button";
import {
  Badge,
  Card,
  DetailList,
  EmptyState,
  Field,
  LinkButton,
  PageHeader,
  Select,
  Stat,
  Table,
  Td,
  secondaryButtonClass,
} from "@/components/ui";
import { StudentCalendar } from "@/components/student-calendar";
import { LEDGER_LABELS } from "@/lib/billing";
import type { Occurrence } from "@/lib/calendar";
import { requireUser } from "@/lib/dal";
import { formatWeekdayShort, isPeriod } from "@/lib/dates";
import { db } from "@/lib/db";
import { getStudentMonth } from "@/lib/student-calendar";
import { EmailHistory } from "../../email/email-history";
import { bookMakeup, clearAbsence, recordAbsence } from "../../lessons/actions";
import { AbsenceTools } from "./absence-tools";
import { formatDate, formatMoney, formatPeriod, fullName, todayInput } from "@/lib/format";
import { DAY_NAMES, formatTimeRange } from "@/lib/schedule";
import {
  GOAL_LABELS,
  REFERRAL_LABELS,
  SHOW_WORK_LABELS,
  STUDENT_STATUS_LABELS,
  missingChildInfo,
  trialStatus,
} from "@/lib/student-rules";
import { getSessionOptions } from "@/lib/students";
import {
  addLedgerEntry,
  chargeMonth,
  chargeRegistration,
  deleteLedgerEntry,
  deleteStudent,
  endEnrollment,
  enrollStudent,
  setContacted,
} from "../actions";

const BILLING_LABELS = { MONTHLY: "Μηνιαία", PER_LESSON: "Ανά μάθημα" };

export default async function StudentPage(props: PageProps<"/students/[id]">) {
  const user = await requireUser();
  const { id } = await props.params;

  const student = await db.student.findUnique({
    where: { id },
    include: {
      enrollments: {
        include: { session: { include: { courseType: true } } },
        orderBy: [{ status: "asc" }, { startDate: "desc" }],
      },
      balanceEntries: { orderBy: [{ date: "desc" }, { createdAt: "desc" }] },
      trialLessons: { select: { date: true, outcome: true } },
    },
  });
  if (!student) notFound();

  const trial = trialStatus(student.seasons, student.trialLessons);
  const missingInfo = missingChildInfo(student);
  // Profile fields are only listed when filled in, to keep the card short for most students
  const profileItems = (
    [
      ["Τηλέφωνο 2", student.phone2],
      ["Έκτακτη ανάγκη", [student.emergencyName, student.emergencyPhone, student.emergencyPhone2].filter(Boolean).join(" · ")],
      ["Αλλεργίες", student.allergies],
      ["Από πού μας έμαθε", student.referralSource && REFERRAL_LABELS[student.referralSource]],
      ["Στόχος", student.goal && GOAL_LABELS[student.goal]],
      ["Εμπειρία", student.experience],
      ["Προβολή έργων", student.showWork && SHOW_WORK_LABELS[student.showWork]],
      ["Επάγγελμα", student.occupation],
      ["Social media", student.socialHandle],
    ] as [string, string | null][]
  ).filter(([, value]) => value);

  const sessions = await getSessionOptions();
  const balance = student.balanceEntries.reduce((sum, e) => sum + Number(e.amount), 0);
  const active = student.enrollments.filter((e) => e.status === "ACTIVE");
  const past = student.enrollments.filter((e) => e.status !== "ACTIVE");
  const enrolledSessionIds = new Set(active.map((e) => e.sessionId));
  const today = todayInput();
  const hasMonthly = active.some((e) => e.billingMode === "MONTHLY");
  // Newest first, so staff can see what is already charged before pressing a button
  const chargedMonths = [
    ...new Set(student.balanceEntries.filter((e) => e.type === "MONTHLY_FEE" && e.period).map((e) => e.period!)),
  ].sort().reverse();
  const registrationYears = new Set(
    student.balanceEntries.filter((e) => e.type === "ANNUAL_REGISTRATION" && e.period).map((e) => e.period!),
  );
  const thisYear = today.slice(0, 4);

  // Calendar month shown (?month=2026-10), defaults to the current month
  const sp = await props.searchParams;
  const period = isPeriod(sp.month) ? sp.month : today.slice(0, 7);
  const { lessons, makeupSlots } = await getStudentMonth(id, period);
  const lessonLabel = (o: Occurrence) =>
    `${formatWeekdayShort(o.date)} ${formatDate(o.date)} ${formatTimeRange(o.startMinute, o.endMinute)} · ${o.title}${o.label ? ` (${o.label})` : ""}`;
  const absenceLessonOptions = lessons
    .filter((l) => l.role === "REGULAR" && !l.occ.cancelled && l.status !== "ABSENT")
    .map((l) => ({ key: l.occ.key, label: lessonLabel(l.occ), courseTypeId: l.occ.courseTypeId!, sessionId: l.occ.sessionId! }));
  const slotOptions = makeupSlots.map((o) => ({
    key: o.key,
    label: lessonLabel(o),
    courseTypeId: o.courseTypeId!,
    sessionId: o.sessionId!,
    taken: o.taken,
    capacity: o.capacity,
  }));
  const absences = lessons
    .filter((l) => l.role === "REGULAR" && l.status === "ABSENT" && l.attendeeId)
    .map((l) => ({
      id: l.attendeeId!,
      lessonKey: l.occ.key,
      label: lessonLabel(l.occ),
      courseTypeId: l.occ.courseTypeId!,
      sessionId: l.occ.sessionId!,
      notes: l.notes,
      makeup: l.makeup
        ? {
            key: l.makeup.key,
            label: `${formatWeekdayShort(l.makeup.date)} ${formatDate(l.makeup.date)} ${formatTimeRange(l.makeup.startMinute, l.makeup.endMinute)} · ${l.makeup.title}`,
          }
        : null,
      bookAction: bookMakeup.bind(null, l.attendeeId!),
      clearAction: clearAbsence.bind(null, l.attendeeId!),
    }));
  const monthStats = {
    lessons: lessons.filter((l) => l.role === "REGULAR" && !l.occ.cancelled).length,
    present: lessons.filter((l) => l.status === "PRESENT").length,
    absent: absences.length,
    makeups: lessons.filter((l) => l.role === "MAKEUP").length,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={
          <>
            {fullName(student)}{" "}
            {student.isChild && <Badge tone="blue">Παιδί</Badge>} {student.status !== "ACTIVE" && <Badge tone={student.status === "INTERESTED" ? "amber" : "gray"}>{STUDENT_STATUS_LABELS[student.status]}</Badge>}{" "}
            {missingInfo.length > 0 && <Badge tone="amber">Λείπουν: {missingInfo.join(", ")}</Badge>}
          </>
        }
        subtitle={`Εγγραφή από ${formatDate(student.registrationDate)}`}
        back={{ href: "/students", label: "Μαθητές" }}
        actions={
          <>
            {student.email && (
              <LinkButton href={`/email/new?student=${id}`} secondary>
                ✉ Email
              </LinkButton>
            )}
            <LinkButton href={`/students/${id}/edit`} secondary>
              Επεξεργασία
            </LinkButton>
            {user.role === "ADMIN" && (
              <ConfirmButton
                action={deleteStudent.bind(null, id)}
                confirm={`Οριστική διαγραφή του μαθητή ${fullName(student)} μαζί με τις εγγραφές, τις παρουσίες και την καρτέλα πληρωμών του;`}
                className={`${secondaryButtonClass} text-red-700 hover:bg-red-50`}
              >
                Διαγραφή
              </ConfirmButton>
            )}
          </>
        }
      />

      {student.status === "INTERESTED" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <span>
            Ενδιαφερόμενος ·{" "}
            {student.contactedAt ? `έγινε επικοινωνία στις ${formatDate(student.contactedAt)}` : "δεν έχει γίνει επικοινωνία ακόμα"}
            . Με την πρώτη εγγραφή σε τμήμα γίνεται ενεργός μαθητής.
          </span>
          <form action={setContacted.bind(null, id, !student.contactedAt)}>
            <button className={secondaryButtonClass}>
              {student.contactedAt ? "Αναίρεση επικοινωνίας" : "Έγινε επικοινωνία"}
            </button>
          </form>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Στοιχεία">
          <DetailList
            items={[
              ["Τηλέφωνο", student.phone],
              ["Email", student.email],
              ["Γέννηση", student.birthdate ? formatDate(student.birthdate) : null],
              ["Διεύθυνση", [student.address, student.area, student.zipCode].filter(Boolean).join(", ")],
              ...(student.isChild || student.parentName
                ? ([
                    ["Γονέας", student.parentName],
                    ["Τηλ. γονέα", student.parentPhone],
                  ] as [string, string | null][])
                : []),
              ...profileItems,
              ["Σεζόν", student.seasons.join(", ")],
              [
                "Δοκιμαστικό",
                trial.lastTrial
                  ? `Έγινε στις ${formatDate(trial.lastTrial)}`
                  : trial.eligible
                    ? "Δικαιούται δωρεάν δοκιμαστικό"
                    : "Όχι (παλιός μαθητής)",
              ],
              ["Σημειώσεις", student.notes],
            ]}
          />
        </Card>

        <Card title="Λογαριασμός">
          <div className="mb-4 grid grid-cols-2 gap-4">
            <Stat
              label={balance > 0 ? "Οφειλή" : balance < 0 ? "Πίστωση" : "Υπόλοιπο"}
              value={formatMoney(Math.abs(balance))}
              tone={balance > 0 ? "red" : balance < 0 ? "green" : undefined}
            />
            <Stat label="Ενεργά τμήματα" value={active.length} />
          </div>
          <div className="space-y-4 border-t border-stone-100 pt-4">
            {hasMonthly ? (
              <div className="space-y-1">
                <ActionForm
                  action={chargeMonth.bind(null, id)}
                  submitLabel="Χρέωση μήνα"
                  pendingLabel="Χρέωση..."
                  secondary
                  className="flex flex-wrap items-end gap-3"
                >
                  <Field label="Μήνας" name="period" type="month" defaultValue={today.slice(0, 7)} className="w-44" />
                </ActionForm>
                <p className="text-xs text-stone-500">
                  {chargedMonths.length > 0
                    ? `Έχουν χρεωθεί: ${chargedMonths.slice(0, 3).map(formatPeriod).join(", ")}`
                    : "Δεν έχει χρεωθεί ακόμη κανένας μήνας."}
                </p>
              </div>
            ) : (
              <p className="text-sm text-stone-500">
                Δεν υπάρχουν ενεργά μηνιαία τμήματα. Τα μαθήματα ανά μάθημα καταχωρούνται στις κινήσεις.
              </p>
            )}
            <div className="space-y-1">
              <ActionForm
                action={chargeRegistration.bind(null, id)}
                submitLabel="Χρέωση ετήσιας εγγραφής"
                pendingLabel="Χρέωση..."
                secondary
                className="flex flex-wrap items-end gap-3"
              >
                <Field label="Έτος" name="year" type="number" defaultValue={thisYear} className="w-28" />
              </ActionForm>
              <p className="text-xs text-stone-500">
                {registrationYears.has(thisYear)
                  ? `Η εγγραφή ${thisYear} έχει ήδη χρεωθεί.`
                  : `Η εγγραφή ${thisYear} δεν έχει χρεωθεί (${student.isChild ? "20" : "30"} €).`}
              </p>
            </div>
            <p className="text-xs text-stone-500">
              Η χρέωση μήνα περνά τη συνδρομή κάθε μηνιαίου τμήματος, με έκπτωση 10% όταν είναι πάνω από ένα.
            </p>
          </div>
        </Card>

        <Card title="Νέα εγγραφή σε τμήμα">
          <ActionForm action={enrollStudent.bind(null, id)} submitLabel="Εγγραφή" pendingLabel="Εγγραφή...">
            <Select label="Τμήμα" name="sessionId" required defaultValue="">
              <option value="" disabled>
                Επιλέξτε...
              </option>
              {sessions.map((s) => {
                const full = s.taken >= s.capacity;
                const enrolled = enrolledSessionIds.has(s.id);
                return (
                  <option key={s.id} value={s.id} disabled={full || enrolled}>
                    {DAY_NAMES[s.dayOfWeek]} {formatTimeRange(s.startMinute, s.endMinute)} · {s.isWheel ? "↳ " : ""}
                    {s.courseName}
                    {s.label ? ` (${s.label})` : ""} · {s.taken}/{s.capacity}
                    {full ? " · γεμάτο" : ""}
                    {enrolled ? " · ήδη γραμμένος" : ""}
                  </option>
                );
              })}
            </Select>
            <div className="grid grid-cols-2 gap-3">
              <Select label="Χρέωση" name="billingMode" defaultValue="MONTHLY">
                <option value="MONTHLY">Μηνιαία</option>
                <option value="PER_LESSON">Ανά μάθημα</option>
              </Select>
              <Field label="Από" name="startDate" type="date" required defaultValue={today} />
            </div>
          </ActionForm>
        </Card>
      </div>

      <EmailHistory kind="student" id={id} email={student.email} />

      <Card title="Ημερολόγιο, παρουσίες & αναπληρώσεις">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,24rem)_1fr]">
          <div className="space-y-4">
            <StudentCalendar studentId={id} period={period} today={today} lessons={lessons} />
            <div className="grid grid-cols-4 gap-2 border-t border-stone-100 pt-3">
              <Stat label="Μαθήματα" value={monthStats.lessons} />
              <Stat label="Παρών" value={monthStats.present} tone={monthStats.present ? "green" : undefined} />
              <Stat label="Απουσίες" value={monthStats.absent} tone={monthStats.absent ? "red" : undefined} />
              <Stat label="Αναπλ." value={monthStats.makeups} />
            </div>
          </div>
          <div>
            <h3 className="mb-1 text-sm font-semibold">Απουσίες & αναπληρώσεις · {formatPeriod(period)}</h3>
            <p className="mb-3 text-xs text-stone-500">
              Η αναπλήρωση γίνεται μέσα στον ίδιο μήνα, σε άλλο τμήμα του ίδιου μαθήματος, εφόσον υπάρχει θέση εκείνη τη μέρα.
            </p>
            <AbsenceTools
              recordAction={recordAbsence.bind(null, id)}
              lessons={absenceLessonOptions}
              slots={slotOptions}
              absences={absences}
            />
          </div>
        </div>
      </Card>

      <Card title="Τμήματα">
        <Table
          head={["Τμήμα", "Ημέρα & ώρα", "Χρέωση", "Από", "Έως", ""]}
          empty={student.enrollments.length === 0 && <EmptyState>Δεν έχει εγγραφεί σε τμήμα.</EmptyState>}
        >
          {[...active, ...past].map((e) => (
            <tr key={e.id} className={e.status === "ACTIVE" ? "" : "text-stone-400"}>
              <Td>
                {e.session.courseType.name}
                {e.session.label && <span className="text-stone-400"> ({e.session.label})</span>}
              </Td>
              <Td>
                {DAY_NAMES[e.session.dayOfWeek]} {formatTimeRange(e.session.startMinute, e.session.endMinute)}
              </Td>
              <Td>{BILLING_LABELS[e.billingMode]}</Td>
              <Td>{formatDate(e.startDate)}</Td>
              <Td>{e.status === "ACTIVE" ? <Badge tone="green">Ενεργή</Badge> : formatDate(e.endDate)}</Td>
              <Td className="text-right">
                {e.status === "ACTIVE" && (
                  <ConfirmButton
                    action={endEnrollment.bind(null, e.id)}
                    confirm={`Λήξη εγγραφής στο τμήμα ${e.session.courseType.name};`}
                  >
                    Λήξη
                  </ConfirmButton>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="Κινήσεις λογαριασμού">
        <ActionForm
          action={addLedgerEntry.bind(null, id)}
          submitLabel="Καταχώριση"
          className="mb-5 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-6"
        >
          <Select label="Τύπος" name="type" defaultValue="PAYMENT">
            <option value="PAYMENT">Πληρωμή</option>
            <option value="LESSON_FEE">Μάθημα (ανά μάθημα)</option>
            <option value="MONTHLY_FEE">Μηνιαία συνδρομή</option>
            <option value="ANNUAL_REGISTRATION">Ετήσια εγγραφή</option>
            <option value="DISCOUNT">Έκπτωση</option>
            <option value="ADJUSTMENT">Διόρθωση</option>
          </Select>
          <Field label="Ποσό (€)" name="amount" inputMode="decimal" required placeholder="0,00" />
          <Select label="Διόρθωση" name="direction" defaultValue="charge">
            <option value="charge">+ χρέωση</option>
            <option value="credit">− πίστωση</option>
          </Select>
          <Field label="Ημερομηνία" name="date" type="date" required defaultValue={today} />
          <Field label="Περιγραφή" name="description" className="lg:col-span-2" />
        </ActionForm>

        <Table
          head={["Ημερομηνία", "Τύπος", "Περιγραφή", "Ποσό", ""]}
          empty={student.balanceEntries.length === 0 && <EmptyState>Δεν υπάρχουν κινήσεις.</EmptyState>}
        >
          {student.balanceEntries.map((e) => {
            const amount = Number(e.amount);
            return (
              <tr key={e.id}>
                <Td>{formatDate(e.date)}</Td>
                <Td>{LEDGER_LABELS[e.type]}</Td>
                <Td>{e.description ?? "—"}</Td>
                <Td className={`whitespace-nowrap ${amount < 0 ? "text-emerald-700" : ""}`}>
                  {amount > 0 ? "+" : ""}
                  {formatMoney(amount)}
                </Td>
                <Td className="text-right">
                  {user.role === "ADMIN" && (
                    <ConfirmButton action={deleteLedgerEntry.bind(null, e.id)} confirm="Διαγραφή κίνησης;">
                      Διαγραφή
                    </ConfirmButton>
                  )}
                </Td>
              </tr>
            );
          })}
        </Table>
        <p className="mt-2 text-xs text-stone-500">
          Οι χρεώσεις αυξάνουν την οφειλή (+), οι πληρωμές και οι εκπτώσεις τη μειώνουν (−).
        </p>
      </Card>
    </div>
  );
}
