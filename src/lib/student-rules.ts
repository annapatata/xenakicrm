// Student data rules shared by the forms, the student pages and the Excel importer
// (no server-only imports, so scripts can use it too)
import type { ReferralSource, ShowWorkConsent, StudentGoal, StudentStatus } from "@/generated/prisma/enums";

export const STUDENT_STATUS_LABELS: Record<StudentStatus, string> = {
  ACTIVE: "Ενεργός",
  INACTIVE: "Ανενεργός",
  INTERESTED: "Ενδιαφερόμενος",
};

// "Μαρία Παπαδοπούλου" -> first/last; no name -> the email's local part as first name
export function splitName(name: string | null, email: string | null): { firstName: string; lastName: string } {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return { firstName: email?.split("@")[0] || "—", lastName: "" };
  return { firstName: words[0], lastName: words.slice(1).join(" ") };
}

export const REFERRAL_LABELS: Record<ReferralSource, string> = {
  FRIEND: "Από φίλο",
  WEBSITE: "Site",
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  EXHIBITION: "Έκθεση / bazaar",
  OTHER: "Άλλο",
};

export const GOAL_LABELS: Record<StudentGoal, string> = {
  ART_THERAPY: "Art therapy",
  HOBBY: "Χόμπι",
  PROFESSIONAL: "Επαγγελματικός",
  LOVE_OF_ART: "Αγάπη για την τέχνη",
  CREATIVE_TIME: "Δημιουργική απασχόληση",
  NONE: "Κανένας συγκεκριμένος",
};

export const SHOW_WORK_LABELS: Record<ShowWorkConsent, string> = {
  YES: "Ναι",
  MAYBE: "Ίσως",
  NO: "Όχι",
};

// "2025-26"
export const SEASON_PATTERN = /^\d{4}-\d{2}$/;

// Greek numbers are compared without spaces, dashes or the +30 / 0030 prefix
export function normalizePhone(phone: string | null | undefined): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.replace(/^(0030|30)(?=\d{10}$)/, "");
}

export function samePhone(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = normalizePhone(a);
  return na !== "" && na === normalizePhone(b);
}

type ChildInfo = {
  isChild: boolean;
  parentPhone: string | null;
  emergencyPhone: string | null;
  allergies: string | null;
};

// A child needs a main phone, a different emergency phone and an allergies answer ("Καμία" counts)
export function missingChildInfo(s: ChildInfo): string[] {
  if (!s.isChild) return [];
  const missing: string[] = [];
  if (!s.parentPhone?.trim()) missing.push("τηλέφωνο γονέα");
  if (!s.emergencyPhone?.trim()) missing.push("τηλέφωνο έκτακτης ανάγκης");
  else if (samePhone(s.parentPhone, s.emergencyPhone)) missing.push("διαφορετικό τηλέφωνο έκτακτης ανάγκης");
  if (!s.allergies?.trim()) missing.push("αλλεργίες");
  return missing;
}

// The free trial is only for new students: anyone who attended a season or already had a trial is excluded
export function trialStatus(
  seasons: string[],
  trials: { date: Date; outcome: string }[],
): { eligible: boolean; lastTrial: Date | null } {
  const taken = trials.filter((t) => t.outcome !== "NO_SHOW").sort((a, b) => b.date.getTime() - a.date.getTime());
  return { eligible: seasons.length === 0 && taken.length === 0, lastTrial: taken[0]?.date ?? null };
}
