import { describe, it, expect, beforeAll } from "vitest";
import { resetDb, makeOrg, addMember, ctxFor, projectInput, prisma } from "./helpers";
import { startMfaEnrollment, confirmMfaEnrollment, verifySecondFactor, disableMfa } from "@/server/mfa";
import { updateWorkflowSettings } from "@/server/org";
import { createProject } from "@/server/projects";
import { totp } from "@/lib/security/totp";
import { decryptSecret } from "@/lib/security/secrets";
import { saveSchedule, deliverSchedule, runDueSchedules } from "@/server/platform/scheduled-reports";
import { getObject } from "@/lib/storage";
import { syncSystemRoles } from "@/server/roles-sync";

let A, B, pm, lead, dev;

beforeAll(async () => {
  await resetDb();
  A = await makeOrg("PlatformCo");
  B = await makeOrg("OtherCo");
  pm = await addMember(A.org, "PROJECT_MANAGER");
  lead = await addMember(A.org, "TEAM_LEAD");
  dev = await addMember(A.org, "DEVELOPER");
  await createProject(A.ownerCtx, projectInput({ name: "Apollo portal", memberIds: [lead.user.id] }));
  await createProject(A.ownerCtx, projectInput({ name: "Zephyr billing" }));
});

describe("two-factor authentication", () => {
  let user, secret, codes;
  const t0 = () => Date.now();
  it("enrolls only after a valid code and stores the secret encrypted", async () => {
    user = pm.user;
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
    const pmCtx = await ctxFor(pm.user.id, A.org.id);
    pmCtx.perms.add("settings.manage");
    await updateWorkflowSettings(pmCtx, { requireMfa: true });
    await expect(disableMfa(user.id, { password: "password123", code: codes[1] })).rejects.toThrow(/requires two-factor/);
    const org = await prisma.organization.findUnique({ where: { id: A.org.id } });
    await prisma.organization.update({ where: { id: A.org.id }, data: { settings: { ...org.settings, requireMfa: false } } });
    await expect(disableMfa(user.id, { password: "wrong", code: codes[1] })).rejects.toThrow(/Password/);
    await disableMfa(user.id, { password: "password123", code: codes[1] });
    expect((await prisma.user.findUnique({ where: { id: user.id } })).mfaEnabledAt).toBeNull();
  });
});

describe("scheduled reports", () => {
  const base = { reportKey: "weekly-progress", format: "csv", frequency: "DAILY", hourUtc: 6 };
  it("only members with report.schedule send to others; each recipient gets their own scope", async () => {
    await expect(saveSchedule(lead.ctx, { ...base, name: "x", recipientIds: [pm.user.id] })).rejects.toThrow(/yourself/);
    await expect(saveSchedule(dev.ctx, { ...base, name: "x", recipientIds: [dev.user.id] })).rejects.toThrow(/cannot run/);
    await expect(saveSchedule(pm.ctx, { ...base, name: "x", frequency: "WEEKLY", recipientIds: [pm.user.id] })).rejects.toThrow(/day of the week/);
    const { id } = await saveSchedule(pm.ctx, { ...base, name: "Daily progress", recipientIds: [pm.user.id, lead.user.id, dev.user.id] });
    const s = await prisma.scheduledReport.findUnique({ where: { id } });
    expect(s.nextRunAt > new Date()).toBe(true);
    const runs = await deliverSchedule(s);
    const by = Object.fromEntries(runs.map((r) => [r.recipientId, r]));
    expect(by[dev.user.id]).toMatchObject({ status: "SKIPPED" });
    const pmCsv = (await getObject(by[pm.user.id].fileKey)).toString();
    const leadCsv = (await getObject(by[lead.user.id].fileKey)).toString();
    expect(pmCsv).toContain("Zephyr billing");
    expect(leadCsv).toContain("Apollo portal");
    expect(leadCsv).not.toContain("Zephyr billing");
    expect(await prisma.notification.count({ where: { userId: lead.user.id, type: "REPORT" } })).toBe(1);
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

describe("role sync after removing CostIQ", () => {
  it("strips retired permissions, deletes unused retired roles and keeps held ones as custom roles", async () => {
    const pmRole = await prisma.role.findUnique({ where: { orgId_key: { orgId: B.org.id, key: "PROJECT_MANAGER" } } });
    await prisma.role.update({ where: { id: pmRole.id }, data: { permissions: [...pmRole.permissions.filter((p) => p !== "report.schedule"), "cost.view", "savings.manage"] } });
    const unused = await prisma.role.create({ data: { orgId: B.org.id, key: "CFO", name: "Chief Financial Officer", permissions: ["cost.view", "finance.view"], isSystem: true } });
    const held = await prisma.role.create({ data: { orgId: B.org.id, key: "AUDITOR", name: "Auditor", permissions: ["audit.view", "cost.view_all"], isSystem: true } });
    const u = await addMember(B.org, "VIEWER");
    await prisma.membership.updateMany({ where: { orgId: B.org.id, userId: u.user.id }, data: { roleId: held.id } });
    await syncSystemRoles(prisma, B.org.id);
    const after = await prisma.role.findUnique({ where: { id: pmRole.id } });
    expect(after.permissions).toContain("report.schedule");
    expect(after.permissions).not.toContain("cost.view");
    expect(await prisma.role.findUnique({ where: { id: unused.id } })).toBeNull();
    expect(await prisma.role.findUnique({ where: { id: held.id } })).toMatchObject({ isSystem: false, permissions: ["audit.view"] });
  });
});
