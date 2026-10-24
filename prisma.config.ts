import "dotenv/config";
import { defineConfig } from "prisma/config";

// DB_SCHEMA=website runs the CLI against the website account's data (see src/lib/db.ts).
// Migrations must not name a schema ("public"."Order"), so they apply to both.
function databaseUrl() {
  const url = process.env["DATABASE_URL"];
  const schema = process.env["DB_SCHEMA"];
  if (!url || !schema) return url;
  const u = new URL(url);
  u.searchParams.set("schema", schema);
  return u.toString();
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: databaseUrl(),
  },
});
