# CostIQ — Cost Intelligence & Financial Optimization

> Discover hidden costs. Eliminate waste. Maximize savings.

CostIQ is built as a **module inside the existing TaskFlow platform**, not as a separate codebase. It reuses what already works and is tested here:

- authentication, sessions and rate limiting
- organizations, tenant isolation, members and invitations
- RBAC and the append-only, hash-chained audit trail
- file storage, PDF/Excel/CSV export, background jobs, notifications
- the UI kit

Its own work is the spend data model, the detection engines, the savings lifecycle, verification and the related pages. The module lives under `/o/<org>/cost/…`.

## 1. Repository analysis (Phase 1, step 1)

| Area | What exists | Decision for CostIQ |
|---|---|---|
| Framework | Next.js 16 App Router, JS/JSX, Tailwind v4, Recharts | Keep. |
| Backend | Server functions in `src/server/*` called by Zod-validated server actions and route handlers | Keep. The brief asks for Express. A second HTTP server would duplicate auth, tenancy and validation, so the REST API is served by Next route handlers under `/api/v1/cost/*` instead. The business logic stays framework-free (pure `src/lib/cost/*` + `src/server/cost/*`), so it can move behind Express later without rewriting. |
| Database | PostgreSQL + Prisma, `Decimal(18,2)` money, migrations, append-only triggers | Extend the schema with new migrations. |
| Jobs | `runJobs()` via cron, HTTP or in-process timer | Detection and alerts plug into `runJobs`. Redis/BullMQ is listed for Phase 10; it isn't needed until jobs need retries or parallelism. |
| Tests | Vitest (unit + integration on real PostgreSQL), Playwright smoke test | Extend both. GitHub Actions comes in Phase 12. |

## 2. Architecture

```
Browser ── Next.js pages (/o/<org>/cost/…)  ──┐
        └─ REST /api/v1/cost/* (bearer/session)┤
                                               ▼
                       Server actions / route handlers
                       (auth → org context → Zod → permission + department scope)
                                               ▼
     src/server/cost/*  (domain services: spend, suppliers, saas, procurement,
                         invoices, imports, detection, savings, verification)
                                               ▼
     src/lib/cost/*     (PURE engines, unit-tested: detection rules, 3-way match,
                         savings math, lifecycle state machine, CSV/XLSX parsing)
                                               ▼
                 PostgreSQL (Prisma)  ·  file storage  ·  audit chain
```

**Data scope.** Anyone with `cost.view_all` sees the whole organization. A user who has only `cost.view` sees only their own department's spend. Department managers and employees get this by default. The scope is applied in every query (`costScope(ctx)`), not in the UI.

**Money.** Every spend record stores the original `amount` + `currency` **and** the converted `baseAmount` plus the `fxRate` used. Conversion uses the organization's manual dated exchange rates and is never recomputed silently. All arithmetic uses `Decimal`.

**Honesty rules built into the engines:**
- A finding carries evidence (record ids, numbers, the formula used) and a confidence level. Nothing is labelled fraud.
- License inactivity is only flagged when activity data exists (imported or from an integration).
- Savings buckets are never mixed. **Identified potential** comes from findings and new opportunities, **approved pipeline** from approved/in-progress opportunities, **implemented** from implemented opportunities, and **verified realized** from verified verifications only. Estimated savings are never shown as actual.
- Verified savings cannot be counted twice. Two verifications of the same target with overlapping periods are refused.

## 3. ERD (implemented in this phase)

```mermaid
erDiagram
  Organization ||--o{ Branch : has
  Organization ||--o{ Supplier : has
  Organization ||--o{ Employee : has
  Organization ||--o{ SpendTransaction : has
  Organization ||--o{ Subscription : has
  Organization ||--o{ PurchaseOrder : has
  Organization ||--o{ SupplierInvoice : has
  Organization ||--o{ CostBudget : has
  Organization ||--o{ CostFinding : has
  Organization ||--o{ SavingsOpportunity : has
  Organization ||--o{ ImportJob : has
  Department ||--o{ SpendTransaction : "charged to"
  Department ||--o{ Employee : employs
  Branch ||--o{ SpendTransaction : "incurred at"
  Supplier ||--o{ SpendTransaction : paid
  Supplier ||--o{ Subscription : sells
  Supplier ||--o{ PurchaseOrder : receives
  Supplier ||--o{ SupplierInvoice : issues
  Subscription ||--o{ SubscriptionLicense : seats
  Subscription ||--o{ SubscriptionPrice : "price history"
  PurchaseOrder ||--o{ PurchaseOrderItem : lines
  PurchaseOrder ||--o{ GoodsReceipt : receipts
  GoodsReceipt ||--o{ GoodsReceiptItem : lines
  PurchaseOrder ||--o{ SupplierInvoice : "matched to"
  SupplierInvoice ||--o{ SupplierInvoiceItem : lines
  CostFinding |o--o| SavingsOpportunity : "converted to"
  SavingsOpportunity ||--o{ OpportunityEvent : "append-only history"
  SavingsOpportunity ||--o{ SavingsVerification : verified
  ImportJob ||--o{ SpendTransaction : created
```

