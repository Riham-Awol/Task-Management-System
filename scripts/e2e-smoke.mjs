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

  // ── CostIQ: CFO sees every cost page ──
  const cfo = { who: "cfo", ...(await signIn(browser, "cfo@northwind.test")) };
  const C = `${ORG}/cost`;
  for (const [p, shot, text] of [
    ["", "30-cost-overview", "Verified net savings"], ["/spend", "31-cost-spend", "Office rent"], ["/spend?category=FUEL", null, "Fleet fuel"],
    ["/leakage", "32-cost-leakage", "still assigned to former employees"], ["/leakage?status=CONVERTED", null], ["/opportunities", "33-cost-opportunities", "Renegotiate courier contract"],
    ["/verification", "34-cost-verification", "Verified"], ["/saas", "35-cost-saas", "Slack Pro"], ["/procurement", null, "PO-"],
    ["/invoices", "36-cost-invoices", "AC-1187"], ["/suppliers", null, "Acme Office Supplies"], ["/budgets", null, "Operations — current quarter"],
    ["/workforce", null, "Yared Alemu"], ["/imports", null],
  ]) await visit(cfo, `${C}${p}`, { shot, text });
  const oppHref = await (async () => { await visit(cfo, `${C}/opportunities`); return firstHref(cfo, 'a[href*="/cost/opportunities/"]'); })();
  await visit(cfo, oppHref, { shot: "37-cost-opportunity", text: "History" });
  await visit(cfo, `${C}/invoices`);
  await visit(cfo, await firstHref(cfo, 'a[href*="/cost/invoices/c"]'), { shot: "38-cost-invoice-match", text: "need review" });
  await visit(cfo, `${C}/procurement`);
  await visit(cfo, await firstHref(cfo, 'a[href*="/cost/procurement/c"]'), { text: "Items" });
  await visit(cfo, `${C}/saas`);
  await visit(cfo, await firstHref(cfo, 'a[href*="/cost/saas/c"]'), { text: "Price history" });
  await visit(cfo, `${C}/suppliers`);
  await visit(cfo, await firstHref(cfo, 'a[href*="/cost/suppliers/c"]'), { text: "Spend, last 12 months" });
  // Exports & API
  for (const r of ["cost-spend", "cost-leakage", "cost-savings", "cost-executive"]) {
    checks++;
    const res = await cfo.page.request.get(`${BASE}/api/export/${r}?org=northwind-digital&format=xlsx`);
    if (res.status() !== 200 || !(res.headers()["content-type"] || "").includes("spreadsheet")) failures.push(`cfo export ${r}: HTTP ${res.status()}`);
  }
  checks++;
  const api = await cfo.page.request.get(`${BASE}/api/v1/cost/overview?org=northwind-digital`);
  const apiBody = await api.json().catch(() => ({}));
  if (api.status() !== 200 || apiBody.data?.scope !== "organization" || !(apiBody.data?.savings?.verified?.net > 0)) failures.push(`cfo api overview: HTTP ${api.status()} scope=${apiBody.data?.scope}`);
  // Interactive: run detection from the UI
  checks++;
  await cfo.page.goto(`${BASE}${C}/leakage`, { waitUntil: "networkidle" });
  await cfo.page.getByRole("button", { name: "Run detection now" }).click();
  await cfo.page.getByText("Detection finished").waitFor({ timeout: 15000 }).catch(() => failures.push("cfo: run detection gave no confirmation"));
  await cfo.context.close();

  // ── CostIQ: procurement creates, CFO only approves (segregation of duties) ──
  const pr = { who: "procurement", ...(await signIn(browser, "procurement@northwind.test")) };
  await visit(pr, `${C}/procurement/new`, { text: "New purchase order" });
  await visit(pr, `${C}/invoices/new?po=x`, { text: "Record supplier invoice" });
  await pr.context.close();
  const cfo2 = { who: "cfo", ...(await signIn(browser, "cfo@northwind.test")) };
  await visit(cfo2, `${C}/procurement/new`, { expect: "denied" });
  await cfo2.context.close();

  // ── CostIQ: import a CSV through the UI (preview → commit) ──
  const imp = { who: "owner-import", ...(await signIn(browser, "owner@northwind.test")) };
  checks++;
  await imp.page.goto(`${BASE}${C}/imports`, { waitUntil: "networkidle" });
  const run = Date.now().toString(36);
  const csv = `date,description,amount,currency,supplier,department,category,reference\n2026-11-02,E2E stationery ${run},42.50,USD,Addis Print House,Operations,PROCUREMENT,E2E-${run}\n2026-11-02,E2E stationery ${run},42.50,USD,Addis Print House,Operations,PROCUREMENT,E2E-${run}\nbad-date,Broken row,abc,USD,,,,\n`;
  await imp.page.setInputFiles("#imp-file", { name: "e2e.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await imp.page.getByRole("button", { name: /Validate/ }).click();
  await imp.page.waitForURL(/\/cost\/imports\/c/, { timeout: 20000 }).catch(() => failures.push("import: preview page did not open"));
  const prev = await imp.page.locator("body").innerText();
  if (!/Duplicate of row 2/.test(prev) || !/not a valid/.test(prev)) failures.push("import preview: duplicate or error row not flagged");
  if (SHOTS) await imp.page.screenshot({ path: `${OUT}/39-cost-import-preview.png` });
  await imp.page.getByRole("button", { name: "Import valid rows" }).click();
  await imp.page.getByText("Import committed").waitFor({ timeout: 15000 }).catch(() => failures.push("import: commit gave no confirmation"));
  checks++;
  await visit(imp, `${C}/spend?q=${run}`, { text: `E2E stationery ${run}` });
  const rowsFound = await imp.page.locator("tbody tr", { hasText: `E2E stationery ${run}` }).count();
  if (rowsFound !== 1) failures.push(`import: expected exactly 1 imported row, found ${rowsFound}`);
  await imp.context.close();

  // ── CostIQ: department scope, read-only and no-access roles ──
  const dm = { who: "opsmanager", ...(await signIn(browser, "opsmanager@northwind.test")) };
  const dmSpend = await visit(dm, `${C}/spend`, { text: "Operations department only" });
  checks++; if (/Social media campaign|Zoom Business — Sales|Slack Pro/.test(dmSpend)) failures.push("opsmanager sees other departments' spend");
  await visit(dm, `${C}/suppliers`, { expect: "denied" });
  await visit(dm, `${C}/imports`, { expect: "denied" });
  checks++;
  const dmApi = await (await dm.page.request.get(`${BASE}/api/v1/cost/overview?org=northwind-digital`)).json();
  if (dmApi.data?.scope !== "department") failures.push("opsmanager api is not department-scoped");
  await dm.context.close();

  const aud = { who: "auditor", ...(await signIn(browser, "auditor@northwind.test")) };
  const audSpend = await visit(aud, `${C}/spend`, { text: "Office rent" });
  checks++; if (/Record spend/.test(audSpend)) failures.push("auditor sees a write action on spend");
  await visit(aud, `${C}/verification`);
  await visit(aud, `${ORG}/audit`);
  await aud.context.close();

  const emp = { who: "employee", ...(await signIn(browser, "employee@northwind.test")) };
  await visit(emp, `${C}`, { expect: "denied" });
  await visit(emp, `${C}/leakage`, { expect: "denied" });
  checks++;
  const empApi = await emp.page.request.get(`${BASE}/api/v1/cost/overview?org=northwind-digital`);
  if (empApi.status() !== 403) failures.push(`employee api overview: expected 403, got ${empApi.status()}`);
  await emp.context.close();

  // ── Other tenant cannot reach Northwind ──
  const other = { who: "bluefin-owner", ...(await signIn(browser, "owner@bluefin.test")) };
  await visit(other, `${ORG}/dashboard`, { expect: "denied" });
  await visit(other, `${projectHref}`, { expect: "denied" });
  await visit(other, `${ORG}/cost`, { expect: "denied" });
  checks++;
  if ((await other.page.request.get(`${BASE}/api/v1/cost/transactions?org=northwind-digital`)).status() !== 404) failures.push("other tenant can reach Northwind cost API");
  await other.context.close();

  // ── Platform: assistant, automation, scheduled reports (CFO) ──
  const cf2 = { who: "cfo", ...(await signIn(browser, "cfo@northwind.test")) };
  await visit(cf2, `${ORG}/cost/assistant`, { text: "How the assistant works" });
  checks++;
  await cf2.page.fill('input[name="question"]', "How much have we actually saved?");
  await cf2.page.getByRole("button", { name: "Ask", exact: true }).click();
  const ans = cf2.page.locator('[data-testid="assistant-answer"]').first();
  await ans.waitFor({ timeout: 15000 }).catch(() => failures.push("assistant: no answer"));
  if (!(await ans.innerText().catch(() => "")).includes("Verified net savings")) failures.push("assistant: savings answer missing verified figure");
  if (SHOTS) await cf2.page.screenshot({ path: `${OUT}/40-cost-assistant.png` });
  checks++;
  await cf2.page.getByRole("button", { name: "Who are our top suppliers?" }).click();
  await cf2.page.locator('[data-testid="assistant-answer"][data-intent="TOP_SUPPLIERS"]').waitFor({ timeout: 15000 }).catch(() => failures.push("assistant: example question gave no answer"));

  await visit(cf2, `${ORG}/cost/automation`);
  checks++;
  const ruleName = `E2E rule ${Date.now()}`;
  await cf2.page.getByRole("button", { name: "New rule" }).click();
  await cf2.page.fill('input[name="name"]', ruleName);
  await cf2.page.getByRole("dialog").getByText("Chief Financial Officer", { exact: true }).first().click();
  await cf2.page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  const rule = cf2.page.locator('[data-testid="automation-rule"]', { hasText: ruleName });
  await rule.waitFor({ timeout: 15000 }).catch(() => failures.push("automation: rule not saved"));
  checks++;
  await rule.getByRole("button", { name: "Dry run" }).click();
  await rule.locator('[data-testid="rule-preview"]').waitFor({ timeout: 15000 }).catch(() => failures.push("automation: dry run gave no result"));
  if (SHOTS) await cf2.page.screenshot({ path: `${OUT}/41-cost-automation.png` });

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
  if (SHOTS) await cf2.page.screenshot({ path: `${OUT}/42-scheduled-reports.png` });
  await visit(cf2, `${ORG}/settings/integrations`, { expect: "denied" });
  await cf2.context.close();

  // ── Platform: API keys (IT admin) ──
  const ita = { who: "itadmin", ...(await signIn(browser, "itadmin@northwind.test")) };
  await visit(ita, `${ORG}/settings/integrations`, { text: "API keys" });
  checks++;
  await ita.page.getByRole("button", { name: "New API key" }).click();
  await ita.page.fill('input[name="name"]', "E2E key");
  await ita.page.getByRole("dialog").getByRole("button", { name: "Create key" }).click();
  const apiKey = (await ita.page.locator('[data-testid="one-time-secret"]').innerText({ timeout: 15000 }).catch(() => "")).trim();
  if (!apiKey.startsWith("ciq_")) failures.push("api key: not shown after creation");
  if (SHOTS) await ita.page.screenshot({ path: `${OUT}/43-integrations.png` });
  const { request } = createRequire(import.meta.url)("playwright");
  const anon = await request.newContext();
  checks++;
  const k1 = await anon.get(`${BASE}/api/v1/cost/overview?org=northwind-digital`, { headers: { authorization: `Bearer ${apiKey}` } });
  if (k1.status() !== 200 || (await k1.json()).data?.scope !== "organization") failures.push(`api key: overview HTTP ${k1.status()}`);
  checks++;
  if ((await anon.get(`${BASE}/api/v1/cost/overview?org=northwind-digital`, { headers: { authorization: "Bearer ciq_invalid" } })).status() !== 401) failures.push("api key: invalid key not rejected");
  checks++;
  if ((await anon.get(`${BASE}/api/v1/cost/overview?org=bluefin-studio`, { headers: { authorization: `Bearer ${apiKey}` } })).status() !== 401) failures.push("api key: works for another org");
  await ita.page.getByRole("button", { name: "Done", exact: true }).click();
  await ita.page.locator("tr", { hasText: "E2E key" }).first().getByRole("button", { name: "Revoke" }).click();
  await ita.page.getByRole("button", { name: "Confirm", exact: true }).click();
  await ita.page.getByText("Key revoked").waitFor({ timeout: 15000 }).catch(() => {});
  checks++;
  if ((await anon.get(`${BASE}/api/v1/cost/overview?org=northwind-digital`, { headers: { authorization: `Bearer ${apiKey}` } })).status() !== 401) failures.push("api key: revoked key still works");
  await anon.dispose();
  await ita.context.close();

  // ── Platform: two-factor sign-in (auditor) ──
  const au = { who: "auditor", ...(await signIn(browser, "auditor@northwind.test")) };
  await visit(au, "/account", { text: "Two-factor authentication" });
  checks++;
  await au.page.getByRole("button", { name: "Set up", exact: true }).click();
  const mfaSecret = (await au.page.locator("#mfa-secret").innerText({ timeout: 15000 })).trim();
  await au.page.fill('input[name="code"]', totp(mfaSecret));
  await au.page.getByRole("button", { name: "Turn on" }).click();
  const codesText = await au.page.locator("#mfa-recovery-codes").innerText({ timeout: 15000 }).catch(() => "");
  const recovery = codesText.split(/\s+/).filter(Boolean);
  if (recovery.length !== 10) failures.push(`mfa: expected 10 recovery codes, got ${recovery.length}`);
  if (SHOTS) await au.page.screenshot({ path: `${OUT}/44-mfa-codes.png` });
  await au.page.getByRole("button", { name: "I have saved them" }).click();
  await au.context.close();
  checks++;
  const mctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const mp2 = await mctx.newPage();
  await mp2.goto(`${BASE}/login`);
  await mp2.fill('input[name="email"]', "auditor@northwind.test");
  await mp2.fill('input[name="password"]', PASSWORD);
  await mp2.click('button[type="submit"]');
  await mp2.locator('input[name="code"]').waitFor({ timeout: 15000 }).catch(() => failures.push("mfa: no code prompt after password"));
  if (!mp2.url().includes("/login")) failures.push("mfa: signed in without a second factor");
  if (SHOTS) await mp2.screenshot({ path: `${OUT}/45-mfa-login.png` });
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
