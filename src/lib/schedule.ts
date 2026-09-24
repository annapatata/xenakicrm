// Shared helpers for the weekly class schedule (safe for server and client)

// ISO weekday numbers used by ClassSession.dayOfWeek
export const DAY_NAMES: Record<number, string> = {
  1: "Δευτέρα",
  2: "Τρίτη",
  3: "Τετάρτη",
  4: "Πέμπτη",
  5: "Παρασκευή",
  6: "Σάββατο",
  7: "Κυριακή",
};

// Days shown in the studio schedule
export const STUDIO_DAYS = [2, 3, 4, 5, 6];

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

type Slot = { dayOfWeek: number; startMinute: number; endMinute: number };

// Touching slots (one ends as the next starts) do not overlap
export function slotsOverlap(a: Slot, b: Slot): boolean {
  return a.dayOfWeek === b.dayOfWeek && a.startMinute < b.endMinute && b.startMinute < a.endMinute;
}

export function formatTimeRange(startMinute: number, endMinute: number): string {
  return `${formatMinutes(startMinute)}–${formatMinutes(endMinute)}`;
}
