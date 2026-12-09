import { describe, it, expect, beforeAll } from "vitest";
import { resetDb, makeOrg, addMember, ctxFor, projectInput, taskInput, prisma, makeUser } from "./helpers";
import { loadOrgContext, getAccessibleProject, projectScope } from "@/lib/context";
import { createProject, updateProject } from "@/server/projects";
import { createTask, listTasks, reassignTask } from "@/server/tasks";
import { saveExpense, decideExpense, recordPayment, saveInvoice, projectFinancials } from "@/server/finance";
import { addComment } from "@/server/comms";
import { saveRole } from "@/server/org";
import { globalSearch } from "@/server/search";
import { generateReport } from "@/server/reports";
import { projectsOverview } from "@/server/analytics";

let A, B, projA, projB;

beforeAll(async () => {
  await resetDb();
  A = await makeOrg("Org A");
  B = await makeOrg("Org B");
  projA = await createProject(A.ownerCtx, projectInput({ name: "Alpha Secret" }));
  projB = await createProject(B.ownerCtx, projectInput({ name: "Bravo Secret" }));
});

describe("organization isolation", () => {
  it("non-members get no context for another organization", async () => {
    expect(await loadOrgContext(A.owner.id, B.org.id, { byId: true })).toBeNull();
  });

  it("cannot load another organization's project even by id", async () => {
    await expect(getAccessibleProject(A.ownerCtx, projB.id)).rejects.toThrow(/not found/i);
    await expect(updateProject(A.ownerCtx, { ...projectInput(), id: projB.id })).rejects.toThrow(/not found/i);
  });

  it("cannot create tasks in another organization's project", async () => {
    await expect(createTask(A.ownerCtx, taskInput(projB.id))).rejects.toThrow(/not found/i);
  });

  it("cannot assign work to users of another organization", async () => {
    await expect(createTask(A.ownerCtx, taskInput(projA.id, { assigneeIds: [B.owner.id] }))).rejects.toThrow(/not an active member/i);
    await expect(createProject(A.ownerCtx, projectInput({ managerId: B.owner.id }))).rejects.toThrow(/not an active member/i);
  });

  it("listings, search, overview and reports only include own-organization data", async () => {
    await createTask(B.ownerCtx, taskInput(projB.id, { title: "Bravo-only task" }));
    const tasks = await listTasks(A.ownerCtx, {});
    expect(tasks.every((t) => t.orgId === A.org.id)).toBe(true);
    const results = await globalSearch(A.ownerCtx, "Secret");
    expect(results.map((r) => r.title).join()).not.toMatch(/Bravo/);
    const overview = await projectsOverview(A.ownerCtx);
    expect(overview.map((p) => p.id)).toEqual([projA.id]);
    const report = await generateReport(A.ownerCtx, "executive-summary");
    expect(JSON.stringify(report.rows)).not.toMatch(/Bravo/);
  });

  it("cannot record payments against another organization's invoice or project", async () => {
    const clientB = await prisma.client.create({ data: { orgId: B.org.id, name: "B Client", currency: "USD" } });
    const invB = await saveInvoice(B.ownerCtx, { clientId: clientB.id, currency: "USD", issueDate: new Date(), dueDate: new Date(), items: [{ description: "x", quantity: "1", unitPrice: "100", discountPct: 0, taxPct: 0 }] });
    await expect(recordPayment(A.ownerCtx, { invoiceId: invB.id, amount: "10", currency: "USD", receivedAt: new Date(), method: "CASH", status: "CONFIRMED" })).rejects.toThrow(/not found/i);
    await expect(projectFinancials(A.ownerCtx, projB.id)).rejects.toThrow(/not found/i);
  });

  it("a user can belong to several organizations with different roles", async () => {
    const u = await makeUser("Multi");
    const devRole = await prisma.role.findUnique({ where: { orgId_key: { orgId: A.org.id, key: "DEVELOPER" } } });
    const finRole = await prisma.role.findUnique({ where: { orgId_key: { orgId: B.org.id, key: "FINANCE_MANAGER" } } });
    await prisma.membership.create({ data: { orgId: A.org.id, userId: u.id, roleId: devRole.id } });
    await prisma.membership.create({ data: { orgId: B.org.id, userId: u.id, roleId: finRole.id } });
    const ca = await ctxFor(u.id, A.org.id);
    const cb = await ctxFor(u.id, B.org.id);
    expect(ca.perms.has("finance.manage")).toBe(false);
    expect(cb.perms.has("finance.manage")).toBe(true);
  });
});

