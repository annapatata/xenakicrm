# xenakicrm
a system for xenaki ceramic studio to handle business stuff

CRM for Xenaki Ceramic Art & Design (Ilioupolis): students and weekly classes, buyers and orders, and email triage for info@ceramicdesign.gr. See [concept.md](concept.md) and [schedule.md](schedule.md).

## Stack

Next.js 16 (App Router, TypeScript, Tailwind) · PostgreSQL 16 · Prisma 7 · cookie sessions with `jose` + `bcryptjs`

## Local setup

Requires Node.js 24+ and PostgreSQL 16 running on `localhost:5432`.

```bash
# 1. Create the database (once)
psql -U postgres -h localhost -c "CREATE DATABASE xenakicrm;"

# 2. Configure environment
cp .env.example .env        # then set SESSION_SECRET and the admin password

# 3. Install, migrate, seed
npm install                 # also runs `prisma generate`
npm run db:migrate          # apply migrations
npm run db:seed             # course types, weekly schedule, settings, admin login

# 4. Run
npm run dev                 # http://localhost:3000
```

Log in with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from `.env`. The seed is safe to re-run and never overwrites an existing admin password.

## Useful scripts

| Script | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run db:migrate` | Create/apply a migration after editing `prisma/schema.prisma` |
| `npm run db:seed` | Load reference data (`prisma/seed.ts`) |
| `npm run db:seed:sample` | Dev only: fake students, buyers, products, orders (skips if students exist) |
| `npm run db:studio` | Browse the database in Prisma Studio |

## Project layout

- `prisma/schema.prisma`: data model (students, classes, enrollments, makeups, trials, ledger, buyers, products, orders, leads, settings)
- `prisma/seed.ts`: course types and prices, weekly schedule, studio settings, first admin
- `src/proxy.ts`: redirects logged-out visitors to `/login` (cookie check only)
- `src/lib/dal.ts`: `requireUser()` / `requireAdmin()`, the real auth check; call it in every page and server action
- `src/app/(crm)/`: the logged-in CRM pages
