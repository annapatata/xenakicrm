import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { ConfirmButton } from "@/components/confirm-button";
import { Badge, Card, Field, PageHeader, Select } from "@/components/ui";
import type { Task } from "@/generated/prisma/client";
import { requireUser } from "@/lib/dal";
import { addDays, dateKey, formatLongDate, fromKey, isDateKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, parseDateInput, todayInput } from "@/lib/format";
import { DAY_NAMES } from "@/lib/schedule";
import { PRIORITY_LABELS, PRIORITY_ORDER, TASK_CATEGORIES, ensureRecurringTasks } from "@/lib/tasks";
import {
  addRecurringTask,
  addTask,
  deleteRecurringTask,
  deleteTask,
  postponeTask,
  setRecurringActive,
  setTaskDone,
} from "./actions";

const byPriority = (a: Task, b: Task) =>
  PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || a.createdAt.getTime() - b.createdAt.getTime();

export default async function TodoPage(props: PageProps<"/todo">) {
  await requireUser();
  const sp = await props.searchParams;
  const today = todayInput();
  const key = isDateKey(sp.date) ? sp.date : today;
  const day = fromKey(key);
  const isToday = key === today;

  await ensureRecurringTasks(day);
  const [tasks, overdue, recurring, ordersWithNotes] = await Promise.all([
    db.task.findMany({ where: { dueDate: day } }),
    // Unfinished tasks from earlier days carry over to today
    isToday
      ? db.task.findMany({ where: { dueDate: { lt: day }, doneAt: null }, orderBy: { dueDate: "asc" } })
      : Promise.resolve([] as Task[]),
    db.recurringTask.findMany({ orderBy: [{ active: "desc" }, { createdAt: "asc" }] }),
    db.order.count({ where: { todoNotes: { some: { doneAt: null } } } }),
  ]);
  const pending = tasks.filter((t) => !t.doneAt).sort(byPriority);
  const done = tasks.filter((t) => t.doneAt).sort((a, b) => a.doneAt!.getTime() - b.doneAt!.getTime());
  const total = tasks.length + overdue.length;

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title="To-do"
        subtitle={
          <span className="capitalize">
            {formatLongDate(day)} · {done.length}/{total} ολοκληρώθηκαν
          </span>
        }
        actions={
          <div className="flex items-center gap-2">
            <Link href={`/todo?date=${dateKey(addDays(day, -1))}`} className="rounded px-2 py-1 text-stone-600 hover:bg-stone-200" aria-label="Προηγούμενη μέρα">
              ←
            </Link>
            <Link href="/todo" className="rounded border border-stone-300 px-2 py-0.5 text-sm text-stone-600 hover:bg-stone-100">
              Σήμερα
            </Link>
            <Link href={`/todo?date=${dateKey(addDays(day, 1))}`} className="rounded px-2 py-1 text-stone-600 hover:bg-stone-200" aria-label="Επόμενη μέρα">
              →
            </Link>
          </div>
        }
      />

      {ordersWithNotes > 0 && (
        <Link
          href="/orders?status=notes"
          className="block rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900 hover:bg-amber-100"
        >
          📌 {ordersWithNotes} {ordersWithNotes === 1 ? "παραγγελία έχει" : "παραγγελίες έχουν"} εκκρεμότητα →
        </Link>
      )}

      <Card>
        <ActionForm action={addTask} submitLabel="+ Προσθήκη" className="grid items-end gap-3 sm:grid-cols-[1fr_9rem_10rem_9rem_auto]">
          <Field label="Νέα εργασία" name="text" required placeholder="π.χ. Γέμισμα κλιβάνου" />
          <Select label="Προτεραιότητα" name="priority" defaultValue="NORMAL">
            {Object.entries(PRIORITY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <Field label="Κατηγορία" name="category" list="task-categories" />
          <Field label="Ημέρα" name="dueDate" type="date" required defaultValue={key} />
          <span />
        </ActionForm>
        <datalist id="task-categories">
          {TASK_CATEGORIES.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </Card>

      {overdue.length > 0 && (
        <Card title={`Από προηγούμενες μέρες (${overdue.length})`}>
          <TaskList tasks={overdue} showDate />
        </Card>
      )}

      <Card title={isToday ? "Σήμερα" : formatDate(day)}>
        {pending.length === 0 && done.length === 0 ? (
          <p className="text-sm text-stone-500">Δεν υπάρχουν εργασίες για αυτή τη μέρα.</p>
        ) : (
          <TaskList tasks={[...pending, ...done]} />
        )}
      </Card>

      <details className="rounded-lg border border-stone-200 bg-white p-5">
        <summary className="cursor-pointer font-semibold">Επαναλαμβανόμενες εργασίες ({recurring.filter((r) => r.active).length})</summary>
        <p className="mt-2 mb-4 text-xs text-stone-500">
          Εμφανίζονται μόνες τους στις μέρες που επιλέγετε. Χωρίς επιλεγμένη μέρα = κάθε μέρα.
        </p>
        {recurring.length > 0 && (
          <ul className="mb-5 space-y-2 text-sm">
            {recurring.map((r) => (
              <li key={r.id} className={`flex flex-wrap items-center justify-between gap-3 ${r.active ? "" : "text-stone-400"}`}>
                <span>
                  {r.text}{" "}
                  <span className="text-xs text-stone-500">
                    · {r.weekdays.length === 0 ? "κάθε μέρα" : r.weekdays.map((d) => DAY_NAMES[d].slice(0, 3)).join(", ")}
                    {r.category && ` · ${r.category}`}
                  </span>{" "}
                  {r.priority === "HIGH" && <Badge tone="red">Υψηλή</Badge>}
                  {!r.active && <Badge>Σε παύση</Badge>}
                </span>
                <span className="flex items-center gap-3">
                  <form action={setRecurringActive.bind(null, r.id, !r.active)}>
                    <button type="submit" className="text-xs text-stone-500 underline hover:text-stone-900">
                      {r.active ? "Παύση" : "Ενεργοποίηση"}
                    </button>
                  </form>
                  <ConfirmButton action={deleteRecurringTask.bind(null, r.id)} confirm={`Διαγραφή της επαναλαμβανόμενης εργασίας «${r.text}»;`}>
                    Διαγραφή
                  </ConfirmButton>
                </span>
              </li>
            ))}
          </ul>
        )}
        <ActionForm action={addRecurringTask} submitLabel="+ Επαναλαμβανόμενη" secondary className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_9rem_10rem]">
            <Field label="Εργασία" name="text" required placeholder="π.χ. Έλεγχος θερμοκρασίας κλιβάνου" />
            <Select label="Προτεραιότητα" name="priority" defaultValue="NORMAL">
              {Object.entries(PRIORITY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
            <Field label="Κατηγορία" name="category" list="task-categories" />
          </div>
          <fieldset className="flex flex-wrap gap-3 text-sm">
            {[1, 2, 3, 4, 5, 6, 7].map((d) => (
              <label key={d} className="flex items-center gap-1">
                <input type="checkbox" name="weekdays" value={d} className="h-4 w-4 accent-stone-800" />
                {DAY_NAMES[d]}
              </label>
            ))}
          </fieldset>
        </ActionForm>
      </details>
    </div>
  );
}

function TaskList({ tasks, showDate }: { tasks: Task[]; showDate?: boolean }) {
  const today = parseDateInput(todayInput());
  return (
    <ul className="divide-y divide-stone-100">
      {tasks.map((t) => (
        <li key={t.id} className="flex flex-wrap items-start justify-between gap-3 py-2">
          <div className="flex items-start gap-3">
            <form action={setTaskDone.bind(null, t.id, !t.doneAt)}>
              <button
                type="submit"
                aria-label={t.doneAt ? "Επαναφορά" : "Ολοκλήρωση"}
                className={`mt-0.5 flex h-5 w-5 items-center justify-center rounded border text-xs ${
                  t.doneAt ? "border-emerald-600 bg-emerald-600 text-white" : "border-stone-400 hover:border-emerald-600"
                }`}
              >
                {t.doneAt ? "✓" : ""}
              </button>
            </form>
            <div className={t.doneAt ? "text-stone-400 line-through" : ""}>
              <p className="text-sm">
                {t.priority === "HIGH" && !t.doneAt && <span className="mr-1">🔴</span>}
                {t.text}
                {t.recurringTaskId && <span className="ml-1 text-xs text-stone-400" title="Επαναλαμβανόμενη">↻</span>}
              </p>
              <p className="text-xs text-stone-500">
                {[
                  showDate && `από ${formatDate(t.dueDate)}`,
                  t.category,
                  t.priority === "LOW" && "χαμηλή προτεραιότητα",
                  t.doneAt && `έγινε από ${t.doneBy ?? "—"} ${formatDateTime(t.doneAt)}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {!t.doneAt && !t.recurringTaskId && (
              <form action={postponeTask.bind(null, t.id)}>
                <button type="submit" className="text-xs text-stone-500 underline hover:text-stone-900">
                  {t.dueDate > today ? "→ Επόμενη μέρα" : "→ Αύριο"}
                </button>
              </form>
            )}
            <ConfirmButton action={deleteTask.bind(null, t.id)} confirm={`Διαγραφή της εργασίας «${t.text}»;`}>
              Διαγραφή
            </ConfirmButton>
          </div>
        </li>
      ))}
    </ul>
  );
}
