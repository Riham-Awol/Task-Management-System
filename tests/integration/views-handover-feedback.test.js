import { describe, it, expect, beforeAll } from "vitest";
import { resetDb, makeOrg, addMember, projectInput, taskInput, prisma, day } from "./helpers";
import { createProject } from "@/server/projects";
import { createTask, completeTask } from "@/server/tasks";
import { saveTimeOff } from "@/server/time-off";
import { listSavedViews, saveView, deleteView } from "@/server/saved-views";
import { handOver, handoverCandidates, handoverTasks } from "@/server/handover";
import { submitFeedback, myFeedback, feedbackSummary } from "@/server/client-feedback";

let A, B, pm, dev, dev2, qa, viewer, c, otherClientUser, proj;

beforeAll(async () => {
  await resetDb();
  A = await makeOrg("HandCo");
  B = await makeOrg("Elsewhere");
  pm = await addMember(A.org, "PROJECT_MANAGER");
  dev = await addMember(A.org, "DEVELOPER");
  dev2 = await addMember(A.org, "DEVELOPER");
  qa = await addMember(A.org, "QA_TESTER");
  viewer = await addMember(A.org, "VIEWER");
  const client = await prisma.client.create({ data: { orgId: A.org.id, name: "Client Co", currency: "USD" } });
  const other = await prisma.client.create({ data: { orgId: A.org.id, name: "Other Co", currency: "USD" } });
  c = await addMember(A.org, "CLIENT", { clientId: client.id });
  otherClientUser = await addMember(A.org, "CLIENT", { clientId: other.id });
  proj = await createProject(A.ownerCtx, projectInput({ name: "Feedback project", clientId: client.id, clientPortalEnabled: true, managerId: pm.user.id, memberIds: [dev.user.id, dev2.user.id] }));
});

describe("saved task views", () => {
  it("keeps only task-filter keys and refuses empty views and client users", async () => {
    const v = await saveView(dev.ctx, { name: "Mine urgent", query: "?scope=my&priority=URGENT&evil=<script>&view=list" });
    expect(v.query).toBe("view=list&scope=my&priority=URGENT");
    await expect(saveView(dev.ctx, { name: "Nothing", query: "foo=bar" })).rejects.toThrow(/at least one filter/i);
    await expect(saveView(c.ctx, { name: "x", query: "scope=my" })).rejects.toThrow();
  });

  it("only leads can share; shared views reach everyone, personal ones stay private", async () => {
    await expect(saveView(dev.ctx, { name: "Shared?", query: "due=overdue", shared: true })).rejects.toThrow(/leads/i);
    const shared = await saveView(pm.ctx, { name: "Overdue", query: "due=overdue", shared: true });
    const seen = await listSavedViews(viewer.ctx);
    expect(seen.map((x) => x.name)).toEqual(["Overdue"]);
    expect(seen[0].canEdit).toBe(false);
    expect((await listSavedViews(dev.ctx)).map((x) => x.name).sort()).toEqual(["Mine urgent", "Overdue"]);
    expect(await listSavedViews(B.ownerCtx)).toEqual([]);
    await expect(deleteView(viewer.ctx, shared.id)).rejects.toThrow(/permission|forbidden/i);
    await expect(deleteView(B.ownerCtx, shared.id)).rejects.toThrow(/not found/i);
    await deleteView(A.ownerCtx, shared.id); // settings.manage may tidy shared views
    expect(await prisma.auditLog.count({ where: { orgId: A.org.id, action: { in: ["saved_view.share", "saved_view.delete"] } } })).toBe(2);
  });
});

