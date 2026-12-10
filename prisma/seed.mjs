/**
 * TaskFlow demo seed.
 *
 *   npm run db:seed              # seeds an empty database
 *   SEED_RESET=1 npm run db:seed # wipes ALL data first (refused when NODE_ENV=production)
 *
 * Everything is created through the same server functions and Zod schemas the app's
 * server actions use, so the demo data obeys the real business rules (audit chain,
 * assignment history, invoice totals, duplicate-payment checks, budget alerts…).
 * Only a few timestamps (task createdAt/completedAt) are back-dated afterwards so the
 * trend charts have history to show.
 */
import { register } from "node:module";
register(new URL("../scripts/alias-hooks.mjs", import.meta.url));

const { prisma } = await import("@/lib/db");
const auth = await import("@/server/auth");
const { loadOrgContext } = await import("@/lib/context");
const v = await import("@/lib/validation");
const projects = await import("@/server/projects");
const tasks = await import("@/server/tasks");
const ms = await import("@/server/milestones");
const fin = await import("@/server/finance");
const org = await import("@/server/org");
const time = await import("@/server/time");
const qa = await import("@/server/qa");
const comms = await import("@/server/comms");
const su = await import("@/server/status-updates");
const timeOff = await import("@/server/time-off");
const views = await import("@/server/saved-views");
const ho = await import("@/server/handover");
const fb = await import("@/server/client-feedback");
const creq = await import("@/server/client-requests");
const ckl = await import("@/server/checklist-templates");
const retro = await import("@/server/retros");
const { runJobs } = await import("@/server/jobs");

const PASSWORD = process.env.SEED_PASSWORD || "Demo@12345";
const DAY = 86400000;
const today = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00.000Z");
const day = (n) => new Date(today.getTime() + n * DAY);
const at = (n, hour = 9) => new Date(today.getTime() + n * DAY + hour * 3600000);
const iso = (d) => d.toISOString().slice(0, 10);

/** Parse with the action's schema, then call the server function — exactly like a server action. */
const call = (schema, fn) => async (ctx, input) => fn(ctx, schema ? schema.parse(input) : input);

const createProject = call(v.projectSchema, projects.createProject);
const createTask = call(v.taskSchema, tasks.createTask);
const reassign = call(v.reassignSchema, tasks.reassignTask);
const changeStatus = call(v.statusChangeSchema, tasks.changeStatus);
const complete = call(v.completeTaskSchema, tasks.completeTask);
const changeDue = call(v.dueDateChangeSchema, tasks.changeDueDate);
const explainDelay = call(v.delaySchema, tasks.explainDelay);
const addDep = call(v.dependencySchema, tasks.addDependency);
const addCheck = call(v.checklistSchema, tasks.addChecklistItem);
const comment = call(v.commentSchema, comms.addComment);
const saveMilestone = call(v.milestoneSchema, ms.saveMilestone);
const saveDeliverable = call(v.deliverableSchema, ms.saveDeliverable);
const saveInvoice = call(v.invoiceSchema, fin.saveInvoice);
const recordPayment = call(v.paymentSchema, fin.recordPayment);
const saveSchedule = call(v.scheduleSchema, fin.saveSchedule);
const saveExpense = call(v.expenseSchema, fin.saveExpense);
const decideExpense = call(v.expenseDecisionSchema, fin.decideExpense);
const logTime = call(v.timeEntrySchema, time.saveTimeEntry);
const saveBug = call(v.bugSchema, qa.saveBug);
const bugStatus = call(v.bugStatusSchema, qa.changeBugStatus);
const saveTestCase = call(v.testCaseSchema, qa.saveTestCase);
const execTest = call(v.testExecutionSchema, qa.recordExecution);
const saveBacklog = call(v.backlogSchema, qa.saveBacklogItem);
const saveCR = call(v.changeRequestSchema, qa.saveChangeRequest);
const decideCR = call(v.changeRequestDecisionSchema, qa.decideChangeRequest);
const saveRelease = call(v.releaseSchema, qa.saveRelease);
const deploy = call(v.deploymentSchema, qa.recordDeployment);
const saveRisk = call(v.riskSchema, qa.saveRisk);
const announce = call(v.announcementSchema, comms.postAnnouncement);
const saveMeeting = call(v.meetingSchema, comms.saveMeeting);
const actionItem = call(v.actionItemSchema, comms.addActionItem);
const decision = call(v.decisionSchema, comms.recordDecision);
const addRate = call(v.exchangeRateSchema, org.addExchangeRate);
const postUpdate = call(v.statusUpdateSchema, su.saveStatusUpdate);
const saveTimeOff = call(v.timeOffSchema, timeOff.saveTimeOff);
const saveView = call(v.savedViewSchema, views.saveView);
const handOver = call(v.handoverSchema, ho.handOver);
const rate = call(v.clientFeedbackSchema, fb.submitFeedback);

// ───────────────────────── setup ─────────────────────────
if (process.env.SEED_RESET === "1") {
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to wipe a production database.");
  const tables = await prisma.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
  console.log("Database wiped.");
}
if (await prisma.organization.findFirst({ where: { slug: "northwind-digital" } })) {
  console.log("Demo data already present (organization 'northwind-digital'). Use SEED_RESET=1 to re-seed.");
  process.exit(0);
}

async function user(name, email, extra = {}) {
  const u = await auth.registerUser({ name, email, password: PASSWORD });
  return prisma.user.update({ where: { id: u.id }, data: { emailVerifiedAt: new Date(), ...extra } });
}
const ctxOf = async (u, o) => ({ ...(await loadOrgContext(u.id, o.id, { byId: true })), ip: "seed" });
async function member(o, u, roleKey, extra = {}) {
  const role = await prisma.role.findUnique({ where: { orgId_key: { orgId: o.id, key: roleKey } } });
  await prisma.membership.create({ data: { orgId: o.id, userId: u.id, roleId: role.id, ...extra } });
}

console.log("Seeding TaskFlow demo data…");
const superAdmin = await user("Platform Admin", "superadmin@taskflow.local", { isSuperAdmin: true });
const owner = await user("Selam Tesfaye", "owner@northwind.test");
const admin = await user("Daniel Mekonnen", "admin@northwind.test");
const pm1 = await user("Hanna Girma", "pm@northwind.test");
const pm2 = await user("Marcus Reid", "pm2@northwind.test");
const lead = await user("Yonas Alemu", "lead@northwind.test");
const dev1 = await user("Liya Bekele", "dev@northwind.test");
const dev2 = await user("Samuel Okafor", "dev2@northwind.test");
const dev3 = await user("Ruth Haile", "designer@northwind.test");
const qaU = await user("Abel Tadesse", "qa@northwind.test");
const finU = await user("Meron Assefa", "finance@northwind.test");
const viewer = await user("Kidus Wolde", "viewer@northwind.test");
const clientU = await user("Tigist Fikru", "client@acacia.test");

