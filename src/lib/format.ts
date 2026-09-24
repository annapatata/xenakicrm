// Display and parsing helpers (safe for server and client)

type DecimalLike = { toString(): string };

const money = new Intl.NumberFormat("el-GR", { style: "currency", currency: "EUR" });

export function toNumber(value: DecimalLike | number | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return typeof value === "number" ? value : Number(value.toString());
}

export function formatMoney(value: DecimalLike | number | string | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return money.format(toNumber(value));
}

// @db.Date columns come back as UTC midnight, so always format in UTC
const date = new Intl.DateTimeFormat("el-GR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});

export function formatDate(value: Date | null | undefined): string {
  return value ? date.format(value) : "—";
}

const dateTime = new Intl.DateTimeFormat("el-GR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Athens",
});

export function formatDateTime(value: Date | null | undefined): string {
  return value ? dateTime.format(value) : "—";
}

// For <input type="date"> values
export function toDateInput(value: Date | null | undefined): string {
  return value ? value.toISOString().slice(0, 10) : "";
}

// Today's date in Athens as yyyy-mm-dd
export function todayInput(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Athens" }).format(new Date());
}

export function parseDateInput(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

const MONTHS = [
  "Ιανουάριος", "Φεβρουάριος", "Μάρτιος", "Απρίλιος", "Μάιος", "Ιούνιος",
  "Ιούλιος", "Αύγουστος", "Σεπτέμβριος", "Οκτώβριος", "Νοέμβριος", "Δεκέμβριος",
];

// "2026-09" -> "Σεπτέμβριος 2026"
export function formatPeriod(period: string): string {
  const [year, month] = period.split("-");
  return month ? `${MONTHS[Number(month) - 1]} ${year}` : year;
}

export function fullName(p: { firstName: string; lastName: string }): string {
  return `${p.firstName} ${p.lastName}`;
}