## 4. API contracts (REST, versioned)

All endpoints:
- are under `/api/v1/cost` and need a signed-in session (an API-key header comes in Phase 5)
- take `?org=<slug>` and return `{ data, meta }` or `{ error }`
- enforce the same permissions and department scope as the UI
- paginate list endpoints with `?page=&pageSize=` (max 200)

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/summary?from&to&departmentId&branchId` | cost.view | Dashboard metrics |
| GET | `/transactions?…filters` | cost.view | Spend ledger (paginated) |
| GET | `/findings?status&type` | cost.view | Leakage findings with evidence |
| POST | `/findings/run` | cost.manage | Run the detection engine |
| GET | `/opportunities?status` | cost.view | Savings opportunities |
| GET | `/opportunities/:id` | cost.view | Opportunity + history + verifications |

Mutations go through server actions with the same validation. REST mutations come in Phase 5 together with API keys.

## 5. External integrations — authentication requirements

| Integration | Auth needed | Status |
|---|---|---|
| Google Workspace (license activity) | OAuth 2.0 client + admin consent, `admin.directory.user.readonly`, `admin.reports.audit.readonly` | Phase 5. Until then, import license activity by CSV. |
| Microsoft 365 | Entra ID app registration, Graph `User.Read.All`, `Reports.Read.All` | Phase 5 |
| AWS cost | IAM user/role with `ce:GetCostAndUsage` (read-only) | Phase 5 |
| Accounting (QuickBooks/Xero) | OAuth 2.0 app | Phase 5 |
| LLM provider (AI assistant) | API key of a provider you choose | Phase 9. The assistant is disabled without a key. |

No integration is shown as connected unless its credentials are stored encrypted **and** a live connection test has passed.

## 6. Roadmap and status

| Phase | Scope | Status |
|---|---|---|
| 1 | Repository analysis, architecture, ERD, API contracts, plan | **Done** (this document) |
| 2 | Schema + migrations, cost permissions, 7 new default roles, department data scope, role sync for existing orgs | **Done** (tested) |
| 3 | Cost dashboard | **Done** — `/o/<org>/cost`, API, executive report; e2e tested |
| 4 | Spend ledger, suppliers, subscriptions + licenses, workforce register, budgets, procurement (PO → approval → receipt), supplier invoices with three-way match | **Done** — pages for spend, suppliers, SaaS, workforce, budgets, procurement, invoices; e2e tested |
| 5 | CSV/XLSX imports with validation, preview, duplicates, history | File imports **done** (upload, preview, commit, history; e2e tested). API keys, webhooks and live connectors: **remaining** |
| 6 | Leakage detection engine (rules + nightly job) | **Done** — Leakage page with evidence, dismiss/convert; nightly job |
| 7 | Savings opportunities lifecycle + verification engine | **Done** — opportunity pages, lifecycle, independent verification; e2e tested |
| 8 | Cross-department rules (IT×HR, procurement×finance, branch comparison) | **Done** within the Phase 6 engine |
| 9 | AI assistant (provider-independent, evidence-grounded) | Remaining. Needs an LLM API key. |
| 10 | Automation rule builder, BullMQ | Remaining |
| 11 | CostIQ reports and scheduled reports | Six cost reports (CSV/Excel/PDF) **done**; scheduled delivery **remaining** |
| 12 | Security hardening (MFA, RLS, credential encryption), CI | Remaining |
| 13 | Docker, deployment, monitoring | Remaining |

Section 7 is kept up to date as phases land.

## 7. What you (the owner) need to do

Phases 1–8 run on PostgreSQL alone. To get them running:

1. `cp .env.example .env` and set `DATABASE_URL` and `ENCRYPTION_KEY` (`openssl rand -base64 32`).
2. `npm install`
3. `npm run db:migrate` — creates the CostIQ tables.
4. `npm run roles:sync` — only if you already had organizations; adds the new CostIQ roles and permissions to them.
5. `npm run db:seed` — optional demo data (clearly labelled "Demo organization"). Logins such as `cfo@northwind.test` / `Demo@12345`.
6. `npm run build && npm start`, then open `/o/<org>/cost`.
7. Schedule `npm run jobs` once a night (cron or your host's scheduler). It re-runs leakage detection and clears stale import previews.

Later phases need:

1. **AI assistant (Phase 9).** Choose a provider and create an API key, then put it in `.env` as `AI_PROVIDER` and `AI_API_KEY`. Never paste it in chat.
2. **Google Workspace / Microsoft 365 / AWS (Phase 5).** Create the app registration or IAM role listed in section 5 and give its client id and secret to the app's Integrations page.
3. **Redis (Phase 10).** Any managed Redis (Upstash and Redis Cloud have free tiers); set `REDIS_URL`.
