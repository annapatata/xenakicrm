import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { ConfirmButton } from "@/components/confirm-button";
import { Badge, Card, EmptyState, Field, PageHeader, Select, Stat, Table, Td, linkClass } from "@/components/ui";
import { requireAdmin } from "@/lib/dal";
import { isPeriod, periodOf, shiftPeriod } from "@/lib/dates";
import { formatDate, formatMoney, formatPeriod, parseDateInput, todayInput } from "@/lib/format";
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  SOURCE_LABELS,
  getMonth,
  getMonthlyOverview,
  type Source,
} from "@/lib/money";
import { PAYMENT_METHOD_LABELS } from "@/lib/orders";
import { addMoneyEntry, deleteMoneyEntry } from "./actions";

const SOURCE_TONES = { STUDENTS: "blue", ORDERS: "green", OTHER: "amber", EXPENSE: "red" } as const;

export default async function MoneyPage(props: PageProps<"/money">) {
  await requireAdmin();
  const sp = await props.searchParams;
  const today = todayInput();
  const current = periodOf(parseDateInput(today));
  const period = isPeriod(sp.month) ? sp.month : current;

  const [{ transactions, summary }, overview] = await Promise.all([getMonth(period), getMonthlyOverview(period, 12)]);
  const year = overview.filter((m) => m.period.slice(0, 4) === period.slice(0, 4));
  const yearTotal = (key: "income" | "expenses" | "profit") => year.reduce((sum, m) => sum + m[key], 0);
  // New entries default to today in the current month, otherwise to the 1st of the month shown
  const defaultDate = period === current ? today : `${period}-01`;

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        title="Οικονομικά"
        subtitle={formatPeriod(period)}
        actions={
          <div className="flex items-center gap-2">
            <Link href={`/money?month=${shiftPeriod(period, -1)}`} className="rounded px-2 py-1 text-stone-600 hover:bg-stone-200" aria-label="Προηγούμενος μήνας">
              ←
            </Link>
            <Link href="/money" className="rounded border border-stone-300 px-2 py-0.5 text-sm text-stone-600 hover:bg-stone-100">
              Τρέχων μήνας
            </Link>
            <Link href={`/money?month=${shiftPeriod(period, 1)}`} className="rounded px-2 py-1 text-stone-600 hover:bg-stone-200" aria-label="Επόμενος μήνας">
              →
            </Link>
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Σύνολο μήνα">
          <div className="grid grid-cols-3 gap-4">
            <Stat label="Έσοδα" value={formatMoney(summary.income)} />
            <Stat label="Έξοδα" value={formatMoney(summary.expenses)} />
            <Stat label="Κέρδος" value={formatMoney(summary.profit)} tone={summary.profit < 0 ? "red" : "green"} />
          </div>
          <ul className="mt-4 space-y-1 border-t border-stone-100 pt-3 text-sm">
            {(Object.keys(SOURCE_LABELS) as Source[]).map((s) => (
              <li key={s} className="flex justify-between">
                <span className="text-stone-500">{SOURCE_LABELS[s]}</span>
                <span>{formatMoney(summary.incomeBySource[s])}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-stone-500">
            Ποσά όπως εισπράχθηκαν και πληρώθηκαν (με ΦΠΑ). Οι πληρωμές μαθητών και παραγγελιών μπαίνουν αυτόματα.
          </p>
        </Card>

        <Card title="Έξοδα ανά κατηγορία">
          {summary.expensesByCategory.length === 0 ? (
            <p className="text-sm text-stone-500">Κανένα έξοδο αυτόν τον μήνα.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {summary.expensesByCategory.map(([category, amount]) => (
                <li key={category}>
                  <div className="flex justify-between">
                    <span>{category}</span>
                    <span className="font-medium">{formatMoney(amount)}</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded bg-stone-100">
                    <div className="h-1.5 rounded bg-red-300" style={{ width: `${(amount / summary.expenses) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Νέα κίνηση">
          <ActionForm action={addMoneyEntry} submitLabel="Καταχώριση" className="grid gap-3 sm:grid-cols-2">
            <Select label="Είδος" name="direction" defaultValue="EXPENSE">
              <option value="EXPENSE">− Έξοδο</option>
              <option value="INCOME">+ Άλλο έσοδο</option>
            </Select>
            <Field label="Ποσό (€)" name="amount" inputMode="decimal" required placeholder="0,00" />
            <Field label="Κατηγορία" name="category" list="money-categories" required />
            <Field label="Ημερομηνία" name="date" type="date" required defaultValue={defaultDate} />
            <Select label="Τρόπος" name="method" defaultValue="BANK">
              {Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
            <Field label="Περιγραφή" name="description" placeholder="π.χ. 10 σακιά πηλός" />
          </ActionForm>
          <datalist id="money-categories">
            {[...new Set([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES])].map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Card>
      </div>

      <Card title={`Κινήσεις ${formatPeriod(period)} (${transactions.length})`}>
        <Table
          head={["Ημερομηνία", "Είδος", "Από / Για", "Περιγραφή", "Τρόπος", "Ποσό", ""]}
          empty={transactions.length === 0 && <EmptyState>Καμία κίνηση αυτόν τον μήνα.</EmptyState>}
        >
          {transactions.map((t) => (
            <tr key={`${t.source}-${t.id}`}>
              <Td className="whitespace-nowrap">{formatDate(t.date)}</Td>
              <Td>
                <Badge tone={SOURCE_TONES[t.source]}>{t.source === "EXPENSE" ? "Έξοδο" : SOURCE_LABELS[t.source]}</Badge>
              </Td>
              <Td>
                {t.href ? (
                  <Link href={t.href} className={linkClass}>
                    {t.label}
                  </Link>
                ) : (
                  t.label
                )}
              </Td>
              <Td>{t.description ?? "—"}</Td>
              <Td>{t.method ? PAYMENT_METHOD_LABELS[t.method] : "—"}</Td>
              <Td className={`whitespace-nowrap text-right font-medium ${t.amount < 0 ? "text-red-700" : "text-emerald-700"}`}>
                {t.amount > 0 ? "+" : ""}
                {formatMoney(t.amount)}
              </Td>
              <Td>
                {t.manual && (
                  <ConfirmButton action={deleteMoneyEntry.bind(null, t.id)} confirm={`Διαγραφή της κίνησης ${t.label} ${formatMoney(t.amount)};`}>
                    Διαγραφή
                  </ConfirmButton>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="Τελευταίοι 12 μήνες">
        <Table head={["Μήνας", "Μαθήματα", "Παραγγελίες", "Άλλα έσοδα", "Έσοδα", "Έξοδα", "Κέρδος"]}>
          {overview.map((m) => (
            <tr key={m.period} className={m.period === period ? "bg-stone-50" : undefined}>
              <Td>
                <Link href={`/money?month=${m.period}`} className={linkClass}>
                  {formatPeriod(m.period)}
                </Link>
              </Td>
              <Td>{formatMoney(m.incomeBySource.STUDENTS)}</Td>
              <Td>{formatMoney(m.incomeBySource.ORDERS)}</Td>
              <Td>{formatMoney(m.incomeBySource.OTHER)}</Td>
              <Td className="font-medium">{formatMoney(m.income)}</Td>
              <Td>{formatMoney(m.expenses)}</Td>
              <Td className={`font-medium ${m.profit < 0 ? "text-red-700" : "text-emerald-700"}`}>{formatMoney(m.profit)}</Td>
            </tr>
          ))}
        </Table>
        <p className="mt-3 text-sm text-stone-600">
          Από αρχή {period.slice(0, 4)} έως {formatPeriod(period)}: έσοδα {formatMoney(yearTotal("income"))} · έξοδα{" "}
          {formatMoney(yearTotal("expenses"))} ·{" "}
          <span className={`font-medium ${yearTotal("profit") < 0 ? "text-red-700" : "text-emerald-700"}`}>
            κέρδος {formatMoney(yearTotal("profit"))}
          </span>
        </p>
      </Card>
    </div>
  );
}
