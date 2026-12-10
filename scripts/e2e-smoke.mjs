/**
 * End-to-end smoke test against a running TaskFlow server with the demo seed loaded.
 *
 *   npm run db:seed && npm run build && npm start   # in one terminal
 *   npm run test:e2e                                # in another (BASE_URL defaults to http://localhost:3000)
 *
 * For each role it signs in through the real login form, opens every page that role
 * should reach, and fails on: HTTP errors, the error boundary, browser console errors,
 * or a page that leaks into a role that must not see it. Screenshots go to
 * test-results/e2e/ (git-ignored).
 */
import { createRequire } from "node:module";
// Works with a project-local or a globally installed Playwright (npm i -D playwright).
const { chromium } = createRequire(import.meta.url)("playwright");
import { mkdirSync } from "node:fs";
import { totp } from "../src/lib/security/totp.js";

const BASE = process.env.BASE_URL || "http://localhost:3000";
const PASSWORD = process.env.SEED_PASSWORD || "Demo@12345";
const OUT = "test-results/e2e";
const SHOTS = process.env.E2E_SCREENSHOTS !== "0";
mkdirSync(OUT, { recursive: true });

const ORG = "/o/northwind-digital";
const failures = [];
let checks = 0;

async function signIn(browser, email) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
  return { context, page, errors };
}

async function visit(s, path, { expect = "ok", shot, text } = {}) {
  checks++;
  s.errors.length = 0;
  const res = await s.page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
  const status = res?.status() ?? 0;
  const body = await s.page.locator("body").innerText();
  const label = `${s.who} ${path}`;
  if (expect === "ok") {
    if (status >= 400) failures.push(`${label}: HTTP ${status}`);
    if (/Something went wrong/.test(body)) failures.push(`${label}: error boundary shown`);
    if (await s.page.locator("[data-forbidden]").count()) failures.push(`${label}: unexpectedly forbidden`);
    if (text && !body.includes(text)) failures.push(`${label}: expected text "${text}"`);
    const real = s.errors.filter((e) => !/favicon|Download the React DevTools/.test(e));
    if (real.length) failures.push(`${label}: console errors: ${real.slice(0, 3).join(" | ")}`);
  } else if (expect === "denied") {
    const denied = status === 404 || (await s.page.locator("[data-forbidden]").count()) > 0 || /could not be found|exist or you don.t have access/i.test(body) || !s.page.url().includes(path.split("?")[0]);
    if (!denied) failures.push(`${label}: should be denied but rendered (HTTP ${status})`);
  }
  if (shot && SHOTS) await s.page.screenshot({ path: `${OUT}/${shot}.png`, fullPage: false });
  return body;
}

async function firstHref(s, selector) {
  const href = await s.page.locator(selector).first().getAttribute("href", { timeout: 10000 }).catch(() => null);
  if (!href) throw new Error(`${s.who}: no link matching ${selector} on ${s.page.url()}`);
  return href;
}