describe("role-based access control", () => {
  it("project managers without finance.manage cannot set or change money fields", async () => {
    const pm = await addMember(A.org, "PROJECT_MANAGER");
    await expect(createProject(pm.ctx, projectInput({ name: "PM budget" }))).rejects.toThrow(/finance managers/i);
    const p = await createProject(pm.ctx, projectInput({ name: "PM no money", contractValue: "0", budget: "0", estimatedCost: "0", managerId: pm.user.id }));
    expect(p.id).toBeTruthy();
    await expect(updateProject(pm.ctx, { id: p.id, budget: "999" })).rejects.toThrow(/finance/i);
  });
  it("developers cannot create projects, approve expenses or record payments", async () => {
    const dev = await addMember(A.org, "DEVELOPER");
    await expect(createProject(dev.ctx, projectInput())).rejects.toThrow(/permission/i);
    await expect(recordPayment(dev.ctx, { projectId: projA.id, amount: "1", currency: "USD", receivedAt: new Date(), method: "CASH", status: "CONFIRMED" })).rejects.toThrow(/permission/i);
    const cat = await prisma.expenseCategory.findFirst({ where: { orgId: A.org.id } });
    const exp = await saveExpense(A.ownerCtx, { categoryId: cat.id, title: "Hosting", amount: "50", currency: "USD", date: new Date() });
    await expect(decideExpense(dev.ctx, { expenseId: exp.id, decision: "APPROVED" })).rejects.toThrow(/permission/i);
  });

  it("members without project.view_all only see projects they belong to", async () => {
    const dev = await addMember(A.org, "DEVELOPER");
    expect(await prisma.project.count({ where: projectScope(dev.ctx) })).toBe(0);
    await expect(getAccessibleProject(dev.ctx, projA.id)).rejects.toThrow(/not found/i);
    await prisma.projectMember.create({ data: { projectId: projA.id, userId: dev.user.id } });
    expect((await getAccessibleProject(dev.ctx, projA.id)).id).toBe(projA.id);
  });

  it("developers can only assign tasks to themselves", async () => {
    const dev = await addMember(A.org, "DEVELOPER");
    const other = await addMember(A.org, "DEVELOPER");
    await prisma.projectMember.createMany({ data: [{ projectId: projA.id, userId: dev.user.id }] });
    await expect(createTask(dev.ctx, taskInput(projA.id, { assigneeIds: [other.user.id] }))).rejects.toThrow(/yourself/i);
    const t = await createTask(dev.ctx, taskInput(projA.id, { assigneeIds: [dev.user.id] }));
    await expect(reassignTask(dev.ctx, { taskId: t.id, assigneeIds: [other.user.id] })).rejects.toThrow(/cannot reassign/i);
  });

  it("viewers cannot create tasks and financial reports are restricted", async () => {
    const viewer = await addMember(A.org, "VIEWER");
    await expect(createTask(viewer.ctx, taskInput(projA.id))).rejects.toThrow(/permission/i);
    await expect(generateReport(viewer.ctx, "profitability")).rejects.toThrow(/permission/i);
    const ov = await projectsOverview(viewer.ctx);
    expect(ov[0].fin).toBeNull();
  });

  it("custom roles grant exactly the selected permissions", async () => {
    const role = await saveRole(A.ownerCtx, { name: "Auditor", description: null, permissions: ["audit.view", "project.view_all", "bogus.perm"] });
    expect(role.permissions.sort()).toEqual(["audit.view", "project.view_all"]);
    const u = await makeUser("Aud");
    await prisma.membership.create({ data: { orgId: A.org.id, userId: u.id, roleId: role.id } });
    const c = await ctxFor(u.id, A.org.id);
    expect(c.perms.has("audit.view")).toBe(true);
    expect(c.perms.has("task.create")).toBe(false);
  });

  it("suspended members lose access", async () => {
    const dev = await addMember(A.org, "DEVELOPER");
    await prisma.membership.updateMany({ where: { userId: dev.user.id, orgId: A.org.id }, data: { status: "SUSPENDED" } });
    expect(await ctxFor(dev.user.id, A.org.id)).toBeNull();
  });
});

describe("client access restrictions", () => {
  it("clients only see shared projects of their own client and never internal comments", async () => {
    const client = await prisma.client.create({ data: { orgId: A.org.id, name: "Client Co", currency: "USD" } });
    const other = await prisma.client.create({ data: { orgId: A.org.id, name: "Other Co", currency: "USD" } });
    const shared = await createProject(A.ownerCtx, projectInput({ name: "Shared", clientId: client.id, clientPortalEnabled: true }));
    const notShared = await createProject(A.ownerCtx, projectInput({ name: "Not shared", clientId: client.id, clientPortalEnabled: false }));
    const otherClient = await createProject(A.ownerCtx, projectInput({ name: "Other client", clientId: other.id, clientPortalEnabled: true }));
    const c = await addMember(A.org, "CLIENT", { clientId: client.id });
    const visible = await prisma.project.findMany({ where: projectScope(c.ctx) });
    expect(visible.map((p) => p.id)).toEqual([shared.id]);
    await expect(getAccessibleProject(c.ctx, notShared.id)).rejects.toThrow();
    await expect(getAccessibleProject(c.ctx, otherClient.id)).rejects.toThrow();
    // client messages are always non-internal; clients cannot comment on tasks
    const msg = await addComment(c.ctx, { projectId: shared.id, body: "Hello team", isInternal: true });
    expect(msg.isInternal).toBe(false);
    const t = await createTask(A.ownerCtx, taskInput(shared.id));
    await expect(addComment(c.ctx, { taskId: t.id, body: "hi" })).rejects.toThrow();
    // clients have no staff permissions
    await expect(createTask(c.ctx, taskInput(shared.id))).rejects.toThrow(/permission/i);
    expect(c.ctx.perms.size).toBe(0);
  });
});