const nw = await auth.createOrganization(owner.id, { name: "Northwind Digital", baseCurrency: "USD" });
await prisma.organization.update({ where: { id: nw.id }, data: { isDemo: true, email: "billing@northwind.test", phone: "+251 11 555 0100", address: "Bole Road, Addis Ababa", invoicePrefix: "NWD", website: "https://northwind.test" } });
const depts = Object.fromEntries((await prisma.department.findMany({ where: { orgId: nw.id } })).map((d) => [d.name, d.id]));
await member(nw, admin, "ADMIN", { departmentId: depts.Management, jobTitle: "Operations Director" });
await member(nw, pm1, "PROJECT_MANAGER", { departmentId: depts.Management, jobTitle: "Senior Project Manager" });
await member(nw, pm2, "PROJECT_MANAGER", { departmentId: depts.Management, jobTitle: "Project Manager" });
await member(nw, lead, "TEAM_LEAD", { departmentId: depts.Engineering, jobTitle: "Engineering Lead" });
await member(nw, dev1, "DEVELOPER", { departmentId: depts.Engineering, jobTitle: "Full-stack Developer" });
await member(nw, dev2, "DEVELOPER", { departmentId: depts.Engineering, jobTitle: "Mobile Developer", weeklyCapacityHours: 32 });
await member(nw, dev3, "DEVELOPER", { departmentId: depts.Design, jobTitle: "UI/UX Designer" });
await member(nw, qaU, "QA_TESTER", { departmentId: depts.QA, jobTitle: "QA Engineer" });
await member(nw, finU, "FINANCE_MANAGER", { departmentId: depts.Finance, jobTitle: "Finance Manager" });
await member(nw, viewer, "VIEWER", { jobTitle: "Board observer" });

const O = await ctxOf(owner, nw);
const F = await ctxOf(finU, nw);
const H = await ctxOf(pm1, nw);
const M = await ctxOf(pm2, nw);
const L = await ctxOf(lead, nw);
const D1 = await ctxOf(dev1, nw);
const D2 = await ctxOf(dev2, nw);
const D3 = await ctxOf(dev3, nw);
const Q = await ctxOf(qaU, nw);

await addRate(F, { currency: "ETB", rateToBase: "0.0072", effectiveDate: iso(day(-120)) });
await addRate(F, { currency: "ETB", rateToBase: "0.0069", effectiveDate: iso(day(-30)) });
await addRate(F, { currency: "EUR", rateToBase: "1.08", effectiveDate: iso(day(-120)) });

// Clients
const mkClient = (data) => prisma.client.create({ data: { orgId: nw.id, ...data } });
const acacia = await mkClient({ name: "Acacia Logistics", companyName: "Acacia Logistics PLC", email: "it@acacia.test", phone: "+251 11 555 0200", currency: "ETB", address: "Kazanchis, Addis Ababa" });
const meskel = await mkClient({ name: "Meskel Health Group", email: "projects@meskelhealth.test", currency: "USD" });
const harbor = await mkClient({ name: "Harbor & Pine Retail", email: "digital@harborpine.test", currency: "EUR", address: "Rotterdam, NL" });
const sunbird = await mkClient({ name: "Sunbird Analytics", email: "cto@sunbird.test", currency: "USD" });
await member(nw, clientU, "CLIENT", { clientId: acacia.id });

const statuses = Object.fromEntries((await prisma.taskStatus.findMany({ where: { orgId: nw.id } })).map((s) => [s.name, s.id]));
const cat = Object.fromEntries((await prisma.expenseCategory.findMany({ where: { orgId: nw.id } })).map((c) => [c.key, c.id]));

await prisma.customFieldDefinition.create({ data: { orgId: nw.id, entity: "PROJECT", key: "contract_ref", label: "Contract reference", type: "TEXT", order: 0 } });
await prisma.customFieldDefinition.create({ data: { orgId: nw.id, entity: "TASK", key: "platform", label: "Platform", type: "SELECT", options: ["Web", "Android", "iOS", "Backend"], order: 0 } });

// ───────────────────────── helpers for tasks ─────────────────────────
/** Create a task and drive it to a state. `done`: days ago it was completed (back-dated). */
async function task(ctx, p, t) {
  const created = await createTask(ctx, {
    projectId: p.id, milestoneId: t.milestoneId, parentId: t.parentId, title: t.title, description: t.description,
    priority: t.priority || "MEDIUM", startDate: t.start != null ? iso(day(t.start)) : null, dueDate: t.due != null ? iso(day(t.due)) : null,
    estimatedHours: t.est ?? null, labels: t.labels || [], assigneeIds: t.assignees || [], departmentId: t.dept ? depts[t.dept] : null,
    customFields: t.platform ? { platform: t.platform } : {}, recurrence: t.recurrence || null,
  });
  const createdAgo = t.createdAgo ?? Math.max(10, -(t.start ?? -10));
  await prisma.task.update({ where: { id: created.id }, data: { createdAt: day(-createdAgo) } });
  if (t.state === "progress") await changeStatus(ctx, { taskId: created.id, statusId: statuses["In Progress"] });
  if (t.state === "review") await changeStatus(ctx, { taskId: created.id, statusId: statuses["In Review"] });
  if (t.state === "done") {
    await complete(ctx, { taskId: created.id, completionNotes: t.notes || "Implemented and verified." });
    const doneAt = at(-(t.doneAgo ?? 3), 15);
    await prisma.task.update({ where: { id: created.id }, data: { completedAt: doneAt } });
  }
  return created;
}

