// Calendar date helpers. Dates are plain calendar days stored as UTC midnight
// (Prisma @db.Date), so all math here is done in UTC. Safe for server and client.

const DAY_MS = 24 * 60 * 60 * 1000;

// "2026-09-24"
export function dateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function fromKey(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`);
}

export function isDateKey(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(fromKey(value).getTime());
}

// 1 = Monday ... 7 = Sunday (matches ClassSession.dayOfWeek)
export function isoWeekday(d: Date): number {
  const w = d.getUTCDay();
  return w === 0 ? 7 : w;
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * DAY_MS);
}

export function startOfWeek(d: Date): Date {
  return addDays(d, 1 - isoWeekday(d));
}

// Inclusive list of days
export function daysBetween(from: Date, to: Date): Date[] {
  const out: Date[] = [];
  for (let d = from; d.getTime() <= to.getTime(); d = addDays(d, 1)) out.push(d);
  return out;
}

// "2026-09"
export function periodOf(d: Date): string {
  return dateKey(d).slice(0, 7);
}

export function isPeriod(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function monthBounds(period: string): { start: Date; end: Date } {
  const [y, m] = period.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1));
  const end = new Date(Date.UTC(y, m, 0));
  return { start, end };
}

// School season, September to August: 2026-09-01 and 2027-08-31 are both "2026-27"
export function seasonOf(d: Date): string {
  const year = d.getUTCMonth() >= 8 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
  return `${year}-${String((year + 1) % 100).padStart(2, "0")}`;
}

// "2026-27" -> "2025-26"
export function previousSeason(season: string): string {
  return seasonOf(new Date(Date.UTC(Number(season.slice(0, 4)) - 1, 8, 1)));
}

export function shiftPeriod(period: string, months: number): string {
  const [y, m] = period.split("-").map(Number);
  return periodOf(new Date(Date.UTC(y, m - 1 + months, 1)));
}

const shortDate = new Intl.DateTimeFormat("el-GR", { day: "numeric", month: "short", timeZone: "UTC" });
const weekdayShort = new Intl.DateTimeFormat("el-GR", { weekday: "short", timeZone: "UTC" });
const longDate = new Intl.DateTimeFormat("el-GR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

// "24 Σεπ"
export function formatShortDate(d: Date): string {
  return shortDate.format(d);
}

// "Πεμ"
export function formatWeekdayShort(d: Date): string {
  return weekdayShort.format(d);
}

// "Πέμπτη 24 Σεπτεμβρίου 2026"
export function formatLongDate(d: Date): string {
  return longDate.format(d);
}
