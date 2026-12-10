# Implementation status

This report lists what was verified and how, plus known limitations. No feature is listed as done unless it was exercised by tests or by the end-to-end smoke test against a production build.

## How it was verified

| Check | Result |
|---|---|
| `npm run build` (production build) | Passes, no errors |
| `npm test` — 165 unit + integration tests on real PostgreSQL | All pass |
| `prisma migrate deploy` on an empty database + schema drift check | Clean, no drift |
| `npm run db:seed` — demo data created through the real server functions | Succeeds; business rules enforced (it caught two seed mistakes) |
| `npm run test:e2e` — 170 checks across the roles, the client portal and another tenant on `next start` | All pass, 0 server errors in the log |
| `docker build` | Not verified in the build sandbox, which cannot reach the Debian package mirrors. CI builds the image on GitHub. |

The smoke test found and fixed four real bugs that unit tests could not see:

1. Server pages passed functions to client components, which crashed every page with tabs.
2. The invoice and client pages had the same function-passing problem.
3. Chart colours were imported from a client module and arrived undefined.
4. A wrong field name broke the project Finance tab.

## Implemented

**Platform and access**
- Organizations, with an isolated second tenant in the demo.
- Super Admin console (`/admin`): suspend organizations, disable users, grant or revoke super admin.
- Registration with workspace creation, sign-in, sign-out, email verification, password reset, invitation links, profile and password change, and active-session list.
- Rate limiting on auth endpoints.
- Nine default organization roles plus Super Admin, editable permissions and custom roles, all enforced on the server.
- Settings: organization profile and branding (colour and logo), members (edit role, department, capacity; suspend; remove), invitations, roles, departments, task statuses (workflow), custom fields, expense categories, workflow and alert thresholds, project templates.

**Projects and tasks**
- Projects with all fields, members, custom fields, templates (create from one, save as one), archive and restore, and delete with typed confirmation.
- Project tabs:
  - Overview
  - Tasks
  - Milestones
  - Team
  - Finance
  - Documents
  - Discussion
  - QA
  - Risks
  - Change requests
  - Activity
  - Settings
- Tasks:
  - Subtasks, multiple assignees, dependencies (cycle-checked), checklists.
  - Daily, weekly or monthly recurrence.
  - Comments with @mentions, attachments and completion evidence.
  - History, overdue tracking, review and approval, reopening with a reason.
  - Deadline changes with a reason and the original deadline preserved.
  - Delay explanations, start/stop timer, manual time.
- Task views:
  - Kanban board (drag and drop changes status)
  - Sortable list
  - Monthly calendar
  - Weekly timeline
  - Gantt chart with original-deadline markers
  - My tasks
  - Team tasks
- Milestones:
  - Manual or automatic progress.
  - Manager approval, then client approval when required.
  - Deliverables with client review.
  - Approval and progress history, plus linked payment schedules.

**Finance** (see [FINANCE.md](FINANCE.md))
- Invoices with line items, tax and discount, issue, cancel with reason, PDF export.
- Manual payments with duplicate prevention, allocation validation, refunds, cancellation and receipts.
- Payment schedules with all six statuses.
- Expenses with approval flow, receipts and an optional auto-approve limit.
- Budgets with change history and alerts at 50%, 75%, 90% and overrun, plus near-deadline/low-budget alerts.
- Profitability per project and for the whole organization.
- ETB, USD and EUR with manual dated exchange rates. Original amounts are never overwritten.

**Delivery and quality**
- Time tracking: timers, weekly timesheet, edit and delete own entries.
- Team workload and capacity.
- Factual performance metrics with excused-delay handling and no rankings.
- QA: bugs with status flow and comments, test cases and executions, releases, deployments, feature and tech-debt backlog.
- Risk register (probability × impact).
- Change requests that can optionally extend the budget, restricted to finance managers.

**Communication and oversight**
- Project discussions (internal or client-visible), announcements, meetings with action items (optionally turned into tasks), decision log.
- In-app notifications with per-type preferences and optional email.
- Executive dashboard with calculated health reasons, sortable management table and an attention centre.
- Customizable dashboard widgets.
- Ten management reports with live preview and PDF, Excel and CSV export.
- Global search (Ctrl/Cmd + K).
- Hash-chained, append-only audit trail with integrity verification (admins only).
- Archive centre.

**Client portal**
- Shared projects only, with progress, approved milestones and deliverables.
- Approve or request changes on milestones and deliverables.
- Shared documents, messages with the project manager, invoices with PDF, and payments.
- Internal data is excluded at query level, and this is tested.

**Security and operations**
- Optional TOTP two-factor sign-in with single-use recovery codes, plus an organization policy that requires it. Secrets are encrypted with `ENCRYPTION_KEY`.
- Scheduled reports (daily, weekly or monthly). Each recipient gets the report generated with their own permissions. Only members with `report.schedule` can send reports to others.
- Dockerfile, Docker Compose (PostgreSQL, app, jobs runner) and GitHub Actions CI.