// ───────────────────────── Project 1: Acacia fleet app (ETB, healthy, client portal) ─────────────────────────
const p1 = await createProject(O, {
  name: "Acacia Fleet Tracker", code: "ACA-FLT", type: "MOBILE_APP", status: "IN_PROGRESS", priority: "HIGH", clientId: acacia.id, managerId: pm1.id,
  memberIds: [lead.id, dev1.id, dev2.id, dev3.id, qaU.id], startDate: iso(day(-75)), deadline: iso(day(60)), currency: "ETB",
  contractValue: "1850000", budget: "920000", estimatedCost: "780000", techStack: ["React Native", "Node.js", "PostgreSQL", "Mapbox"],
  description: "Driver mobile app and dispatcher dashboard with live GPS tracking, trip logs and fuel reporting for Acacia's 140-truck fleet.",
  documentation: "## Environments\n- Staging: staging.fleet.acacia.test\n- Production: fleet.acacia.test\n\n## Conventions\nFeature branches, PR review by the lead, QA sign-off before release.",
  clientPortalEnabled: true, clientApprovalRequired: true, customFields: { contract_ref: "ACA/2026/014" },
});
const m11 = await saveMilestone(H, { projectId: p1.id, title: "Discovery & UX design", deadline: iso(day(-45)), startDate: iso(day(-75)), paymentAmount: "370000", clientApprovalRequired: true, responsibleId: dev3.id });
const m12 = await saveMilestone(H, { projectId: p1.id, title: "Driver app MVP", deadline: iso(day(10)), startDate: iso(day(-44)), paymentAmount: "740000", clientApprovalRequired: true, responsibleId: lead.id });
const m13 = await saveMilestone(H, { projectId: p1.id, title: "Dispatcher dashboard & launch", deadline: iso(day(60)), startDate: iso(day(11)), paymentAmount: "740000", clientApprovalRequired: true, responsibleId: pm1.id });

const t1 = [];
t1.push(await task(H, p1, { title: "Stakeholder interviews & requirements", milestoneId: m11.id, assignees: [pm1.id], start: -75, due: -68, est: 16, state: "done", doneAgo: 69, dept: "Management" }));
t1.push(await task(H, p1, { title: "Driver app wireframes", milestoneId: m11.id, assignees: [dev3.id], start: -68, due: -55, est: 30, state: "done", doneAgo: 56, dept: "Design", labels: ["design"] }));
t1.push(await task(H, p1, { title: "High-fidelity UI kit", milestoneId: m11.id, assignees: [dev3.id], start: -55, due: -46, est: 40, state: "done", doneAgo: 47, dept: "Design", labels: ["design"] }));
const apiAuth = await task(H, p1, { title: "Auth & driver onboarding API", milestoneId: m12.id, assignees: [dev1.id], start: -44, due: -30, est: 24, state: "done", doneAgo: 31, dept: "Engineering", platform: "Backend", labels: ["api"] });
const gps = await task(H, p1, { title: "Background GPS tracking service", milestoneId: m12.id, assignees: [dev2.id], start: -35, due: -12, est: 48, state: "done", doneAgo: 9, dept: "Engineering", platform: "Android", priority: "HIGH", labels: ["mobile"] });
const tripLog = await task(H, p1, { title: "Trip log & fuel entry screens", milestoneId: m12.id, assignees: [dev2.id, dev3.id], start: -20, due: 4, est: 36, state: "progress", dept: "Engineering", platform: "Android", labels: ["mobile"] });
const offline = await task(H, p1, { title: "Offline sync for poor-coverage routes", milestoneId: m12.id, assignees: [dev1.id], start: -10, due: 8, est: 30, state: "progress", dept: "Engineering", priority: "HIGH", platform: "Backend" });
const pushN = await task(H, p1, { title: "Push notifications for dispatch", milestoneId: m12.id, assignees: [dev1.id], start: 2, due: 9, est: 12, dept: "Engineering", platform: "Backend" });
await task(H, p1, { title: "Dispatcher live map", milestoneId: m13.id, assignees: [lead.id], start: 11, due: 35, est: 50, dept: "Engineering", platform: "Web" });
await task(H, p1, { title: "Fuel consumption reports", milestoneId: m13.id, assignees: [dev1.id], start: 20, due: 45, est: 28, dept: "Engineering", platform: "Web" });
await task(H, p1, { title: "UAT with Acacia dispatch team", milestoneId: m13.id, assignees: [qaU.id, pm1.id], start: 45, due: 55, est: 20, dept: "QA" });
await task(H, p1, { title: "Weekly status report to client", assignees: [pm1.id], due: 2, est: 1, recurrence: { frequency: "WEEKLY", interval: 1 }, dept: "Management" });
await addDep(H, { taskId: pushN.id, dependsOnId: offline.id });
await addDep(H, { taskId: offline.id, dependsOnId: apiAuth.id });
for (const text of ["Trip start/stop", "Odometer photo", "Fuel receipt upload", "Validation & error states"]) await addCheck(D2, { taskId: tripLog.id, text });
await reassign(H, { taskId: offline.id, assigneeIds: [dev1.id], reason: "Samuel focused on GPS battery issues; Liya takes over offline sync", dueDate: iso(day(8)) });
await comment(D2, { taskId: gps.id, body: "Battery drain is down to ~4%/hour with the adaptive interval. @hanna.girma can we demo on Thursday?", isInternal: true });
await comment(H, { taskId: gps.id, body: "Great work — yes, Thursday 10:00 works.", isInternal: true });
await ms.submitMilestone(H, { milestoneId: m11.id, comment: "All design deliverables complete and signed off internally." });
await ms.decideMilestone(O, { milestoneId: m11.id, decision: "APPROVED", comment: "Ready for client sign-off." });
await ms.clientDecideMilestone(await ctxOf(clientU, nw), { milestoneId: m11.id, decision: "APPROVED", comment: "Designs approved by our operations team." });
const del1 = await saveDeliverable(H, { projectId: p1.id, milestoneId: m11.id, title: "UX design package (Figma + PDF)", clientVisible: true });
await ms.submitDeliverable(H, del1.id);
await ms.decideDeliverable(await ctxOf(clientU, nw), { deliverableId: del1.id, decision: "APPROVED", feedback: "Looks great." });
const del2 = await saveDeliverable(H, { projectId: p1.id, milestoneId: m12.id, title: "Driver app beta build (Android APK)", description: "Beta build for 10 pilot drivers.", clientVisible: true });
await ms.submitDeliverable(H, del2.id);
await comment(H, { projectId: p1.id, body: "Hi Tigist — the beta APK for the 10 pilot drivers is ready for your review in the Deliverables section.", isInternal: false });
await comment(await ctxOf(clientU, nw), { projectId: p1.id, body: "Thanks Hanna, we'll install it on the pilot phones tomorrow." });
await comment(H, { projectId: p1.id, body: "Internal: client may ask for iOS in phase 2 — keep an eye on scope.", isInternal: true });