describe("handover during time off", () => {
  let absence, t1, t2, done;
  beforeAll(async () => {
    t1 = await createTask(pm.ctx, taskInput(proj.id, { title: "Ship login", assigneeIds: [dev.user.id], dueDate: day(3) }));
    t2 = await createTask(pm.ctx, taskInput(proj.id, { title: "Write docs", assigneeIds: [dev.user.id, pm.user.id], dueDate: day(4) }));
    done = await createTask(pm.ctx, taskInput(proj.id, { title: "Closed one", assigneeIds: [dev.user.id], dueDate: day(3) }));
    await completeTask(dev.ctx, { taskId: done.id });
    absence = await saveTimeOff(dev.ctx, { kind: "VACATION", startDate: day(2), endDate: day(5) });
    await saveTimeOff(viewer.ctx, { kind: "VACATION", startDate: day(5), endDate: day(8) });
  });

  it("lists the open tasks and only colleagues who are free", async () => {
    const tasks = await handoverTasks(dev.ctx, absence);
    expect(tasks.map((t) => t.title)).toEqual(["Ship login", "Write docs"]);
    const names = (await handoverCandidates(dev.ctx, absence)).map((m) => m.value);
    expect(names).toContain(dev2.user.id);
    expect(names).not.toContain(dev.user.id);
    expect(names).not.toContain(viewer.user.id); // away on day 5
    expect(names).toContain(qa.user.id); // no task list given: everyone free
    const narrowed = (await handoverCandidates(dev.ctx, absence, tasks)).map((m) => m.value);
    expect(narrowed).not.toContain(qa.user.id); // not on the project, and dev can't assign
    expect(narrowed).toContain(dev2.user.id);
  });

  it("refuses colleagues who are away, people off the project, outsiders and closed tasks", async () => {
    await expect(handOver(dev.ctx, { timeOffId: absence.id, toUserId: viewer.user.id, taskIds: [t1.id] })).rejects.toThrow(/also away/i);
    await expect(handOver(dev.ctx, { timeOffId: absence.id, toUserId: qa.user.id, taskIds: [t1.id] })).rejects.toThrow(/isn't on Feedback project/i);
    await expect(handOver(dev.ctx, { timeOffId: absence.id, toUserId: dev2.user.id, taskIds: [done.id] })).rejects.toThrow(/no longer be handed over/i);
    await expect(handOver(dev.ctx, { timeOffId: absence.id, toUserId: c.user.id, taskIds: [t1.id] })).rejects.toThrow();
    await expect(handOver(qa.ctx, { timeOffId: absence.id, toUserId: dev2.user.id, taskIds: [t1.id] })).rejects.toThrow(/permission|forbidden/i);
    await expect(handOver(B.ownerCtx, { timeOffId: absence.id, toUserId: dev2.user.id, taskIds: [t1.id] })).rejects.toThrow(/not found/i);
  });

  it("swaps the away person for the colleague, keeps others, and records history, audit and notifications", async () => {
    const res = await handOver(dev.ctx, { timeOffId: absence.id, toUserId: dev2.user.id, taskIds: [t1.id, t2.id], note: "Branch is feature/login" });
    expect(res.count).toBe(2);
    const a1 = await prisma.taskAssignee.findMany({ where: { taskId: t1.id } });
    expect(a1.map((a) => a.userId)).toEqual([dev2.user.id]);
    const a2 = (await prisma.taskAssignee.findMany({ where: { taskId: t2.id } })).map((a) => a.userId).sort();
    expect(a2).toEqual([pm.user.id, dev2.user.id].sort());
    const hist = await prisma.taskHistory.findFirst({ where: { taskId: t1.id, type: "REASSIGNED" } });
    expect(hist.reason).toMatch(/Handover while .* is away .*Branch is feature\/login/);
    expect(await prisma.auditLog.count({ where: { orgId: A.org.id, action: "task.handover" } })).toBe(2);
    expect(await prisma.notification.count({ where: { userId: dev2.user.id, title: { contains: "handed over 2 tasks" } } })).toBe(1);
  });

  it("people managers with task.assign can hand over to someone new to the project", async () => {
    const t3 = await createTask(pm.ctx, taskInput(proj.id, { title: "Fix bug", assigneeIds: [dev.user.id], dueDate: day(2) }));
    await expect(handOver(pm.ctx, { timeOffId: absence.id, toUserId: qa.user.id, taskIds: [t3.id] })).rejects.toThrow(/permission|forbidden/i); // not their absence, no member.manage
    await handOver(A.ownerCtx, { timeOffId: absence.id, toUserId: qa.user.id, taskIds: [t3.id] });
    expect(await prisma.projectMember.count({ where: { projectId: proj.id, userId: qa.user.id } })).toBe(1);
    expect(await prisma.notification.count({ where: { userId: dev.user.id, title: { contains: "handed over to" } } })).toBe(1);
  });
});

describe("client satisfaction", () => {
  it("portal users rate their projects; a second rating within 30 days replaces the first", async () => {
    await submitFeedback(c.ctx, { projectId: proj.id, rating: 3, comment: "Slow replies" });
    const second = await submitFeedback(c.ctx, { projectId: proj.id, rating: 4, comment: "Better now" });
    expect(second.updated).toBe(true);
    expect(await prisma.clientFeedback.count({ where: { projectId: proj.id } })).toBe(1);
    const mine = await myFeedback(c.ctx, proj.id);
    expect(mine).toMatchObject({ rating: 4, comment: "Better now", current: true });
    expect(await prisma.notification.count({ where: { userId: pm.user.id, title: "Client feedback on Feedback project: 3/5" } })).toBe(1);
  });

  it("after 30 days a new rating is a new record", async () => {
    await prisma.clientFeedback.updateMany({ where: { projectId: proj.id }, data: { createdAt: day(-40) } });
    const r = await submitFeedback(c.ctx, { projectId: proj.id, rating: 5 });
    expect(r.updated).toBe(false);
    expect(await prisma.clientFeedback.count({ where: { projectId: proj.id } })).toBe(2);
  });

  it("staff, other clients and other tenants cannot rate", async () => {
    await expect(submitFeedback(dev.ctx, { projectId: proj.id, rating: 5 })).rejects.toThrow(/client portal/i);
    await expect(submitFeedback(otherClientUser.ctx, { projectId: proj.id, rating: 1 })).rejects.toThrow(/not found/i);
    await expect(submitFeedback(B.ownerCtx, { projectId: proj.id, rating: 1 })).rejects.toThrow();
  });

  it("project leads see the summary; regular members don't", async () => {
    const p = await prisma.project.findUnique({ where: { id: proj.id } });
    const s = await feedbackSummary(pm.ctx, p);
    expect(s.count).toBe(2);
    expect(s.average).toBe(4.5);
    expect(s.distribution).toEqual([0, 0, 0, 1, 1]);
    expect(s.recent[0].rating).toBe(5);
    expect(await feedbackSummary(dev.ctx, p)).toBeNull();
    await expect(prisma.$executeRaw`UPDATE "ClientFeedback" SET rating = 9`).rejects.toThrow(); // database CHECK
  });
});