**Planning and communication**
- Project status updates (project **Updates** tab): leads post On track / At risk / Off track updates with highlights, blockers and next steps. Members are notified; the overview shows the latest one and nudges the lead after 7 days without an update. Updates marked "Share with the client" appear in the client portal (and notify its users); the others never reach the portal, which is tested.
- Time off and team availability (`/team/availability`): members record their own time off; people managers (`member.manage`) can record it for others and add organization holidays. A 4-week grid shows who is away. Colleagues see only "Away"; the type and note are visible to the person and people managers and are kept out of the audit summary. Time off reduces capacity on the Team page and in the Team Workload report, a task shows a warning when an assignee is away on its due date, and members see their own tasks that fall due while they are away.
- Calendar subscription (My work → Calendar subscription): a private iCalendar (.ics) URL with the member's due tasks, milestones of their projects, their meetings, their time off and holidays. Only a SHA-256 of the token is stored, the URL is shown once, it can be replaced or turned off, and each fetch re-checks membership, permissions, suspension and the MFA policy.

- Saved task views (Tasks page): save the current filters and layout as a named view, shown as one-click chips above the filters. Views are personal; team leads (`task.assign` or `project.edit`) can share one with everyone. Only task-filter parameters are stored. Owners delete their own views; `settings.manage` can remove shared ones.
- Task handover for time off (`/team/availability`): before an absence, the person (or a people manager) hands open tasks due by its end to a colleague, with a note. The colleague replaces the away person on each task; a REASSIGNED history row keeps the note, and both people are notified. Colleagues who are away themselves aren't offered or accepted. Without `task.assign`, a task can only go to someone already on its project.
- Client satisfaction: portal users rate a project 1–5 with an optional comment ("How are we doing?"). A new rating within 30 days replaces the person's last one. The project manager is notified; project leads and client managers see the 90-day average, the change against the previous 90 days, the score distribution and recent comments on the project overview. Ratings concern the project, never individual staff.

- Client requests (portal "Your requests" card; project **Client requests** tab with a count of unanswered ones): clients raise a change, a question or a problem. Project leads and client managers reply and set a status (a reason is required to decline), or turn the request into a task (labelled `client-request`) or, for changes, a change request carrying the client's name. When a linked task is completed (or its review approved), the request is marked done and the client is notified. The client sees status and replies, never the internal task or change request. One person can have at most 10 unanswered requests per project.
- Checklist templates (Settings → Checklists, for `settings.manage` or `task.assign`): reusable checklists entered one item per line (up to 50). On any task, "Add from template…" appends the items, skipping ones already on the checklist; editing or deleting a template never changes existing tasks.
- Project retrospectives (project **Retro** tab): staff with access to the project add cards under Went well / To improve / Ideas to try and vote once per card; cards sort by votes. Authors and leads delete cards; leads turn improvements and ideas into tasks (labelled `retro`). Votes are on cards, never on people. Clients have no access.

**CostIQ moved out.** Cost intelligence is now a separate application ([Riham-Awol/SaveUP](https://github.com/Riham-Awol/SaveUP)). Migration `20261211000000_remove_costiq` drops its tables here; `npm run roles:sync` cleans up the roles.

## Vercel deployment support

- `vercel.json` sets the build command (`prisma migrate deploy` before `next build`) and a daily Vercel Cron call to `/api/cron`. The route accepts GET (Vercel Cron) and POST, both with `Authorization: Bearer $CRON_SECRET`.
- `DIRECT_URL` holds the direct connection that migrations need when `DATABASE_URL` is a pooled connection.
- On Vercel, uploads are capped at 4 MB, local-disk storage is refused (Supabase Storage is required) and the in-process job timer is off.
- Verified locally: production build, cron auth (401 without the secret, 200 with it, for both GET and POST), tests, e2e. **Not verified:** a live deployment on Vercel with hosted Postgres and Supabase Storage.

## Known limitations and possible next steps

- **Email** works through any SMTP server (`EMAIL_PROVIDER=smtp`) but is off by default. It was tested only in "disabled/logged" mode here, because no SMTP server was available.
- **Supabase storage driver** is implemented but was not tested against a live Supabase project. Local-disk storage is tested.
- **Uploads** are not virus-scanned. Validation covers extension, MIME type, magic bytes and size. Add ClamAV or similar if untrusted parties upload files.
- **Timeline and Gantt views are read-only.** Reschedule by editing the task, which records the reason. Only the Kanban board supports drag and drop.
- **No real-time push.** Pages refresh after actions, and notifications update on navigation.
- **Exchange rates are manual by design.** There is no automatic rate feed, to avoid paid APIs.
- **English only.** There is no i18n layer yet.
- **The E2E smoke test checks page rendering, role access and exports.** It does not click through every form. Form logic is covered by the server-function integration tests.