// Finance for p1 (ETB)
const s11 = await saveSchedule(F, { projectId: p1.id, title: "Deposit (20%, incl. VAT)", type: "DEPOSIT", amount: "425500", currency: "ETB", dueDate: iso(day(-70)) });
const s12 = await saveSchedule(F, { projectId: p1.id, milestoneId: m12.id, title: "Driver app MVP (incl. VAT)", type: "MILESTONE", amount: "851000", currency: "ETB", dueDate: iso(day(15)) });
await saveSchedule(F, { projectId: p1.id, milestoneId: m13.id, title: "Final payment (incl. VAT)", type: "FINAL", amount: "851000", currency: "ETB", dueDate: iso(day(65)) });
const inv11 = await saveInvoice(F, { clientId: acacia.id, projectId: p1.id, currency: "ETB", issueDate: iso(day(-72)), dueDate: iso(day(-62)), items: [{ description: "Project deposit — Acacia Fleet Tracker (20%)", quantity: "1", unitPrice: "370000", taxPct: "15" }] });
await fin.sendInvoice(F, inv11.id);
await recordPayment(F, { clientId: acacia.id, projectId: p1.id, invoiceId: inv11.id, scheduleId: s11.id, amount: "425500", currency: "ETB", receivedAt: iso(day(-64)), method: "BANK_TRANSFER", reference: "CBE-TRX-558201" });
const inv12 = await saveInvoice(F, { clientId: acacia.id, projectId: p1.id, milestoneId: m12.id, currency: "ETB", issueDate: iso(day(-2)), dueDate: iso(day(15)), items: [{ description: "Milestone 2 — Driver app MVP", quantity: "1", unitPrice: "740000", taxPct: "15" }] });
await fin.sendInvoice(F, inv12.id);
await recordPayment(F, { clientId: acacia.id, projectId: p1.id, invoiceId: inv12.id, scheduleId: s12.id, amount: "300000", currency: "ETB", receivedAt: iso(day(-1)), method: "BANK_TRANSFER", reference: "CBE-TRX-601377", notes: "Partial payment; balance promised next week." });
for (const [title, amount, c, d, by] of [["Mapbox API — monthly", "9800", "apis", -40, F], ["Google Play developer account", "3600", "subscriptions", -60, D2], ["Pilot driver phones (10)", "145000", "development", -20, F], ["Staging server (DigitalOcean)", "7200", "hosting", -10, D1]]) {
  const e = await saveExpense(by, { projectId: p1.id, categoryId: cat[c], title, amount, currency: "ETB", date: iso(day(d)), vendor: title.split(" ")[0] });
  if (e.status === "PENDING" && by !== F) await decideExpense(F, { expenseId: e.id, decision: "APPROVED" });
  else if (e.status === "PENDING") await decideExpense(O, { expenseId: e.id, decision: "APPROVED" });
}
await saveExpense(D1, { projectId: p1.id, categoryId: cat.transportation, title: "Taxi to Acacia depot for field test", amount: "1200", currency: "ETB", date: iso(day(-3)) }); // stays pending

// ───────────────────────── Project 2: Meskel patient portal (USD, at risk) ─────────────────────────
const p2 = await createProject(O, {
  name: "Meskel Patient Portal", code: "MSK-PP", type: "WEB_APP", status: "IN_PROGRESS", priority: "URGENT", clientId: meskel.id, managerId: pm2.id,
  memberIds: [lead.id, dev1.id, dev3.id, qaU.id], startDate: iso(day(-60)), deadline: iso(day(12)), currency: "USD",
  contractValue: "48000", budget: "30000", estimatedCost: "27000", techStack: ["Next.js", "PostgreSQL", "HL7 FHIR"],
  description: "Appointment booking, lab results and secure messaging for Meskel Health's three clinics.", clientPortalEnabled: false,
});
const m21 = await saveMilestone(M, { projectId: p2.id, title: "Booking & patient accounts", deadline: iso(day(-15)), paymentAmount: "19200" });
const m22 = await saveMilestone(M, { projectId: p2.id, title: "Lab results & messaging", deadline: iso(day(12)), paymentAmount: "28800" });
await task(M, p2, { title: "Patient registration & OTP login", milestoneId: m21.id, assignees: [dev1.id], start: -58, due: -40, est: 30, state: "done", doneAgo: 41, dept: "Engineering" });
await task(M, p2, { title: "Clinic & doctor schedule model", milestoneId: m21.id, assignees: [lead.id], start: -50, due: -35, est: 24, state: "done", doneAgo: 33, dept: "Engineering" });
const booking = await task(M, p2, { title: "Appointment booking flow", milestoneId: m21.id, assignees: [dev1.id], start: -35, due: -18, est: 40, state: "done", doneAgo: 14, dept: "Engineering", priority: "HIGH" });
const fhir = await task(M, p2, { title: "FHIR lab results integration", milestoneId: m22.id, assignees: [lead.id], start: -20, due: -4, est: 60, state: "progress", dept: "Engineering", priority: "URGENT", labels: ["integration"] });
const msg = await task(M, p2, { title: "Secure patient–doctor messaging", milestoneId: m22.id, assignees: [dev1.id], start: -15, due: -2, est: 40, state: "progress", dept: "Engineering", priority: "HIGH" });
const access = await task(M, p2, { title: "Accessibility audit (WCAG 2.2 AA)", milestoneId: m22.id, assignees: [dev3.id], start: -8, due: -1, est: 16, dept: "Design" });
await task(M, p2, { title: "Penetration test fixes", milestoneId: m22.id, assignees: [dev1.id, lead.id], start: 0, due: 9, est: 24, dept: "Engineering", priority: "URGENT" });
await task(M, p2, { title: "Load test with 2,000 concurrent bookings", milestoneId: m22.id, assignees: [qaU.id], start: 2, due: 10, est: 12, dept: "QA" });
await explainDelay(L, { taskId: fhir.id, category: "DEPENDENCY_BLOCKED", explanation: "Meskel's lab vendor only issued sandbox FHIR credentials on day -6; integration could not start earlier.", requestedDueDate: iso(day(6)) });
await explainDelay(D1, { taskId: msg.id, category: "TECHNICAL_ISSUE", explanation: "End-to-end encryption library had a breaking change; migrating to the maintained fork." });
await changeDue(M, { taskId: access.id, dueDate: iso(day(3)), reason: "Client asked to include the new Amharic screens in the audit." });
await reassign(M, { taskId: msg.id, assigneeIds: [dev1.id, dev2.id], reason: "Adding Samuel to recover the schedule" });
await ms.submitMilestone(M, { milestoneId: m21.id });
await ms.decideMilestone(O, { milestoneId: m21.id, decision: "APPROVED", comment: "Accepted by Meskel on the review call." });
const inv21 = await saveInvoice(F, { clientId: meskel.id, projectId: p2.id, milestoneId: m21.id, currency: "USD", issueDate: iso(day(-14)), dueDate: iso(day(-4)), items: [{ description: "Milestone 1 — Booking & patient accounts", quantity: "1", unitPrice: "19200" }] });
await fin.sendInvoice(F, inv21.id); // unpaid → overdue
const inv20 = await saveInvoice(F, { clientId: meskel.id, projectId: p2.id, currency: "USD", issueDate: iso(day(-58)), dueDate: iso(day(-50)), items: [{ description: "Kick-off deposit", quantity: "1", unitPrice: "9600" }] });
await fin.sendInvoice(F, inv20.id);
await recordPayment(F, { clientId: meskel.id, projectId: p2.id, invoiceId: inv20.id, amount: "9600", currency: "USD", receivedAt: iso(day(-52)), method: "ONLINE", reference: "STRIPE-pi_3QmK8" });
for (const [title, amount, c, d] of [["Contract developer — FHIR specialist (80h)", "12800", "development", -12], ["AWS HealthLake sandbox", "1450", "hosting", -25], ["Security scanning licence", "2900", "subscriptions", -30], ["Twilio SMS for OTP", "640", "apis", -8], ["Accessibility consultant", "4200", "design", -5]]) {
  const e = await saveExpense(F, { projectId: p2.id, categoryId: cat[c], title, amount, currency: "USD", date: iso(day(d)) });
  if (e.status === "PENDING") await decideExpense(O, { expenseId: e.id, decision: "APPROVED" });
}
const rej = await saveExpense(D1, { projectId: p2.id, categoryId: cat.subscriptions, title: "Premium IDE licence", amount: "249", currency: "USD", date: iso(day(-6)) });
if (rej.status === "PENDING") await decideExpense(F, { expenseId: rej.id, decision: "REJECTED", note: "Covered by the company-wide licence." });

