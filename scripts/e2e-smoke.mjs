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
  await other.context.close();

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
