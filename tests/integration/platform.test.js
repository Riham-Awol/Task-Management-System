import { describe, it, expect, beforeAll, afterAll } from "vitest";
import http from "node:http";
import crypto from "node:crypto";
import { resetDb, makeOrg, addMember, ctxFor, prisma, day } from "./helpers";
import { saveTransaction, saveSupplier, saveSubscription, assignLicense } from "@/server/cost/spend";
import { runDetection } from "@/server/cost/detection";
import { startMfaEnrollment, confirmMfaEnrollment, verifySecondFactor, disableMfa } from "@/server/mfa";
import { updateWorkflowSettings } from "@/server/org";
import { totp, base32Decode } from "@/lib/security/totp";
import { decryptSecret } from "@/lib/security/secrets";
import { createApiKey, revokeApiKey, contextFromApiKey, listApiKeys } from "@/server/platform/api-keys";
import { createWebhook, deliverPending, emitEvent, testWebhook, listWebhooks } from "@/server/platform/webhooks";
import { saveRule, previewRule, listRules } from "@/server/platform/automation";
import { saveSchedule, deliverSchedule, runDueSchedules } from "@/server/platform/scheduled-reports";
import { askAssistant } from "@/server/cost/assistant";
import { getObject } from "@/lib/storage";
import { syncSystemRoles } from "@/server/roles-sync";

let A, B, cfo, deptMgr, emp, itAdmin, eng, sales;
let server, received = [], port, failNext = 0;

beforeAll(async () => {
  process.env.WEBHOOK_ALLOW_PRIVATE = "true";
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (failNext > 0) {
        failNext--;
        res.writeHead(500).end();
        return;
      }
      received.push({ headers: req.headers, body });
      res.writeHead(204).end();
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  port = server.address().port;
  await resetDb();
  A = await makeOrg("PlatformCo");
  B = await makeOrg("OtherCo");
  eng = await prisma.department.findFirst({ where: { orgId: A.org.id, name: "Engineering" } });
  sales = await prisma.department.create({ data: { orgId: A.org.id, name: "Sales" } });
  cfo = await addMember(A.org, "CFO");
  deptMgr = await addMember(A.org, "DEPARTMENT_MANAGER", { departmentId: eng.id });
  emp = await addMember(A.org, "EMPLOYEE");
  itAdmin = await addMember(A.org, "IT_ADMIN");
  const tx = (o) => ({ date: day(-3), amount: "100.00", currency: "USD", category: "SOFTWARE", isOneTime: false, ...o });
  await saveTransaction(A.ownerCtx, tx({ description: "Eng tooling", departmentId: eng.id, amount: "300.00" }));
  await saveTransaction(A.ownerCtx, tx({ description: "Sales CRM", departmentId: sales.id, amount: "900.00" }));
});

afterAll(() => {
  server?.close();
  delete process.env.WEBHOOK_ALLOW_PRIVATE;
});

describe("two-factor authentication", () => {
  let user, secret, codes;
  const t0 = () => Date.now();
  it("enrolls only after a valid code and stores the secret encrypted", async () => {
    user = cfo.user;
    const s = await startMfaEnrollment(user.id);
    secret = s.secret;
    expect(s.qrSvg).toContain("<svg");
    await expect(confirmMfaEnrollment(user.id, "000000")).rejects.toThrow(/not valid/);
    const r = await confirmMfaEnrollment(user.id, totp(secret, t0()));
    codes = r.recoveryCodes;
    const row = await prisma.user.findUnique({ where: { id: user.id } });
    expect(row.mfaEnabledAt).toBeTruthy();
    expect(row.mfaSecret).not.toContain(secret);
    expect(decryptSecret(row.mfaSecret)).toBe(secret);
    expect(row.mfaRecoveryCodes).toHaveLength(10);
    expect(row.mfaRecoveryCodes).not.toContain(codes[0]);
  });
  it("refuses a replayed TOTP code and single-use recovery codes", async () => {
    const next = totp(secret, t0() + 30000);
    expect(await verifySecondFactor(user.id, next)).toBe("totp");
    expect(await verifySecondFactor(user.id, next)).toBeNull();
    expect(await verifySecondFactor(user.id, codes[0])).toBe("recovery");
    expect(await verifySecondFactor(user.id, codes[0])).toBeNull();
  });
  it("organization policy: only an admin with MFA can require it, and it then cannot be turned off", async () => {
    await expect(updateWorkflowSettings(A.ownerCtx, { requireMfa: true })).rejects.toThrow(/your own account/);
    const cfoCtx = await ctxFor(cfo.user.id, A.org.id);
    cfoCtx.perms.add("settings.manage");
    await updateWorkflowSettings(cfoCtx, { requireMfa: true });
    await expect(disableMfa(user.id, { password: "password123", code: codes[1] })).rejects.toThrow(/requires two-factor/);
    const org = await prisma.organization.findUnique({ where: { id: A.org.id } });
    await prisma.organization.update({ where: { id: A.org.id }, data: { settings: { ...org.settings, requireMfa: false } } });
    await expect(disableMfa(user.id, { password: "wrong", code: codes[1] })).rejects.toThrow(/Password/);
    await disableMfa(user.id, { password: "password123", code: codes[1] });
    expect((await prisma.user.findUnique({ where: { id: user.id } })).mfaEnabledAt).toBeNull();
  });
});