// ───────────────────────── Project 3: Harbor & Pine storefront (EUR, client review) ─────────────────────────
const p3 = await createProject(O, {
  name: "Harbor & Pine Storefront", code: "HPR-WEB", type: "WEBSITE", status: "CLIENT_REVIEW", priority: "MEDIUM", clientId: harbor.id, managerId: pm1.id,
  memberIds: [dev3.id, dev1.id, qaU.id], startDate: iso(day(-50)), deadline: iso(day(9)), currency: "EUR",
  contractValue: "22000", budget: "14000", estimatedCost: "12500", techStack: ["Shopify Hydrogen", "Tailwind"], description: "Headless storefront with store locator and loyalty sign-up.",
});
const m31 = await saveMilestone(H, { projectId: p3.id, title: "Storefront build", deadline: iso(day(-5)), paymentAmount: "13200" });
const m32 = await saveMilestone(H, { projectId: p3.id, title: "Go-live & handover", deadline: iso(day(9)), paymentAmount: "8800" });
for (const [title, a, s, d, done] of [["Design system & homepage", dev3.id, -50, -38, 39], ["Product listing & filters", dev1.id, -38, -24, 25], ["Checkout customisation", dev1.id, -24, -12, 13], ["Store locator", dev1.id, -14, -6, 6]]) {
  await task(H, p3, { title, milestoneId: m31.id, assignees: [a], start: s, due: d, est: 24, state: "done", doneAgo: done, dept: a === dev3.id ? "Design" : "Engineering" });
}
await task(H, p3, { title: "Cross-browser QA pass", milestoneId: m32.id, assignees: [qaU.id], start: -4, due: 3, est: 12, state: "review", dept: "QA" });
await task(H, p3, { title: "DNS cut-over & redirects", milestoneId: m32.id, assignees: [dev1.id], start: 6, due: 8, est: 4, dept: "Engineering" });
await ms.submitMilestone(H, { milestoneId: m31.id });
const s31 = await saveSchedule(F, { projectId: p3.id, milestoneId: m31.id, title: "Storefront build (60%, incl. VAT)", type: "MILESTONE", amount: "15972", currency: "EUR", dueDate: iso(day(5)) });
const inv31 = await saveInvoice(F, { clientId: harbor.id, projectId: p3.id, milestoneId: m31.id, currency: "EUR", issueDate: iso(day(-4)), dueDate: iso(day(10)), items: [{ description: "Storefront build", quantity: "1", unitPrice: "13200", taxPct: "21" }] });
await fin.sendInvoice(F, inv31.id);
await recordPayment(F, { clientId: harbor.id, projectId: p3.id, invoiceId: inv31.id, scheduleId: s31.id, amount: "8000", currency: "EUR", receivedAt: iso(day(-1)), method: "BANK_TRANSFER", reference: "SEPA-HP-20931" });
await saveExpense(F, { projectId: p3.id, categoryId: cat.subscriptions, title: "Shopify Plus dev store", amount: "380", currency: "EUR", date: iso(day(-30)) }).then((e) => e.status === "PENDING" && decideExpense(O, { expenseId: e.id, decision: "APPROVED" }));

// ───────────────────────── Project 4: Sunbird analytics (USD, delivered) ─────────────────────────
const p4 = await createProject(O, {
  name: "Sunbird Insights Dashboard", code: "SUN-BI", type: "SAAS", status: "DELIVERED", priority: "MEDIUM", clientId: sunbird.id, managerId: pm2.id,
  memberIds: [dev2.id, dev3.id], startDate: iso(day(-110)), deadline: iso(day(-20)), currency: "USD", contractValue: "26000", budget: "16000", estimatedCost: "15000",
  description: "Multi-tenant analytics dashboard with scheduled PDF exports.",
});
const m41 = await saveMilestone(M, { projectId: p4.id, title: "Full delivery", deadline: iso(day(-20)), paymentAmount: "26000" });
for (const [title, a, s, d, done] of [["Data model & ingestion", dev2.id, -110, -85, 86], ["Dashboard widgets", dev3.id, -85, -55, 52], ["Scheduled PDF exports", dev2.id, -55, -30, 27], ["Tenant onboarding", dev2.id, -35, -22, 21]]) {
  await task(M, p4, { title, milestoneId: m41.id, assignees: [a], start: s, due: d, est: 40, state: "done", doneAgo: done, dept: a === dev3.id ? "Design" : "Engineering" });
}
await ms.submitMilestone(M, { milestoneId: m41.id });
await ms.decideMilestone(O, { milestoneId: m41.id, decision: "APPROVED" });
const inv41 = await saveInvoice(F, { clientId: sunbird.id, projectId: p4.id, milestoneId: m41.id, currency: "USD", issueDate: iso(day(-20)), dueDate: iso(day(-5)), items: [{ description: "Sunbird Insights — full delivery", quantity: "1", unitPrice: "26000" }] });
await fin.sendInvoice(F, inv41.id);
await recordPayment(F, { clientId: sunbird.id, projectId: p4.id, invoiceId: inv41.id, amount: "26000", currency: "USD", receivedAt: iso(day(-8)), method: "BANK_TRANSFER", reference: "WIRE-SB-7781" });
for (const [title, amount, c, d] of [["Contract designer", "5200", "design", -70], ["ClickHouse cloud", "1900", "hosting", -40]]) {
  const e = await saveExpense(F, { projectId: p4.id, categoryId: cat[c], title, amount, currency: "USD", date: iso(day(d)) });
  if (e.status === "PENDING") await decideExpense(O, { expenseId: e.id, decision: "APPROVED" });
}