const browser = await chromium.launch();
try {
  // ── Owner: everything ──
  const owner = { who: "owner", ...(await signIn(browser, "owner@northwind.test")) };
  for (const [p, shot, text] of [
    ["/dashboard", "01-dashboard", "Dashboard"], ["/executive", "02-executive", "Attention center"], ["/me", null], ["/projects", "03-projects", "Acacia Fleet Tracker"],
    ["/tasks", "04-tasks-board"], ["/tasks?view=list", null], ["/tasks?view=calendar", null], ["/tasks?view=timeline", null], ["/tasks?view=gantt", "05-gantt"], ["/tasks?view=team", null], ["/tasks?scope=my", null],
    ["/milestones", "06-milestones"], ["/time", "07-time"], ["/team", "08-team"], ["/performance", "09-performance"], ["/qa", "10-qa"],
    ["/finance", "11-finance", "Outstanding receivables"], ["/finance/invoices", null, "NWD"], ["/finance/payments", null], ["/finance/schedules", null], ["/finance/expenses", null], ["/finance/rates", null, "ETB"], ["/finance/invoices/new", null],
    ["/clients", null, "Acacia Logistics"], ["/communication", null], ["/communication?tab=meetings", null], ["/communication?tab=decisions", null], ["/documents", null], ["/reports", "12-reports"],
    ["/audit", "13-audit"], ["/audit?verify=1", null, "intact"], ["/archive", null], ["/notifications", null],
    ["/settings", null], ["/settings/members", "14-members"], ["/settings/roles", null], ["/settings/structure", null], ["/settings/workflows", null], ["/settings/templates", null],
  ]) await visit(owner, `${ORG}${p}`, { shot, text });

  await owner.page.goto(`${BASE}${ORG}/projects`);
  const projectHref = await firstHref(owner, `a[href^="${ORG}/projects/"]:has-text("Acacia")`);
  for (const tab of ["", "/tasks", "/milestones", "/team", "/finance", "/documents", "/discussion", "/qa", "/risks", "/changes", "/activity", "/settings"]) {
    await visit(owner, `${projectHref}${tab}`, { shot: tab === "" ? "15-project-overview" : tab === "/finance" ? "16-project-finance" : undefined });
  }
  await owner.page.goto(`${BASE}${projectHref}/tasks?view=list`);
  const taskHref = await firstHref(owner, `a[href^="${ORG}/tasks/"]`);
  await visit(owner, taskHref, { shot: "17-task-detail" });
  await owner.page.goto(`${BASE}${ORG}/finance/invoices`);
  const invHref = await firstHref(owner, `a[href^="${ORG}/finance/invoices/c"]`);
  await visit(owner, invHref, { shot: "18-invoice" });
  const pdf = await owner.page.request.get(`${BASE}/api/invoices/${invHref.split("/").pop()}/pdf?org=northwind-digital`);
  checks++; if (pdf.status() !== 200 || pdf.headers()["content-type"] !== "application/pdf") failures.push(`owner invoice PDF: ${pdf.status()}`);
  const REPORTS = ["weekly-progress", "monthly-performance", "task-accountability", "budget-expense", "profitability", "outstanding-payments", "milestone-completion", "delayed-projects", "team-workload", "executive-summary"];
  const TYPES = { csv: "text/csv", xlsx: "spreadsheetml", pdf: "application/pdf" };
  for (const key of REPORTS) for (const fmt of Object.keys(TYPES)) {
    const r = await owner.page.request.get(`${BASE}/api/export/${key}?org=northwind-digital&format=${fmt}`);
    checks++;
    if (r.status() !== 200 || !(r.headers()["content-type"] || "").includes(TYPES[fmt]) || (await r.body()).length < 50) failures.push(`export ${key}.${fmt}: HTTP ${r.status()} ${r.headers()["content-type"]}`);
  }
  const health = await owner.page.request.get(`${BASE}/api/health`);
  checks++; if (health.status() !== 200) failures.push(`health: ${health.status()}`);
  await owner.context.close();

  // ── Developer: own work, no finance/audit/settings ──
  const dev = { who: "developer", ...(await signIn(browser, "dev@northwind.test")) };
  for (const p of ["/dashboard", "/me", "/projects", "/tasks?scope=my", "/time", "/milestones", "/qa"]) await visit(dev, `${ORG}${p}`);
  for (const p of ["/finance/invoices", "/audit", "/settings/members", "/settings/roles", "/executive"]) await visit(dev, `${ORG}${p}`, { expect: "denied" });
  const devProjects = await visit(dev, `${ORG}/projects`);
  checks++; if (devProjects.includes("Internal ERP Maintenance")) failures.push("developer sees a project they are not a member of");
  await dev.context.close();

  // ── Finance manager ──
  const fin = { who: "finance", ...(await signIn(browser, "finance@northwind.test")) };
  for (const p of ["/finance", "/finance/invoices", "/finance/expenses", "/reports"]) await visit(fin, `${ORG}${p}`);
  await fin.context.close();

  // ── Client portal ──
  const client = { who: "client", ...(await signIn(browser, "client@acacia.test")) };
  checks++; if (!client.page.url().includes("/portal/northwind-digital")) failures.push(`client landed on ${client.page.url()}`);
  const home = await visit(client, "/portal/northwind-digital", { shot: "19-portal-home", text: "Acacia Fleet Tracker" });
  checks++; if (home.includes("Meskel") || home.includes("Harbor")) failures.push("client sees another client's project");
  const portalProject = await firstHref(client, 'a[href^="/portal/northwind-digital/projects/"]');
  const pp = await visit(client, portalProject, { shot: "20-portal-project", text: "Driver app beta build" });
  checks++; if (/Internal: client may ask|920,000|budget/i.test(pp)) failures.push("client portal shows internal comment or budget");
  await visit(client, "/portal/northwind-digital/invoices", { shot: "21-portal-invoices", text: "NWD" });
  await visit(client, "/portal/northwind-digital/notifications");
  await visit(client, `${ORG}/dashboard`, { expect: "denied" });
  await visit(client, `${ORG}/finance`, { expect: "denied" });
  await client.context.close();

  // ── Other tenant cannot reach Northwind ──
  const other = { who: "bluefin-owner", ...(await signIn(browser, "owner@bluefin.test")) };
  await visit(other, `${ORG}/dashboard`, { expect: "denied" });
  await visit(other, `${projectHref}`, { expect: "denied" });
  checks++;
  if ((await other.page.request.get(`${BASE}/api/export/weekly-progress?org=northwind-digital&format=csv`)).status() !== 404) failures.push("other tenant can export Northwind reports");
  await other.context.close();

  // ── Scheduled reports (project manager) ──
  const cf2 = { who: "pm-schedules", ...(await signIn(browser, "pm@northwind.test")) };
  await visit(cf2, `${ORG}/reports/scheduled`, { text: "Delivered to me" });
  checks++;
  const schedName = `E2E schedule ${Date.now()}`;
  await cf2.page.getByRole("button", { name: "Schedule a report" }).click();
  await cf2.page.fill('input[name="name"]', schedName);
  await cf2.page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  const srow = cf2.page.locator("tr", { hasText: schedName });
  await srow.waitFor({ timeout: 15000 }).catch(() => failures.push("schedule: not saved"));
  await srow.getByRole("button", { name: "Run now" }).click();
  await cf2.page.getByText(/Delivered to 1 recipient/).waitFor({ timeout: 20000 }).catch(() => failures.push("schedule: run now did not deliver"));
  await cf2.page.reload({ waitUntil: "networkidle" });
  checks++;
  const dl = await cf2.page.locator('a[href^="/api/report-runs/"]').first().getAttribute("href").catch(() => null);
  const dlRes = dl ? await cf2.page.request.get(`${BASE}${dl}`) : null;
  if (!dlRes || dlRes.status() !== 200) failures.push(`schedule: delivered report download HTTP ${dlRes?.status()}`);
  if (SHOTS) await cf2.page.screenshot({ path: `${OUT}/24-scheduled-reports.png` });
  await cf2.context.close();

  // ── Two-factor sign-in (viewer) ──
  const au = { who: "viewer-mfa", ...(await signIn(browser, "viewer@northwind.test")) };
  await visit(au, "/account", { text: "Two-factor authentication" });
  checks++;
  await au.page.getByRole("button", { name: "Set up", exact: true }).click();
  const mfaSecret = (await au.page.locator("#mfa-secret").innerText({ timeout: 15000 })).trim();
  await au.page.fill('input[name="code"]', totp(mfaSecret));
  await au.page.getByRole("button", { name: "Turn on" }).click();
  const codesText = await au.page.locator("#mfa-recovery-codes").innerText({ timeout: 15000 }).catch(() => "");
  const recovery = codesText.split(/\s+/).filter(Boolean);
  if (recovery.length !== 10) failures.push(`mfa: expected 10 recovery codes, got ${recovery.length}`);
  if (SHOTS) await au.page.screenshot({ path: `${OUT}/25-mfa-codes.png` });
  await au.page.getByRole("button", { name: "I have saved them" }).click();
  await au.context.close();
  checks++;
  const mctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const mp2 = await mctx.newPage();
  await mp2.goto(`${BASE}/login`);
  await mp2.fill('input[name="email"]', "viewer@northwind.test");
  await mp2.fill('input[name="password"]', PASSWORD);
  await mp2.click('button[type="submit"]');
  await mp2.locator('input[name="code"]').waitFor({ timeout: 15000 }).catch(() => failures.push("mfa: no code prompt after password"));
  if (!mp2.url().includes("/login")) failures.push("mfa: signed in without a second factor");
  if (SHOTS) await mp2.screenshot({ path: `${OUT}/26-mfa-login.png` });
  await mp2.fill('input[name="code"]', "000000");
  await mp2.click('button[type="submit"]');
  await mp2.getByText("That code is not valid.").waitFor({ timeout: 15000 }).catch(() => failures.push("mfa: wrong code not rejected"));
  await mp2.fill('input[name="code"]', recovery[0] || "none");
  await mp2.click('button[type="submit"]');
  await mp2.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 }).catch(() => failures.push("mfa: recovery code did not sign in"));
  // Leave the demo account as it was.
  await mp2.goto(`${BASE}/account`, { waitUntil: "networkidle" });
  await mp2.fill('input[name="password"]', PASSWORD);
  await mp2.locator('input[name="code"]').last().fill(recovery[1] || "none");
  await mp2.getByRole("button", { name: "Turn off" }).click();
  await mp2.getByText("Two-factor authentication turned off").waitFor({ timeout: 15000 }).catch(() => failures.push("mfa: could not turn off"));
  await mctx.close();

  // ── Status updates, time off, calendar feed ──
  {
    const stamp = Date.now();
    const fail = (m) => failures.push(m);
    const dialog = (pg) => pg.locator('[role="dialog"]').last();
    const closeDialog = (pg) => pg.locator('[role="dialog"]').waitFor({ state: "detached", timeout: 15000 }).catch(() => fail("dialog did not close"));
    const pm = { who: "pm", ...(await signIn(browser, "pm@northwind.test")) };
    await visit(pm, `${ORG}/projects`);
    const projHref = await pm.page.getByRole("link", { name: /Acacia Fleet Tracker/ }).first().getAttribute("href");
    const projectPath = projHref.replace(/^https?:\/\/[^/]+/, "");
    await visit(pm, `${projectPath}/updates`, { text: "Post update" });
    for (const [state, summary, share] of [["AT_RISK", `Shared update ${stamp}`, true], ["ON_TRACK", `Internal update ${stamp}`, false]]) {
      await pm.page.getByRole("button", { name: "Post update" }).click();
      await dialog(pm.page).locator('select[name="state"]').selectOption(state);
      await dialog(pm.page).locator('textarea[name="summary"]').fill(summary);
      if (share) await dialog(pm.page).locator('input[name="sharedWithClient"]').check();
      await dialog(pm.page).locator('button[type="submit"]').click();
      await closeDialog(pm.page);
    }
    checks++; await pm.page.getByText(`Internal update ${stamp}`).waitFor({ timeout: 15000 }).catch(() => fail("status update: not listed after posting"));
    const portalProject = projectPath.replace(/^\/o\/([^/]+)\/projects\//, "/portal/$1/projects/").replace(/\/$/, "");
    const cl = { who: "client", ...(await signIn(browser, "client@acacia.test")) };
    const portalBody = await visit(cl, portalProject);
    checks++; if (!portalBody.includes(`Shared update ${stamp}`)) fail("client portal: shared status update missing");
    checks++; if (portalBody.includes(`Internal update ${stamp}`)) fail("client portal: internal status update leaked");
    await visit(cl, `${projectPath}/updates`, { expect: "denied" });
    await visit(cl, `${ORG}/team/availability`, { expect: "denied" });
    await cl.context.close();
    // clean up: delete both updates
    for (let i = 0; i < 2; i++) {
      await pm.page.getByRole("button", { name: "Delete update" }).first().click();
      await pm.page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
      await pm.page.getByRole("alertdialog").waitFor({ state: "detached", timeout: 15000 }).catch(() => {});
    }
    await pm.context.close();

    const dv = { who: "developer", ...(await signIn(browser, "dev@northwind.test")) };
    await visit(dv, `${ORG}/team/availability?start=2027-03-01`, { shot: "24-availability" });
    await dv.page.getByRole("button", { name: "Add time off" }).click();
    await dialog(dv.page).locator('input[name="startDate"]').fill("2027-03-02");
    await dialog(dv.page).locator('input[name="endDate"]').fill("2027-03-03");
    await dialog(dv.page).locator('input[name="note"]').fill(`Smoke ${stamp}`);
    await dialog(dv.page).locator('button[type="submit"]').click();
    await closeDialog(dv.page);
    checks++; await dv.page.getByRole("img", { name: /Vacation · Mar 2, 2027/ }).waitFor({ timeout: 15000 }).catch(() => fail("time off: grid cell missing"));
    const vw = { who: "viewer", ...(await signIn(browser, "viewer@northwind.test")) };
    const vwBody = await visit(vw, `${ORG}/team/availability?start=2027-03-01`);
    checks++; if (vwBody.includes(`Smoke ${stamp}`) || (await vw.page.getByRole("img", { name: /Vacation · Mar 2, 2027/ }).count())) fail("time off: reason or note visible to a colleague");
    await vw.context.close();
    await dv.page.goto(`${BASE}${ORG}/team/availability?start=2027-03-01`);
    const row = dv.page.locator("li", { hasText: `Smoke ${stamp}` });
    await row.getByRole("button", { name: "Delete" }).click();
    await dv.page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
    await dv.page.getByRole("alertdialog").waitFor({ state: "detached", timeout: 15000 }).catch(() => {});

    await visit(dv, `${ORG}/me`, { text: "Calendar subscription" });
    const create = dv.page.getByRole("button", { name: "Create calendar link" });
    if (!(await create.count())) {
      await dv.page.getByRole("button", { name: "Get a new link" }).click();
      await dv.page.getByRole("alertdialog").getByRole("button", { name: "Replace link" }).click();
    } else await create.click();
    const feedUrl = await dv.page.locator("#cal-url").inputValue({ timeout: 15000 }).catch(() => "");
    const anon = await browser.newContext();
    const r1 = feedUrl ? await anon.request.get(feedUrl) : null;
    checks++; if (!r1 || r1.status() !== 200 || !(r1.headers()["content-type"] || "").startsWith("text/calendar") || !(await r1.text()).includes("BEGIN:VCALENDAR")) fail("calendar feed: not served");
    await dv.page.getByRole("button", { name: "Turn off" }).click();
    await dv.page.getByRole("alertdialog").getByRole("button", { name: "Turn off" }).click();
    await dv.page.getByRole("alertdialog").waitFor({ state: "detached", timeout: 15000 }).catch(() => {});
    checks++; if (feedUrl && (await anon.request.get(feedUrl)).status() !== 404) fail("calendar feed: still served after turning off");
    await anon.close();
    await dv.context.close();
  }

  // ── Saved views, handover, client satisfaction ──
  {
    const stamp = Date.now();
    const fail = (m) => failures.push(m);
    const dialog = (pg) => pg.locator('[role="dialog"]').last();
    const dv = { who: "developer", ...(await signIn(browser, "dev@northwind.test")) };
    await visit(dv, `${ORG}/tasks?priority=URGENT&view=list`, { text: "Views" });
    await dv.page.getByRole("button", { name: "Save view" }).click();
    await dialog(dv.page).locator('input[name="name"]').fill(`Smoke view ${stamp}`);
    checks++; if (await dialog(dv.page).locator('input[name="shared"]').count()) fail("saved views: developer offered sharing");
    await dialog(dv.page).locator('button[type="submit"]').click();
    const chip = dv.page.getByRole("link", { name: `Smoke view ${stamp}` });
    checks++; await chip.waitFor({ timeout: 15000 }).catch(() => fail("saved views: chip missing after saving"));
    checks++; if ((await chip.getAttribute("aria-current").catch(() => null)) !== "true") fail("saved views: new view not marked active");
    const vw = { who: "viewer", ...(await signIn(browser, "viewer@northwind.test")) };
    const vwBody = await visit(vw, `${ORG}/tasks`);
    checks++; if (vwBody.includes(`Smoke view ${stamp}`)) fail("saved views: personal view visible to a colleague");
    await vw.context.close();
    await dv.page.getByRole("button", { name: `Delete view Smoke view ${stamp}` }).click();
    await dv.page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    checks++; await chip.waitFor({ state: "detached", timeout: 15000 }).catch(() => fail("saved views: chip still shown after deleting"));
    await dv.context.close();

    // Handover: the dialog lists the away person's tasks and only colleagues who are free (no changes made).
    const sm = { who: "dev2", ...(await signIn(browser, "dev2@northwind.test")) };
    await visit(sm, `${ORG}/team/availability`);
    const ho = sm.page.getByRole("button", { name: "Hand over" }).first();
    if (await ho.count()) {
      await ho.click();
      const opts = await dialog(sm.page).locator('select[name="toUserId"] option').allInnerTexts();
      checks++; if (opts.includes("Samuel Okafor") || opts.length < 2) fail("handover: candidate list wrong");
      checks++; if (!(await dialog(sm.page).getByText("Handover note").count())) fail("handover: note field missing");
      if (SHOTS) await sm.page.screenshot({ path: `${OUT}/26-handover.png` });
      await dialog(sm.page).getByRole("button", { name: "Cancel" }).click();
    }
    await sm.context.close();

    // Client satisfaction: card in the portal; summary only for project leads.
    const pm = { who: "pm", ...(await signIn(browser, "pm@northwind.test")) };
    await visit(pm, `${ORG}/projects`);
    const projectPath = (await pm.page.getByRole("link", { name: /Acacia Fleet Tracker/ }).first().getAttribute("href")).replace(/^https?:\/\/[^/]+/, "");
    await visit(pm, projectPath, { text: "Client satisfaction", shot: "27-client-satisfaction" });
    await pm.context.close();
    const dev = { who: "developer", ...(await signIn(browser, "dev@northwind.test")) };
    const devBody = await visit(dev, projectPath);
    checks++; if (devBody.includes("Client satisfaction")) fail("client satisfaction: shown to a regular member");
    await dev.context.close();
    const cl = { who: "client", ...(await signIn(browser, "client@acacia.test")) };
    const portalProject = projectPath.replace(/^\/o\/([^/]+)\/projects\//, "/portal/$1/projects/").replace(/\/$/, "");
    await visit(cl, portalProject, { text: "How are we doing?", shot: "28-portal-rating" });
    // Re-send an existing current rating unchanged (so the run leaves no new data behind).
    const update = cl.page.getByRole("button", { name: "Update rating" });
    if (await update.count()) {
      await update.click();
      checks++; await cl.page.getByText(/Rating updated/).waitFor({ timeout: 15000 }).catch(() => fail("client satisfaction: update not confirmed"));
    }
    await cl.context.close();
  }

  // ── Client requests, checklist templates, retrospectives ──
  {
    const stamp = Date.now();
    const fail = (m) => failures.push(m);
    const dialog = (pg) => pg.locator('[role="dialog"]').last();
    const alert = (pg) => pg.getByRole("alertdialog");
    const pm = { who: "pm", ...(await signIn(browser, "pm@northwind.test")) };
    await visit(pm, `${ORG}/projects`);
    const projectPath = (await pm.page.getByRole("link", { name: /Acacia Fleet Tracker/ }).first().getAttribute("href")).replace(/^https?:\/\/[^/]+/, "");
    await visit(pm, `${projectPath}/requests`, { text: "Client requests", shot: "29-client-requests" });
    await visit(pm, `${projectPath}/retro`, { text: "To improve" });
    await pm.context.close();

    // Portal: the requests card renders and the form opens (submitting is covered by integration tests).
    const cl = { who: "client", ...(await signIn(browser, "client@acacia.test")) };
    const portalProject = projectPath.replace(/^\/o\/([^/]+)\/projects\//, "/portal/$1/projects/").replace(/\/$/, "");
    await visit(cl, portalProject, { text: "Your requests" });
    await cl.page.getByRole("button", { name: "New request" }).click();
    checks++; if (!(await dialog(cl.page).locator('select[name="kind"]').count())) fail("client requests: portal form missing");
    await dialog(cl.page).getByRole("button", { name: "Cancel" }).click();
    await visit(cl, `${projectPath}/requests`, { expect: "denied" });
    await visit(cl, `${projectPath}/retro`, { expect: "denied" });
    await cl.context.close();

    // Retro: add a card, vote for it, then delete it.
    const dv = { who: "developer", ...(await signIn(browser, "dev@northwind.test")) };
    await visit(dv, `${projectPath}/retro`);
    const ideas = dv.page.getByRole("region", { name: "Ideas to try" });
    await ideas.getByRole("textbox").fill(`Smoke card ${stamp}`);
    await ideas.getByRole("button", { name: "Add card" }).click();
    const card = ideas.locator("li", { hasText: `Smoke card ${stamp}` });
    checks++; await card.waitFor({ timeout: 15000 }).catch(() => fail("retro: card not added"));
    await card.getByRole("button", { name: /^Vote/ }).click();
    checks++; await card.getByRole("button", { name: /Remove your vote \(1 vote\)/ }).waitFor({ timeout: 15000 }).catch(() => fail("retro: vote not counted"));
    await card.getByRole("button", { name: "Delete card" }).click();
    await alert(dv.page).getByRole("button", { name: "Delete" }).click();
    checks++; await card.waitFor({ state: "detached", timeout: 15000 }).catch(() => fail("retro: card not deleted"));
    await visit(dv, `${ORG}/settings/checklists`, { expect: "denied" });
    await dv.context.close();

    // Checklist templates: a lead creates one, then deletes it.
    const ld = { who: "lead", ...(await signIn(browser, "lead@northwind.test")) };
    await visit(ld, `${ORG}/settings/checklists`);
    await ld.page.getByRole("button", { name: "New checklist" }).click();
    await dialog(ld.page).locator('input[name="name"]').fill(`Smoke list ${stamp}`);
    await dialog(ld.page).locator('textarea[name="items"]').fill("First\nSecond\n\nThird");
    await dialog(ld.page).locator('button[type="submit"]').click();
    const row = ld.page.locator("tr", { hasText: `Smoke list ${stamp}` });
    checks++; await row.waitFor({ timeout: 15000 }).catch(() => fail("checklists: template not listed"));
    checks++; if ((await row.locator("td").nth(1).innerText().catch(() => "")).trim() !== "3") fail("checklists: blank line not ignored");
    await row.getByRole("button", { name: `Delete Smoke list ${stamp}` }).click();
    await alert(ld.page).getByRole("button", { name: "Delete" }).click();
    checks++; await row.waitFor({ state: "detached", timeout: 15000 }).catch(() => fail("checklists: template not deleted"));
    await ld.context.close();
  }

  // ── Super admin ──
  const sa = { who: "superadmin", ...(await signIn(browser, "superadmin@taskflow.local")) };
  await visit(sa, "/admin", { shot: "22-admin", text: "Northwind Digital" });
  await visit(sa, "/account");
  await sa.context.close();

  // ── Mobile layout ──
  const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const mp = await mobileCtx.newPage();
  await mp.goto(`${BASE}/login`);
  await mp.fill('input[name="email"]', "pm@northwind.test");
  await mp.fill('input[name="password"]', PASSWORD);
  await mp.click('button[type="submit"]');
  await mp.waitForURL((u) => !u.pathname.startsWith("/login"));
  await mp.goto(`${BASE}${ORG}/dashboard`, { waitUntil: "networkidle" });
  if (SHOTS) await mp.screenshot({ path: `${OUT}/23-mobile-dashboard.png` });
  await mobileCtx.close();
} finally {
  await browser.close();
}

if (failures.length) {
  console.error(`\nE2E smoke: ${failures.length} failure(s) in ${checks} checks:\n - ${failures.join("\n - ")}`);
  process.exit(1);
}
console.log(`E2E smoke: all ${checks} checks passed. Screenshots in ${OUT}/`);
