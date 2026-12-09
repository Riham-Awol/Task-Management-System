# TaskFlow

Multi-tenant SaaS for software companies to run projects, tasks, milestones, time and finances in one place.
Every number on every page is calculated from the database: there are no mock dashboards.

- **Stack:** Next.js (App Router, JavaScript/JSX), Tailwind CSS, Radix-based UI components, PostgreSQL + Prisma, Zod, React Hook Form, Recharts.
- **Auth:** built-in email/password auth with database sessions (httpOnly cookie, hashed tokens), email verification, password reset, invitations and rate limiting.
- **No paid services required.** Email and cloud storage are optional and disabled by default.

## Quick start

Requirements: Node.js 20+ and PostgreSQL 14+.

```bash
cp .env.example .env
```

Edit `DATABASE_URL` in `.env` to point at an empty PostgreSQL database, then:

```bash
npm install
```

```bash
npm run db:migrate
```

```bash
npm run db:seed
```

```bash
npm run dev
```

Open http://localhost:3000. Every demo user's password is `Demo@12345` (override it with `SEED_PASSWORD`).

| Email | Role |
|---|---|
| `superadmin@taskflow.local` | Super Admin (platform, `/admin`) |
| `owner@northwind.test` | Organization Owner |
| `admin@northwind.test` | Admin |
| `pm@northwind.test`, `pm2@northwind.test` | Project Manager |
| `lead@northwind.test` | Team Lead |
| `dev@northwind.test`, `designer@northwind.test` | Developer |
| `qa@northwind.test` | QA Tester |
| `finance@northwind.test` | Finance Manager |
| `viewer@northwind.test` | Viewer |
| `client@acacia.test` | Client (portal at `/portal/northwind-digital`) |
| `owner@bluefin.test` | Owner of a second, isolated organization |

The seed creates its data through the same server functions the UI uses, so it follows every business rule. It refuses to run twice. To wipe and re-seed a non-production database:

```bash
SEED_RESET=1 npm run db:seed
```

## CostIQ — cost intelligence

Under **Cost intelligence** in the sidebar (`/o/<org>/cost`): spend ledger, suppliers, SaaS licenses, workforce cost register, budgets, purchase orders with three-way invoice matching, CSV/XLSX imports, leakage detection, savings opportunities and independent verification of savings. Estimated and verified savings are always shown separately.

Demo logins (password `Demo@12345`, demo data is labelled): `cfo@`, `procurement@`, `itadmin@`, `hr@`, `auditor@`, `opsmanager@`, `employee@` — all `@northwind.test`.

Existing installations: run `npm run db:migrate` then `npm run roles:sync`. Status, roadmap and what remains: [docs/costiq/PLAN.md](docs/costiq/PLAN.md).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `npm run build` / `npm start` | Develop, build, serve |
| `npm run db:migrate` | Apply migrations (`prisma migrate deploy`) |
| `npm run db:seed` | Load demo data |
| `npm run jobs` | Run background jobs once (see below) |
| `npm test` | Unit and integration tests (Vitest; integration tests use `TEST_DATABASE_URL`) |
| `npm run test:e2e` | Browser smoke test against a running server with the seed loaded |

### Background jobs

These jobs send overdue and due-soon reminders, refresh payment-schedule statuses, raise budget alerts and create recurring tasks. Choose one way to run them:

- cron: `*/15 * * * * cd /srv/taskflow && npm run jobs`
- HTTP: `POST /api/cron` with `Authorization: Bearer $CRON_SECRET`
- in-process: set `JOBS_INTERVAL_MINUTES`

### Tests

```bash
npm test
```

There are 83 unit and integration tests. They cover project health, finance formulas, budget thresholds, deadlines, assignment history, performance metrics, role visibility, tenant isolation, the client portal and audit-chain integrity.

To run the end-to-end smoke test, start the app with the seed loaded first:

```bash
npm run build && npm start
```

Then, in another terminal:

```bash
npm run test:e2e
```

The smoke test signs in as every role and checks 116 pages and exports, including that restricted pages are denied. It writes screenshots to `test-results/e2e/`. It needs Playwright with Chromium (`npm i -D playwright && npx playwright install chromium`).

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): tenancy, security model, roles, health and accountability rules
- [docs/FINANCE.md](docs/FINANCE.md): every financial formula and rule
- [docs/STATUS.md](docs/STATUS.md): what is implemented, how it was verified, and known limitations

## Configuration

All settings are in [.env.example](.env.example). Highlights:

- `STORAGE_DRIVER=local|supabase`: uploads go to local disk by default. Supabase Storage is optional.
- `EMAIL_PROVIDER=none|smtp`: email is off by default, and every email is recorded in the `EmailLog` table. While it is off, invitation links are shown to the admin to copy.
- `AUTH_REQUIRE_EMAIL_VERIFICATION`: enforce verified emails. Enable it only when email works.