// ───────────────────────── Project 5: internal ERP maintenance (no client) ─────────────────────────
const p5 = await createProject(O, {
  name: "Internal ERP Maintenance", code: "INT-ERP", type: "MAINTENANCE", status: "PLANNING", priority: "LOW", managerId: lead.id,
  memberIds: [dev2.id], startDate: iso(day(5)), deadline: iso(day(90)), currency: "USD", contractValue: "0", budget: "4000", estimatedCost: "3500",
  description: "Upgrade the internal ERP to the supported framework version and clean up tech debt.",
});
await task(L, p5, { title: "Dependency upgrade plan", assignees: [lead.id], start: 5, due: 15, est: 8, dept: "Engineering" });
await task(L, p5, { title: "Remove legacy reporting module", assignees: [dev2.id], start: 15, due: 40, est: 20, dept: "Engineering" });

// ───────────────────────── Time tracking (last 3 weeks, weekdays) ─────────────────────────
const timePlan = [
  [D1, p1.id, offline.id, 300], [D1, p2.id, msg.id, 180], [D2, p1.id, tripLog.id, 330], [D2, p1.id, gps.id, 120],
  [D3, p1.id, tripLog.id, 150], [D3, p2.id, access.id, 200], [L, p2.id, fhir.id, 360], [Q, p3.id, null, 240], [H, p1.id, null, 90], [M, p2.id, null, 120],
];
for (let back = 20; back >= 0; back--) {
  const d = day(-back);
  if ([0, 6].includes(d.getUTCDay())) continue;
  for (const [ctx, projectId, taskId, minutes] of timePlan) {
    const jitter = ((back * 37 + minutes) % 61) - 30;
    await logTime(ctx, { projectId, taskId, startedAt: at(-back, 9).toISOString(), minutes: Math.max(30, minutes + jitter), description: "Development work", billable: true });
  }
}

// ───────────────────────── QA ─────────────────────────
const rel = await saveRelease(H, { projectId: p1.id, version: "0.9.0-beta", name: "Pilot beta", status: "RELEASED", releaseDate: iso(day(-3)), notes: "First build for pilot drivers." });
await saveRelease(H, { projectId: p1.id, version: "1.0.0", name: "Launch", status: "PLANNED", releaseDate: iso(day(58)) });
await deploy(H, { projectId: p1.id, releaseId: rel.id, environment: "STAGING", version: "0.9.0-beta", status: "SUCCESS", commitRef: "a41c9e2", deployedAt: at(-3, 14).toISOString() });
await deploy(H, { projectId: p1.id, environment: "STAGING", version: "0.8.3", status: "ROLLED_BACK", commitRef: "77be010", notes: "Crash on Android 10 devices.", deployedAt: at(-6, 16).toISOString() });
const b1 = await saveBug(Q, { projectId: p1.id, taskId: gps.id, releaseId: rel.id, title: "GPS stops after 30 min with screen off on Samsung A-series", severity: "CRITICAL", priority: "URGENT", stepsToReproduce: "1. Start trip\n2. Lock screen\n3. Wait 30 minutes", expectedResult: "Location updates continue", actualResult: "Updates stop", environment: "Android 13, Galaxy A14", assigneeId: dev2.id });
await bugStatus(D2, { bugId: b1.id, status: "IN_PROGRESS", note: "Reproduced; battery optimisation kills the service." });
const b2 = await saveBug(Q, { projectId: p1.id, title: "Fuel amount accepts negative numbers", severity: "MINOR", priority: "LOW", assigneeId: dev2.id });
await saveBug(Q, { projectId: p2.id, title: "Booking confirmation email shows UTC time", severity: "MAJOR", priority: "HIGH", assigneeId: dev1.id });
const b4 = await saveBug(Q, { projectId: p3.id, title: "Store locator map blank on Safari 17", severity: "MAJOR", priority: "HIGH", assigneeId: dev1.id });
await bugStatus(D1, { bugId: b4.id, status: "FIXED", note: "Added WebKit-prefixed CSS." });
const tc1 = await saveTestCase(Q, { projectId: p1.id, title: "Driver can start and end a trip", priority: "HIGH", steps: "Login → Start trip → End trip", expectedResult: "Trip saved with distance" });
const tc2 = await saveTestCase(Q, { projectId: p1.id, title: "Fuel entry validation", priority: "MEDIUM", expectedResult: "Only positive amounts accepted" });
await execTest(Q, { testCaseId: tc1.id, releaseId: rel.id, result: "PASSED" });
await execTest(Q, { testCaseId: tc2.id, releaseId: rel.id, result: "FAILED", bugId: b2.id, notes: "Negative values accepted." });
await saveBacklog(H, { projectId: p1.id, type: "FEATURE_REQUEST", title: "iOS driver app", priority: "MEDIUM", status: "OPEN", description: "Raised by Acacia for phase 2." });
await saveBacklog(L, { projectId: p1.id, type: "TECH_DEBT", title: "Replace polling with websockets on dispatcher map", priority: "LOW", status: "PLANNED" });
const cr = await saveCR(H, { projectId: p1.id, title: "Add Amharic language to driver app", reason: "Most drivers prefer Amharic", requestedBy: "Tigist Fikru (Acacia)", costImpact: "95000", scheduleImpactDays: 7 });
await decideCR(O, { changeRequestId: cr.id, status: "APPROVED", note: "Approved on call with Acacia; budget extended.", applyToBudget: true });
await saveCR(M, { projectId: p2.id, title: "Telemedicine video consults", costImpact: "18000", scheduleImpactDays: 30, requestedBy: "Meskel CTO" });

