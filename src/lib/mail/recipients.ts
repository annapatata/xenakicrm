import "server-only";
import { db } from "@/lib/db";

export type Recipient = { kind: "student" | "buyer"; id: string };

// The addresses an email to this contact may go to, and the name used in the greeting
export async function loadRecipient(r: Recipient) {
  if (r.kind === "student") {
    const s = await db.student.findUnique({ where: { id: r.id } });
    if (!s) return null;
    return {
      name: `${s.firstName} ${s.lastName}`,
      greetingName: s.firstName,
      emails: [s.email].filter((e): e is string => Boolean(e)),
      href: `/students/${s.id}`,
      buyerId: null,
    };
  }
  const b = await db.buyer.findUnique({ where: { id: r.id } });
  if (!b) return null;
  return {
    name: b.name,
    // The buyer's name is usually a shop or company: greet the contact person, or no one
    greetingName: b.contactPerson,
    emails: [b.email, b.email2].filter((e): e is string => Boolean(e)),
    href: `/buyers/${b.id}`,
    buyerId: b.id,
  };
}
