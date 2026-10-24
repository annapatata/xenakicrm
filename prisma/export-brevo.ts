// Exports every contact email (students, buyers, leads) as a CSV for importing into Brevo.
//
//   npx tsx prisma/export-brevo.ts [out.csv]     default: brevo-contacts.csv
//
// One row per address (lowercased); addresses in EmailOptOut are left out.
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const OUT = process.argv[2] ?? "brevo-contacts.csv";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Contact = { email: string; name: string; firstName: string; lastName: string; types: Set<string>; company: string };

// Buyer/lead names are free text (surname first, business names, sometimes the address itself)
function cleanName(name: string | null | undefined) {
  const n = (name ?? "").trim().replace(/\s+/g, " ");
  return n.includes("@") ? "" : n;
}

function csv(value: string) {
  return /[",\n;]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

async function main() {
  const [students, buyers, leads, optOuts] = await Promise.all([
    db.student.findMany({ select: { email: true, firstName: true, lastName: true, status: true } }),
    db.buyer.findMany({ select: { email: true, email2: true, name: true, contactPerson: true, companyName: true } }),
    db.lead.findMany({ select: { email: true, name: true, type: true } }),
    db.emailOptOut.findMany({ select: { email: true } }),
  ]);
  const optedOut = new Set(optOuts.map((o) => o.email.trim().toLowerCase()));
  const contacts = new Map<string, Contact>();
  const invalid: string[] = [];
  let skippedOptOut = 0;

  function add(raw: string | null | undefined, name: string, firstName: string, lastName: string, type: string, company = "") {
    // A field sometimes holds several addresses
    for (const part of (raw ?? "").split(/[\s,;/]+/)) {
      const email = part.trim().toLowerCase();
      if (!email) continue;
      if (!EMAIL_RE.test(email)) { invalid.push(`${type}: ${part}`); continue; }
      if (optedOut.has(email)) { skippedOptOut++; continue; }
      const existing = contacts.get(email);
      if (existing) {
        existing.types.add(type);
        if (!existing.name && name) existing.name = name;
        if (!existing.firstName && firstName) { existing.firstName = firstName; existing.lastName = lastName; }
        if (!existing.company && company) existing.company = company;
      } else {
        contacts.set(email, { email, name, firstName, lastName, types: new Set([type]), company });
      }
    }
  }

  // Only students have a reliable first/last name; others get the full name in NAME
  for (const s of students) {
    add(s.email, `${s.firstName} ${s.lastName}`.trim(), s.firstName, s.lastName, `STUDENT_${s.status}`);
  }
  for (const b of buyers) {
    const name = cleanName(b.contactPerson) || cleanName(b.name);
    const company = cleanName(b.companyName);
    add(b.email, name, "", "", "BUYER", company);
    add(b.email2, name, "", "", "BUYER", company);
  }
  for (const l of leads) add(l.email, cleanName(l.name), "", "", `LEAD_${l.type}`);

  const rows = [...contacts.values()].sort((a, b) => a.email.localeCompare(b.email));
  const lines = ["EMAIL,NAME,FIRSTNAME,LASTNAME,COMPANY,CRM_TYPE"];
  for (const c of rows) {
    lines.push([c.email, c.name, c.firstName, c.lastName, c.company, [...c.types].sort().join("|")].map(csv).join(","));
  }
  // BOM so Excel shows Greek correctly; Brevo accepts it
  writeFileSync(OUT, "﻿" + lines.join("\n") + "\n", "utf8");

  const byType = new Map<string, number>();
  for (const c of rows) for (const t of c.types) byType.set(t, (byType.get(t) ?? 0) + 1);
  console.log(`Wrote ${rows.length} contacts to ${OUT}`);
  console.log("By type:", Object.fromEntries(byType));
  console.log(`Skipped (opted out): ${skippedOptOut}`);
  if (invalid.length) console.log(`Invalid addresses skipped (${invalid.length}):\n  ${invalid.join("\n  ")}`);
}

main().finally(() => db.$disconnect());