// Risks
await saveRisk(M, { projectId: p2.id, title: "Lab vendor FHIR API instability", probability: 4, impact: 5, status: "MITIGATING", ownerId: lead.id, mitigation: "Cache results and add retry queue; weekly call with vendor." });
await saveRisk(M, { projectId: p2.id, title: "Go-live date fixed by clinic launch event", probability: 3, impact: 4, status: "OPEN", ownerId: pm2.id });
await saveRisk(H, { projectId: p1.id, title: "Driver phones vary widely in Android version", probability: 3, impact: 3, status: "MITIGATING", ownerId: dev2.id, mitigation: "Device lab of 6 popular models." });

// ───────────────────────── Status updates ─────────────────────────
// Posted through the real service (permissions, audit, notifications), then dated back to build a history.
async function update(ctx, daysAgo, data) {
  const u = await postUpdate(ctx, data);
  const when = at(-daysAgo, 16);
  await prisma.projectStatusUpdate.update({ where: { id: u.id }, data: { createdAt: when, updatedAt: when } });
}
await update(H, 14, { projectId: p1.id, state: "ON_TRACK", sharedWithClient: true, summary: "Design sign-off is done and the driver app beta build is ready for the pilot group.", highlights: "Route list and delivery confirmation screens approved by Acacia.", nextSteps: "Start the 10-driver pilot next week and collect feedback in the app." });
await update(H, 7, { projectId: p1.id, state: "ON_TRACK", summary: "Internal: pilot devices are a mix of old and new Android versions; QA is adding two low-end phones to the test matrix.", blockers: "One pilot phone runs Android 8 and needs a fallback for background location.", nextSteps: "Decide by Friday whether to support Android 8 or replace the device." });
await update(H, 1, { projectId: p1.id, state: "ON_TRACK", sharedWithClient: true, summary: "The pilot beta is live with 10 Acacia drivers. Early feedback is positive and no blocking issues have been reported.", highlights: "Pilot started on schedule.\nDelivery confirmations sync within a minute on 4G.", blockers: "Offline sync for poor-coverage routes is still in progress.", nextSteps: "Finish offline sync and push notifications for dispatch, then widen the pilot." });
await update(M, 16, { projectId: p2.id, state: "ON_TRACK", summary: "Patient registration and appointment booking are feature-complete and in QA.", nextSteps: "Start the lab results integration." });
await update(M, 9, { projectId: p2.id, state: "AT_RISK", summary: "The lab vendor's FHIR API has been unstable for a week, which blocks lab results and puts the clinic launch date at risk.", highlights: "Secure messaging design approved.", blockers: "Lab vendor FHIR sandbox returns intermittent 5xx errors; escalated to their support.", nextSteps: "Build a retry queue so results arrive once the API recovers, and agree a fallback scope with the clinic if it isn't fixed in two weeks." });
await update(H, 3, { projectId: p3.id, state: "ON_TRACK", summary: "The storefront is with Harbor & Pine for review. Checkout and DNS cut-over are planned for after sign-off.", nextSteps: "Address review feedback, then schedule the DNS cut-over and redirects." });
await update(M, 20, { projectId: p4.id, state: "ON_TRACK", summary: "Delivered: the Sunbird Insights dashboard is live and handed over. Support moves to the standard maintenance window.", highlights: "Delivered on budget; final invoice settled." });

// ───────────────────────── Time off and holidays ─────────────────────────
// Self-declared by each person (the reason stays private to them and people managers); the holiday is added by the owner.
// Dates are relative to the seed day; `workday` moves a start date off the weekend (forward, or back for past dates).
const workday = (n) => {
  let d = day(n);
  while ([0, 6].includes(d.getUTCDay())) d = new Date(d.getTime() + (n < 0 ? -DAY : DAY));
  return d;
};
const span = (n, len) => { const s = workday(n); return { startDate: iso(s), endDate: iso(new Date(s.getTime() + (len - 1) * DAY)) }; };
const d2Away = await saveTimeOff(D2, { kind: "VACATION", ...span(3, 5), note: "Family visit" });
await saveTimeOff(D3, { kind: "TRAINING", ...span(10, 2), note: "UX research workshop" });
await saveTimeOff(L, { kind: "SICK", ...span(-3, 1) });
await saveTimeOff(Q, { kind: "PERSONAL", ...span(17, 1) });
await saveTimeOff(O, { kind: "HOLIDAY", ...span(12, 1), note: "Company planning day" });

// Samuel hands one task over to a colleague on the same project before his vacation; the rest
// stay on the availability page's "work due while you're away" list for the demo.
{
  const open = await ho.handoverTasks(D2, d2Away);
  const free = new Set((await ho.handoverCandidates(D2, d2Away)).map((m) => m.value));
  for (const t of open) {
    const full = await prisma.task.findUnique({ where: { id: t.id }, select: { project: { select: { members: { select: { userId: true } } } } } });
    const to = full.project.members.map((m) => m.userId).find((u) => u !== dev2.id && free.has(u));
    if (!to) continue;
    await handOver(D2, { timeOffId: d2Away.id, toUserId: to, taskIds: [t.id], note: "Work in progress is on the feature branch; the API contract is in the project documents." });
    break;
  }
}

// ───────────────────────── Saved task views ─────────────────────────
await saveView(H, { name: "Overdue everywhere", query: "due=overdue&view=list", shared: true });
await saveView(H, { name: "Urgent and high", query: "priority=URGENT&view=list" });
await saveView(D1, { name: "My week", query: "scope=my&due=week" });

// ───────────────────────── Client satisfaction ─────────────────────────
// The Acacia portal user rated the fleet app six weeks ago and again this week (through the service, then dated back).
{
  const C = await ctxOf(clientU, nw);
  const first = await rate(C, { projectId: p1.id, rating: 4, comment: "Good progress and clear updates. Would like the pilot schedule a little earlier." });
  await prisma.clientFeedback.update({ where: { id: first.id }, data: { createdAt: at(-42, 11), updatedAt: at(-42, 11) } });
  const second = await rate(C, { projectId: p1.id, rating: 5, comment: "The pilot went smoothly and the drivers like the app. Thanks for the quick fixes." });
  await prisma.clientFeedback.update({ where: { id: second.id }, data: { createdAt: at(-2, 10), updatedAt: at(-2, 10) } });
}

