# Architecture and rules

## Layout

```
prisma/            schema, migrations (incl. append-only triggers), seed
src/app/           routes: (auth), o/[org]/… staff app, portal/[org]/… client portal, admin, account, api/
src/server/        business logic (one module per domain) + actions/ (Zod-validated server actions)
src/lib/           context & permissions, calc/ (pure, unit-tested formulas), audit, storage, email, export
src/components/    ui/ primitives, app/ shared widgets, domain components (tasks, finance, qa…)
tests/             unit/ (pure formulas) and integration/ (real PostgreSQL)
scripts/           jobs runner, e2e smoke test, Node alias loader for scripts
```

Every mutation follows the same path: a client form calls a **server action**. The action parses the input with a **Zod schema**, loads the **org context** (user, membership, role and permissions), and calls a **server function**. That function checks permissions and tenant scope, writes inside a transaction, appends to the audit trail and sends notifications.

## Multi-tenancy

- Every tenant-owned row has an `orgId`. Routes are `/o/<org-slug>/…`, and the slug resolves to a membership. If the user has no active membership, they get a 404, so the organization's existence is never revealed.
- Every query is built from `projectScope(ctx)` or `taskScope(ctx)`, or an explicit `orgId` filter. Records referenced by id (users, clients, milestones, statuses) are re-checked against the organization before use.
- Suspended organizations and suspended or disabled members lose access immediately.
- Super Admins manage organizations and users at `/admin`. They do not read tenant data from there.

## Security

- **Server-side authorization everywhere.** Navigation and buttons are hidden by permission for convenience only. Every server function and API route checks permissions again. The integration tests call server functions directly with low-privilege contexts to prove this.
- **Sessions:**
  - Random 256-bit token in an httpOnly, SameSite=Lax cookie (Secure in production when `APP_URL` is https).
  - Only the SHA-256 hash of the token is stored.
  - Passwords are hashed with bcrypt.
  - Password changes revoke the user's other sessions.
- **Rate limiting** on sign-in, registration, password reset and verification emails.
- **Uploads:**
  - Extension allow-list.
  - Declared MIME type must match the extension.
  - Magic-byte check for binary formats.
  - Size limit (`MAX_UPLOAD_MB`).
  - Random storage keys.
  - Downloads only through `/api/files/:id`, which re-checks access, sends `nosniff` with a sandboxed CSP, and serves inline only images and PDFs.
- **Client portal isolation:**
  - Client users can reach only `/portal/<org>`.
  - They see only projects of their own client account that have the portal enabled.
  - Portal queries select an explicit field allow-list (`src/server/portal.js`), so budgets, costs, internal comments, internal files, team workload and audit data never leave the server.

## Roles

There is one platform role (**Super Admin**) and nine default organization roles:

- Owner
- Admin
- Project Manager
- Team Lead
- Developer
- QA Tester
- Finance Manager
- Client
- Viewer

Each role is a set of permission keys (`src/lib/permissions.js`). Admins can adjust the default roles, except Owner, and create custom roles (Settings → Roles). Project managers also get elevated rights on the projects they manage.

## Project health (`src/lib/calc/health.js`)

Health is calculated, never typed in. Each project gets the worst state among its reasons, and the reasons are shown next to the badge.

| Condition | Result |
|---|---|
| Status Cancelled / On hold | Cancelled / On Hold |
| Completed or delivered with every milestone approved | Completed (otherwise At Risk) |
| Deadline passed | Delayed |
| Deadline within the warning window and progress < 80% | At Risk |
| ≥ 25 points behind schedule (time elapsed % − progress %) | At Risk |
| Overdue tasks ≥ 25% of tasks | Delayed |
| Overdue tasks ≥ 10% of tasks, or ≥ 3 overdue | At Risk |
| Milestone past its deadline without approval | At Risk |
| No activity for 14 days | At Risk |
| Over budget, or ≥ 90% of budget used with < 90% progress | At Risk |

All thresholds are organization settings (Settings → Workflows).

## Task accountability

- **Assignment history is append-only.** The database rejects UPDATE and DELETE on `TaskHistory`. Every assignment, reassignment (with reason), status change, deadline change, completion, review, reopening and delay explanation is a new row.
- The **original deadline** is stored once (`originalDueDate`) and never overwritten. Every deadline change requires a reason.
- **Reopening a task requires a reason** and increments `reopenCount`.
- **Delay explanations** have categories. A delay caused by a blocked dependency, a client decision, a management change or a scope change is **excused**. Excused delays are reported separately and never counted against the employee.
- **Performance metrics are factual counts:**
  - assigned, completed, completed on time
  - completed late (excused / not excused)
  - overdue (excused / not excused)
  - reopened, awaiting review
  - average completion days, hours logged, workload vs capacity

  There is no score and no ranking. Tables are sorted by name, and the page states that the figures need context. Nothing in the system makes employment decisions.
- **No surveillance.** Time is tracked only by timers people start themselves or by manual entries. There are no screenshots, keystroke logging, activity monitoring or location tracking.

## Audit trail (`src/lib/audit.js`)

- Every sensitive change is written to `AuditLog` inside the same transaction as the change.
- Entries are **hash-chained** per organization. Each row stores a sequence number, the previous entry's hash, and a SHA-256 hash of its own content plus that previous hash. A per-organization advisory lock serializes writes.
- The database rejects UPDATE and DELETE on `AuditLog`, so the application can only append.
- Audit → *Verify integrity* recomputes the whole chain and reports the first broken entry.
- Only roles with `audit.view` can open the audit trail. The project Activity tab hides financial entries from users without `finance.view`.