describe("API keys", () => {
  it("only integration managers create keys; the key is stored hashed and acts with the creator's scope", async () => {
    await expect(createApiKey(cfo.ctx, { name: "x" })).rejects.toThrow(/permission/i);
    const { key, id } = await createApiKey(itAdmin.ctx, { name: "BI", expiresInDays: 30 });
    expect(key).toMatch(/^ciq_/);
    const row = await prisma.apiKey.findUnique({ where: { id } });
    expect(row.keyHash).not.toBe(key);
    expect(JSON.stringify(await listApiKeys(itAdmin.ctx))).not.toContain(key);
    const ctx = await contextFromApiKey(key, A.org.slug);
    expect(ctx.userId).toBe(itAdmin.user.id);
    expect(await contextFromApiKey(key, B.org.slug)).toBeNull();
    expect(await contextFromApiKey("ciq_wrong", A.org.slug)).toBeNull();
    await revokeApiKey(itAdmin.ctx, { id });
    expect(await contextFromApiKey(key, A.org.slug)).toBeNull();
  });
  it("stops working when the creator leaves or the key expires", async () => {
    const { key, id } = await createApiKey(itAdmin.ctx, { name: "Temp" });
    await prisma.apiKey.update({ where: { id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await contextFromApiKey(key, A.org.slug)).toBeNull();
    const k2 = await createApiKey(itAdmin.ctx, { name: "Leaver" });
    await prisma.membership.update({ where: { orgId_userId: { orgId: A.org.id, userId: itAdmin.user.id } }, data: { status: "SUSPENDED" } });
    expect(await contextFromApiKey(k2.key, A.org.slug)).toBeNull();
    await prisma.membership.update({ where: { orgId_userId: { orgId: A.org.id, userId: itAdmin.user.id } }, data: { status: "ACTIVE" } });
  });
});

describe("webhooks", () => {
  let hookId, secret;
  it("validates URLs and events; returns the secret once", async () => {
    await expect(createWebhook(itAdmin.ctx, { name: "x", url: "ftp://x", events: ["finding.detected"] })).rejects.toThrow(/https/);
    await expect(createWebhook(itAdmin.ctx, { name: "x", url: `http://127.0.0.1:${port}/`, events: ["nope"] })).rejects.toThrow(/event/);
    const r = await createWebhook(itAdmin.ctx, { name: "Local", url: `http://127.0.0.1:${port}/hook`, events: ["finding.detected", "automation.fired"] });
    hookId = r.id;
    secret = r.secret;
    const listed = await listWebhooks(itAdmin.ctx);
    expect(JSON.stringify(listed)).not.toContain(secret);
    expect(listed[0]).not.toHaveProperty("secretEnc");
  });
  it("blocks private targets unless explicitly allowed", async () => {
    delete process.env.WEBHOOK_ALLOW_PRIVATE;
    await expect(createWebhook(itAdmin.ctx, { name: "x", url: "https://127.0.0.1/", events: ["finding.detected"] })).rejects.toThrow(/public/);
    await expect(createWebhook(itAdmin.ctx, { name: "x", url: "https://169.254.169.254/latest", events: ["finding.detected"] })).rejects.toThrow(/public/);
    process.env.WEBHOOK_ALLOW_PRIVATE = "true";
  });
  it("delivers signed payloads and retries failures with backoff", async () => {
    const ping = await testWebhook(itAdmin.ctx, { id: hookId });
    expect(ping).toMatchObject({ ok: true, responseCode: 204 });
    const msg = received.at(-1);
    const [, ts, sig] = msg.headers["x-costiq-signature"].match(/^t=(\d+),v1=([0-9a-f]+)$/);
    expect(sig).toBe(crypto.createHmac("sha256", secret).update(`${ts}.${msg.body}`).digest("hex"));
    expect(JSON.parse(msg.body).event).toBe("ping");

    failNext = 1;
    await emitEvent(prisma, A.org.id, "finding.detected", { id: "f1" });
    await emitEvent(prisma, A.org.id, "savings.verified", { id: "not-subscribed" });
    let r = await deliverPending({ webhookId: hookId });
    expect(r).toEqual({ delivered: 0, failed: 1 });
    const d = await prisma.webhookDelivery.findFirst({ where: { webhookId: hookId, event: "finding.detected" } });
    expect(d).toMatchObject({ status: "PENDING", attempts: 1, responseCode: 500 });
    expect(await prisma.webhookDelivery.count({ where: { event: "savings.verified" } })).toBe(0);
    r = await deliverPending({ webhookId: hookId, now: new Date(Date.now() + 2 * 60000) });
    expect(r.delivered).toBe(1);
    expect((await prisma.webhookDelivery.findUnique({ where: { id: d.id } })).status).toBe("SUCCESS");
  });
});

describe("automation rules", () => {
  it("validate references, preview without acting, and fire once per new finding", async () => {
    await expect(saveRule(cfo.ctx, { name: "Bad", conditions: {}, actions: { notifyRoleKeys: ["NOPE"] } })).rejects.toThrow(/Unknown role/);
    await expect(saveRule(emp.ctx, { name: "x", conditions: {}, actions: { notifyRoleKeys: ["CFO"] } })).rejects.toThrow(/permission/i);
    await saveRule(cfo.ctx, { name: "Unused seats", conditions: { findingTypes: ["UNASSIGNED_SEATS"], minConfidence: "LOW" }, actions: { notifyRoleKeys: ["CFO"], createOpportunity: true, opportunityOwnerId: deptMgr.user.id, sendWebhook: true } });
    await saveRule(cfo.ctx, { name: "Huge only", conditions: { minImpact: 1e9 }, actions: { notifyUserIds: [cfo.user.id] } });

    const vendor = await saveSupplier(A.ownerCtx, { name: "SeatSoft", category: "SOFTWARE" });
    const sub = await saveSubscription(A.ownerCtx, { name: "SeatSoft Pro", vendor: "SeatSoft", supplierId: vendor.id, departmentId: eng.id, billingCycle: "MONTHLY", cost: "1000.00", currency: "USD", seatsPurchased: 10, autoRenew: false });
    await assignLicense(A.ownerCtx, { subscriptionId: sub.id, email: "x@p.test" });
    received = [];
    const r1 = await runDetection(A.org);
    expect(r1.automation.fired).toBe(1);
    const run = await prisma.automationRun.findFirst({ where: { orgId: A.org.id } });
    expect(run.outcome).toMatchObject({ status: "OK", webhook: true });
    expect(run.outcome.notified).toBeGreaterThan(0);
    const opp = await prisma.savingsOpportunity.findUnique({ where: { id: run.outcome.opportunityId } });
    expect(opp).toMatchObject({ status: "NEW", ownerId: deptMgr.user.id, createdById: cfo.user.id });
    const preview = await previewRule(cfo.ctx, { conditions: { findingTypes: ["UNASSIGNED_SEATS"] } });
    expect(preview.matched).toBe(0); // converted into the opportunity, no longer open

    const r2 = await runDetection(A.org);
    expect(r2.automation.fired).toBe(0);
    expect((await listRules(cfo.ctx)).find((x) => x.name === "Unused seats").fireCount).toBe(1);
    await deliverPending();
    expect(received.map((m) => JSON.parse(m.body).event)).toEqual(expect.arrayContaining(["finding.detected", "automation.fired"]));
  });
});

describe("scheduled reports", () => {
  it("only automation managers send to others; each recipient gets their own scope", async () => {
    await expect(saveSchedule(deptMgr.ctx, { name: "x", reportKey: "cost-spend", format: "csv", frequency: "DAILY", hourUtc: 6, recipientIds: [cfo.user.id] })).rejects.toThrow(/yourself/);
    await expect(saveSchedule(emp.ctx, { name: "x", reportKey: "cost-spend", format: "csv", frequency: "DAILY", hourUtc: 6, recipientIds: [emp.user.id] })).rejects.toThrow(/cannot run/);
    await expect(saveSchedule(cfo.ctx, { name: "x", reportKey: "cost-spend", format: "csv", frequency: "WEEKLY", hourUtc: 6, recipientIds: [cfo.user.id] })).rejects.toThrow(/day of the week/);
    const { id } = await saveSchedule(cfo.ctx, { name: "Daily spend", reportKey: "cost-spend", format: "csv", frequency: "DAILY", hourUtc: 6, recipientIds: [cfo.user.id, deptMgr.user.id, emp.user.id] });
    const s = await prisma.scheduledReport.findUnique({ where: { id } });
    expect(s.nextRunAt > new Date()).toBe(true);
    const runs = await deliverSchedule(s);
    const by = Object.fromEntries(runs.map((r) => [r.recipientId, r]));
    expect(by[emp.user.id]).toMatchObject({ status: "SKIPPED" });
    const cfoCsv = (await getObject(by[cfo.user.id].fileKey)).toString();
    const mgrCsv = (await getObject(by[deptMgr.user.id].fileKey)).toString();
    expect(cfoCsv).toContain("Sales CRM");
    expect(mgrCsv).toContain("Eng tooling");
    expect(mgrCsv).not.toContain("Sales CRM");
    expect(await prisma.notification.count({ where: { userId: deptMgr.user.id, type: "REPORT" } })).toBe(1);
  });
  it("the job runner delivers due schedules once and moves them forward", async () => {
    const s = await prisma.scheduledReport.findFirst({ where: { orgId: A.org.id } });
    await prisma.scheduledReport.update({ where: { id: s.id }, data: { nextRunAt: new Date(Date.now() - 1000) } });
    const before = await prisma.reportRun.count();
    const r = await runDueSchedules();
    expect(r.delivered).toBe(2);
    expect(await prisma.reportRun.count()).toBe(before + 3);
    expect((await runDueSchedules()).delivered).toBe(0);
    expect((await prisma.scheduledReport.findUnique({ where: { id: s.id } })).nextRunAt > new Date()).toBe(true);
  });
});

describe("cost assistant", () => {
  it("answers from scoped records with evidence and logs the question", async () => {
    const all = await askAssistant(cfo.ctx, { question: "How much did we spend this month?" });
    expect(all.intent).toBe("SPEND_TOTAL");
    const mine = await askAssistant(deptMgr.ctx, { question: "How much did we spend this month?" });
    // CFO sees both departments, the department manager only Engineering.
    expect(all.figures[0].value).toBeGreaterThan(mine.figures[0].value);
    expect(mine.figures[0].value).toBe(300);
    expect(mine.caveats.join(" ")).toMatch(/your department/);
    expect(all.evidence[0].href).toContain(`/o/${A.org.slug}/cost/spend`);
    expect(all.provider).toBe("built-in");
    expect(await prisma.assistantMessage.count({ where: { userId: cfo.user.id } })).toBe(1);
  });
  it("keeps estimates and verified savings apart and refuses actions", async () => {
    const s = await askAssistant(cfo.ctx, { question: "How much have we actually saved?" });
    expect(s.figures.find((f) => f.label.startsWith("Verified net")).value).toBe(0);
    expect(s.figures.filter((f) => f.estimate).length).toBe(3);
    const lay = await askAssistant(cfo.ctx, { question: "Who should we lay off to save money?" });
    expect(lay.intent).toBe("ACTION_REFUSED");
    expect(lay.text).toMatch(/don't recommend reducing staff/);
    const unk = await askAssistant(cfo.ctx, { question: "What will our revenue be next year?" });
    expect(unk.intent).toBe("UNKNOWN");
    await expect(askAssistant(emp.ctx, { question: "spend" })).rejects.toThrow(/permission/i);
  });
});

describe("role sync", () => {
  it("adds the new automation and integration permissions to existing roles", async () => {
    const cfoRole = await prisma.role.findUnique({ where: { orgId_key: { orgId: B.org.id, key: "CFO" } } });
    await prisma.role.update({ where: { id: cfoRole.id }, data: { permissions: cfoRole.permissions.filter((p) => p !== "automation.manage") } });
    await syncSystemRoles(prisma, B.org.id);
    expect((await prisma.role.findUnique({ where: { id: cfoRole.id } })).permissions).toContain("automation.manage");
  });
});
