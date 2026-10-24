// Creates the website account: a copy of the studio's data in the "website" schema (see
// src/lib/db.ts) with its own login, every student as interested and no student payments.
// Also keeps only the last 3 months of orders, in both the main data and the copy
// (quotes are always kept, whatever their date).
//
//   DB_SCHEMA=website npx prisma migrate deploy        (once: creates the empty tables)
//   npx tsx prisma/setup-website-account.ts [--reset]
//
// Everything runs in one transaction. --reset replaces website data that already exists.
import "dotenv/config";
import bcrypt from "bcryptjs";
import pg from "pg";

const MAIN = "public";
const WEBSITE = "website";
const LOGIN = { email: "info@ceramicdesign.gr", password: "2015", name: "Website" };
const KEEP_ORDER_MONTHS = 3;

const q = (name: string) => `"${name.replace(/"/g, '""')}"`;

async function main() {
  const reset = process.argv.includes("--reset");
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const c = await pool.connect();
  try {
    const tables = (
      await c.query<{ name: string }>(
        `SELECT table_name AS name FROM information_schema.tables
         WHERE table_schema = $1 AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations'`,
        [WEBSITE],
      )
    ).rows.map((r) => r.name);
    if (tables.length === 0) throw new Error(`Schema "${WEBSITE}" has no tables: run DB_SCHEMA=website npx prisma migrate deploy first.`);

    const existing = await c.query(`SELECT 1 FROM ${q(WEBSITE)}."User" UNION ALL SELECT 1 FROM ${q(WEBSITE)}."Student" LIMIT 1`);
    if (existing.rowCount && !reset) throw new Error("The website account already has data. Re-run with --reset to replace it.");

    // Foreign keys between website tables, to copy parents before children
    const fks = (
      await c.query<{ child: string; parent: string; col: string }>(
        `SELECT cl.relname AS child, pcl.relname AS parent, a.attname AS col
         FROM pg_constraint con
         JOIN pg_class cl ON cl.oid = con.conrelid
         JOIN pg_class pcl ON pcl.oid = con.confrelid
         JOIN pg_namespace n ON n.oid = cl.relnamespace
         JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = con.conkey[1]
         WHERE con.contype = 'f' AND n.nspname = $1`,
        [WEBSITE],
      )
    ).rows;
    const order: string[] = [];
    const visit = (t: string, path: Set<string>) => {
      if (order.includes(t) || path.has(t)) return;
      path.add(t);
      for (const fk of fks) if (fk.child === t && fk.parent !== t) visit(fk.parent, path);
      order.push(t);
    };
    for (const t of tables) visit(t, new Set());

    const enums = new Set(
      (
        await c.query<{ typname: string }>(
          `SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
           WHERE t.typtype = 'e' AND n.nspname = $1`,
          [WEBSITE],
        )
      ).rows.map((r) => r.typname),
    );

    await c.query("BEGIN");

    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - KEEP_ORDER_MONTHS);
    cutoff.setHours(0, 0, 0, 0);
    const pruned = await c.query(`DELETE FROM ${q(MAIN)}."Order" WHERE "orderDate" < $1 AND status <> 'QUOTE'`, [cutoff]);
    console.log(`Main data: deleted ${pruned.rowCount} orders (not quotes) dated before ${cutoff.toLocaleDateString("el-GR")}.`);

    await c.query(`TRUNCATE ${tables.map((t) => `${q(WEBSITE)}.${q(t)}`).join(", ")} CASCADE`);

    for (const table of order) {
      const cols = (
        await c.query<{ name: string; type: string }>(
          `SELECT column_name AS name, udt_name AS type FROM information_schema.columns
           WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position`,
          [WEBSITE, table],
        )
      ).rows;
      // Enum types are per schema, so values are cast across by their text
      const select = cols.map(({ name, type }) => {
        if (enums.has(type)) return `${q(name)}::text::${q(WEBSITE)}.${q(type)}`;
        if (type.startsWith("_") && enums.has(type.slice(1))) return `${q(name)}::text[]::${q(WEBSITE)}.${q(type.slice(1))}[]`;
        return q(name);
      });
      // Rows pointing at a row of the same table (nested sessions, makeups) go after the rows they point at
      const selfRefs = fks.filter((fk) => fk.child === table && fk.parent === table).map((fk) => `${q(fk.col)} IS NOT NULL`);
      const res = await c.query(
        `INSERT INTO ${q(WEBSITE)}.${q(table)} (${cols.map((col) => q(col.name)).join(", ")})
         SELECT ${select.join(", ")} FROM ${q(MAIN)}.${q(table)}${selfRefs.length ? ` ORDER BY ${selfRefs.join(", ")}` : ""}`,
      );
      if (res.rowCount) console.log(`  copied ${String(res.rowCount).padStart(5)}  ${table}`);
    }

    // Its own login only
    await c.query(`DELETE FROM ${q(WEBSITE)}."User"`);
    await c.query(
      `INSERT INTO ${q(WEBSITE)}."User" (id, email, name, "passwordHash", role, active, "updatedAt")
       VALUES ($1, $2, $3, $4, 'ADMIN', true, now())`,
      [`website-${Date.now()}`, LOGIN.email, LOGIN.name, await bcrypt.hash(LOGIN.password, 12)],
    );
    const students = await c.query(`UPDATE ${q(WEBSITE)}."Student" SET status = 'INTERESTED'`);
    const ledger = await c.query(`DELETE FROM ${q(WEBSITE)}."BalanceEntry"`);

    await c.query("COMMIT");
    console.log(`Website account: login ${LOGIN.email}, ${students.rowCount} students set to interested, ${ledger.rowCount} student payment/charge entries deleted.`);
  } catch (err) {
    await c.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    c.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