// ───────────────────────── Client requests (portal) ─────────────────────────
{
  const C = await ctxOf(clientU, nw);
  const raise = call(v.clientRequestSchema, creq.submitClientRequest);
  const r1 = await raise(C, { projectId: p1.id, kind: "CHANGE", title: "Show fuel cost per trip in the driver summary", description: "Our finance team wants fuel cost next to each trip, in birr, so they can check claims without the spreadsheet." });
  const r2 = await raise(C, { projectId: p1.id, kind: "QUESTION", title: "Can drivers use the app offline in Afar region?", description: "Several routes have no coverage for 2–3 hours." });
  await raise(C, { projectId: p1.id, kind: "ISSUE", title: "Delivery photo upload is slow on 3G", description: "Drivers on the Adama route wait about a minute for each photo." });
  await call(v.clientRequestReplySchema, creq.replyToRequest)(H, { requestId: r2.id, status: "DONE", reply: "Yes. Trips, stops and confirmations are stored on the phone and sync when coverage returns. Photos sync last to save data." });
  await creq.requestToChange(H, r1.id);
}

// ───────────────────────── Checklist templates ─────────────────────────
{
  const saveTpl = call(v.checklistTemplateSchema, ckl.saveChecklistTemplate);
  await saveTpl(L, { name: "Release checklist", items: "Changelog updated\nVersion number bumped\nAll release tasks closed\nSmoke test on staging\nBackup taken before deploy\nDeploy to production\nClient notified" });
  await saveTpl(H, { name: "Client hand-off", items: "Admin credentials handed over securely\nUser guide shared\nTraining session held\nSupport contacts agreed\nFinal invoice issued" });
  await saveTpl(L, { name: "Bug fix done", items: "Reproduced before the fix\nTest added\nVerified on staging\nRelease notes mention the fix" });
}

// ───────────────────────── Retrospective (Sunbird, delivered) ─────────────────────────
// Cards from the project's own team (Marcus, Samuel, Ruth); votes are on cards, never on people.
{
  const add = call(v.retroItemSchema, retro.addRetroItem);
  const a = await add(M, { projectId: p4.id, column: "WENT_WELL", text: "Weekly demos meant no surprises at hand-over." });
  await add(D2, { projectId: p4.id, column: "WENT_WELL", text: "Reusing the chart components saved about a week." });
  const c1 = await add(D2, { projectId: p4.id, column: "IMPROVE", text: "Test data for the dashboards took too long to prepare by hand." });
  const c2 = await add(D3, { projectId: p4.id, column: "IMPROVE", text: "Design reviews started late; plan them per milestone." });
  const d = await add(D3, { projectId: p4.id, column: "IDEA", text: "Agree the KPI definitions with the client before design starts." });
  for (const [ctx, item] of [[M, c1], [D3, c1], [M, c2], [D2, a], [D3, a], [M, d], [D2, d]]) await retro.toggleRetroVote(ctx, item.id);
  await retro.retroItemToTask(M, c1.id);
}

// ───────────────────────── Communication ─────────────────────────
await announce(O, { title: "Welcome to TaskFlow", body: "All project work, time and finance now live here. Please log time daily and keep task statuses current.", pinned: true });
await announce(H, { projectId: p1.id, title: "Pilot beta is live", body: "10 Acacia drivers started using the beta today. Report issues in QA." });
const meet = await saveMeeting(M, { projectId: p2.id, title: "Meskel weekly sync", date: at(-2, 10).toISOString(), attendeeIds: [pm2.id, lead.id, dev1.id], notes: "Discussed FHIR delay and pen-test schedule." });
await actionItem(M, { meetingId: meet.id, text: "Escalate FHIR credentials SLA with vendor", assigneeId: pm2.id, dueDate: iso(day(1)) });
await actionItem(M, { meetingId: meet.id, text: "Draft recovery plan for messaging feature", assigneeId: lead.id, dueDate: iso(day(2)), createTask: true });
await decision(M, { projectId: p2.id, meetingId: meet.id, title: "Ship messaging without attachments in v1", rationale: "Protects the go-live date; attachments follow in v1.1.", decidedAt: iso(day(-2)) });

// Template
await org.saveTemplate(O, { name: "Mobile app (standard)", description: "Discovery, MVP and launch phases", type: "MOBILE_APP", data: JSON.stringify({ milestones: [{ title: "Discovery & design", offsetDays: 0, durationDays: 30, tasks: [{ title: "Requirements workshop", estimatedHours: 8 }, { title: "Wireframes", estimatedHours: 24 }] }, { title: "MVP", offsetDays: 30, durationDays: 45, tasks: [{ title: "Auth & onboarding", estimatedHours: 24 }] }, { title: "Launch", offsetDays: 75, durationDays: 20, tasks: [{ title: "Store submission", estimatedHours: 6 }] }] }) });

// ───────────────────────── Second tenant (isolation demo) ─────────────────────────
const other = await user("Noah Bergstrom", "owner@bluefin.test");
const bf = await auth.createOrganization(other.id, { name: "Bluefin Studio", baseCurrency: "EUR" });
await prisma.organization.update({ where: { id: bf.id }, data: { isDemo: true } });
const BF = await ctxOf(other, bf);
const bp = await createProject(BF, { name: "Bluefin Website", type: "WEBSITE", status: "IN_PROGRESS", currency: "EUR", contractValue: "8000", budget: "5000", estimatedCost: "4000", deadline: iso(day(30)) });
await task(BF, bp, { title: "Homepage copy", assignees: [other.id], due: 5, est: 4 });

// Background jobs: overdue notifications, payment status, budget alerts
const jobs = await runJobs();
console.log("Jobs:", jobs);

console.log(`
Done. Sign in at /login with any of these (password: ${PASSWORD}):
  superadmin@taskflow.local   Super Admin (platform)
  owner@northwind.test        Organization Owner
  admin@northwind.test        Admin
  pm@northwind.test           Project Manager (Acacia, Harbor & Pine)
  pm2@northwind.test          Project Manager (Meskel, Sunbird)
  lead@northwind.test         Team Lead
  dev@northwind.test          Developer
  designer@northwind.test     Developer (design)
  qa@northwind.test           QA Tester
  finance@northwind.test      Finance Manager
  viewer@northwind.test       Viewer
  client@acacia.test          Client portal (Acacia Logistics)
  owner@bluefin.test          Owner of a second, isolated organization
`);
await prisma.$disconnect();
