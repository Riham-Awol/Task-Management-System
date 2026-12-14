<div align="center">

# TaskFlow

**Multi-tenant SaaS for software teams to run projects, tasks, milestones, time tracking and finances in one place.**

![Next.js](https://img.shields.io/badge/Next.js-000000?style=flat-square&logo=nextdotjs&logoColor=white) ![React](https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=white) ![Prisma](https://img.shields.io/badge/Prisma-2D3748?style=flat-square&logo=prisma&logoColor=white) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white) ![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white) ![Claude AI](https://img.shields.io/badge/Claude_AI-D97757?style=flat-square&logo=anthropic&logoColor=white) ![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white)

</div>

---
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

## Upgrading from a version that included CostIQ

CostIQ (cost intelligence) now lives in its own application: [Riham-Awol/SaveUP](https://github.com/Riham-Awol/SaveUP). The migration `20261211000000_remove_costiq` **drops the CostIQ tables**, so export any cost data you still need first. Then run:

```bash
npm run db:migrate
```

```bash
npm run roles:sync
```

`roles:sync` removes the retired CostIQ roles, or turns them into custom roles if members still hold them so you can reassign those members. It also removes retired permissions and grants the new `report.schedule` permission to the default roles.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `npm run build` / `npm start` | Develop, build, serve |
| `npm run db:migrate` | Apply migrations (`prisma migrate deploy`) |
| `npm run db:seed` | Load demo data |
| `npm run roles:sync` | Update existing organizations' roles after an upgrade |
| `npm run jobs` | Run background jobs once (see below) |
| `npm test` | Unit and integration tests (Vitest; integration tests use `TEST_DATABASE_URL`) |
| `npm run test:e2e` | Browser smoke test against a running server with the seed loaded |

### Background jobs

These jobs send overdue and due-soon reminders, refresh payment-schedule statuses, raise budget alerts, create recurring tasks and deliver scheduled reports. Choose one way to run them:

- cron: `*/15 * * * * cd /srv/taskflow && npm run jobs`
- HTTP: `POST /api/cron` with `Authorization: Bearer $CRON_SECRET`
- in-process: set `JOBS_INTERVAL_MINUTES`

### Tests

```bash
npm test
```

There are 165 unit and integration tests. They cover project health, finance formulas, budget thresholds, deadlines, assignment history, performance metrics, role visibility, tenant isolation, the client portal, two-factor sign-in, scheduled reports, role upgrades, audit-chain integrity, PDF/Excel exports, status updates, time off, the calendar feed, saved views, task handover, client ratings, client requests, checklist templates and retrospectives.

To run the end-to-end smoke test, start the app with the seed loaded first:

```bash
npm run build && npm start
```

Then, in another terminal:

```bash
npm run test:e2e
```

The smoke test signs in as every role and runs 170 checks on pages, exports, scheduled reports, two-factor sign-in, status updates, time off, the calendar feed, saved views, handover, client ratings, client requests, checklist templates and retrospectives, including that restricted pages are denied. It writes screenshots to `test-results/e2e/`. It needs Playwright with Chromium (`npm i --no-save playwright && npx playwright install chromium`).

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): tenancy, security model, roles, health and accountability rules
- [docs/FINANCE.md](docs/FINANCE.md): every financial formula and rule
- [docs/STATUS.md](docs/STATUS.md): what is implemented, how it was verified, and known limitations

## Configuration

All settings are in [.env.example](.env.example). Highlights:

- `STORAGE_DRIVER=local|supabase`: uploads go to local disk by default. Supabase Storage is optional.
- `EMAIL_PROVIDER=none|smtp`: email is off by default, and every email is recorded in the `EmailLog` table. While it is off, invitation links are shown to the admin to copy.
- `AUTH_REQUIRE_EMAIL_VERIFICATION`: enforce verified emails. Enable it only when email works.
- `ENCRYPTION_KEY`: required in production. It encrypts two-factor secrets; generate one with `openssl rand -base64 32`.

## Deployment

**Docker:** copy `.env.example` to `.env`, then set `ENCRYPTION_KEY`, `APP_URL` and `CRON_SECRET`. Then run:

```bash
docker compose up -d --build
```

Compose starts PostgreSQL, the app (it applies migrations on start) and a jobs runner that calls `/api/cron` every 15 minutes.

**Vercel:** the app runs on Vercel with a hosted Postgres database and Supabase Storage. Uploaded files cannot live on Vercel's disk, because it is temporary.

1. Create a Postgres database, for example on Neon or Supabase. Note two connection strings: the pooled one and the direct (non-pooled) one.
2. Create a Supabase Storage bucket, for example `taskflow`, and keep it **private**. Downloads always go through the app's permission checks.
3. Import the repository in Vercel. The framework preset is Next.js; `vercel.json` sets the build command to `npm run vercel-build` (`scripts/vercel-build.sh`), which applies migrations before building. Connecting Neon from Vercel's Storage tab sets the database variables for you; leave its Connection Name empty so the variable is named `DATABASE_URL`, and remove any other database integration (such as Prisma Postgres) first.
4. Set these environment variables for Production (and Preview if you use it):

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | pooled connection string (Neon: add `?sslmode=require`; Supabase pooler: add `?pgbouncer=true`) |
   | `DIRECT_URL` | direct connection string, used by migrations. Optional: if unset, the build uses `DATABASE_URL_UNPOOLED`, `POSTGRES_URL_NON_POOLING` or `DATABASE_URL`, which the Neon integration creates |
   | `APP_URL` | your site URL, e.g. `https://taskflow.example.vercel.app`. Optional on Vercel: if unset, invitation and email links use the project's production domain |
   | `ENCRYPTION_KEY` | output of `openssl rand -base64 32`; keep it stable, or two-factor secrets become unreadable |
   | `CRON_SECRET` | a long random string; Vercel Cron sends it automatically |
   | `STORAGE_DRIVER` | `supabase` |
   | `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_BUCKET` | from the Supabase project settings (the service key stays server-side) |
   | `EMAIL_PROVIDER`, `SMTP_*`, `EMAIL_FROM` | optional. Without them no email is sent; the admin copies the invitation link instead. To send invitations by email set `EMAIL_PROVIDER=smtp` and the SMTP details of any provider (e.g. Resend, Brevo, or Gmail with an app password) |

5. Deploy. Open the site and register: the first account creates the organization.
6. Optional demo data: run `npm run db:seed` once from your machine with `DATABASE_URL` and `DIRECT_URL` pointing at the hosted database. The demo organization is labelled as demo in the app.

Limits on Vercel:

- **Background jobs** (overdue detection, reminders, recurring tasks, scheduled reports) run through Vercel Cron. `vercel.json` schedules `/api/cron` once a day at 06:00 UTC, the most the Hobby plan allows. On Pro you can make it more frequent, e.g. `*/15 * * * *`. You can also call `POST /api/cron` with `Authorization: Bearer $CRON_SECRET` from any external scheduler.
- **Uploads** are capped at 4 MB, because Vercel rejects request bodies over 4.5 MB.
- If `STORAGE_DRIVER` is not `supabase`, uploads fail with a clear error instead of writing to the temporary disk.

**CI:** `.github/workflows/ci.yml` runs on pushes and pull requests:

1. Migrations on an empty database.
2. A schema-drift check.
3. The unit and integration tests.
4. A production build.
5. The browser smoke test.
6. A Docker image build.

---

## 👩‍💻 Author

**Riham Awol**: Full-Stack Developer

[![GitHub](https://img.shields.io/badge/GitHub-Riham--Awol-181717?style=flat-square&logo=github)](https://github.com/Riham-Awol) [![Portfolio](https://img.shields.io/badge/Portfolio-Visit-E11D48?style=flat-square&logo=googlechrome&logoColor=white)](https://portfolio-psi-five-pybfliaesh.vercel.app)
