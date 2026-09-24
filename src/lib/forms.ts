import * as z from "zod";

// Returned by server actions used with useActionState
export type FormState = { error?: string; ok?: string } | undefined;

// Thrown inside actions for problems the user can fix; caught and shown on the form
export class UserError extends Error {}

// Empty inputs become null
export const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : null));

export const requiredText = (message: string) => z.string().trim().min(1, { error: message });

export const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || z.email().safeParse(v).success, { error: "Μη έγκυρο email." });

export const dateInput = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Μη έγκυρη ημερομηνία." });

export const optionalDate = z
  .string()
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), { error: "Μη έγκυρη ημερομηνία." });

// Accepts "12,50" as well as "12.50"
export const money = (message: string) =>
  z
    .string()
    .trim()
    .transform((v) => v.replace(",", "."))
    .refine((v) => /^\d+(\.\d{1,2})?$/.test(v), { error: message });

// Unchecked checkboxes are missing from FormData
export const checkbox = z
  .string()
  .optional()
  .transform((v) => v === "on" || v === "true");

export function formToObject(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string") out[key] = value;
  }
  return out;
}

export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Μη έγκυρα στοιχεία.";
}
