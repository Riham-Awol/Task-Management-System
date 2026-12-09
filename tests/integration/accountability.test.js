import { describe, it, expect, beforeAll } from "vitest";
import { resetDb, makeOrg, addMember, projectInput, taskInput, prisma, day, ctxFor } from "./helpers";
import { createProject } from "@/server/projects";
import { createTask, reassignTask, changeDueDate, completeTask, reviewTask, reopenTask, explainDelay, addDependency, changeStatus, updateTask } from "@/server/tasks";
import { performanceData, taskAccountability, attentionCenter, executiveData } from "@/server/analytics";
import { runJobs } from "@/server/jobs";
import { updateWorkflowSettings } from "@/server/org";
import { DEFAULT_ORG_SETTINGS } from "@/lib/constants";

let A, proj, pm, dev1, dev2;

beforeAll(async () => {
  await resetDb();
  A = await makeOrg("Acc");
  pm = await addMember(A.org, "PROJECT_MANAGER");
  dev1 = await addMember(A.org, "DEVELOPER");
  dev2 = await addMember(A.org, "DEVELOPER");
  proj = await createProject(A.ownerCtx, projectInput({ managerId: pm.user.id, memberIds: [dev1.user.id, dev2.user.id] }));
});

describe("assignment history", () => {
  it("records original and every reassignment without overwriting", async () => {
    const t = await createTask(pm.ctx, taskInput(proj.id, { assigneeIds: [dev1.user.id], dueDate: day(5) }));
    await reassignTask(pm.ctx, { taskId: t.id, assigneeIds: [dev2.user.id], reason: "dev1 moved to urgent work", dueDate: day(8) });
    await reassignTask(pm.ctx, { taskId: t.id, assigneeIds: [dev1.user.id, dev2.user.id], reason: "pairing" });
    const h = await prisma.taskHistory.findMany({ where: { taskId: t.id }, orderBy: { createdAt: "asc" } });
    expect(h.map((x) => x.type)).toEqual(["CREATED", "ASSIGNED", "REASSIGNED", "REASSIGNED"]);
    expect(h[1].toAssigneeIds).toEqual([dev1.user.id]);
    expect(h[2].fromAssigneeIds).toEqual([dev1.user.id]);
    expect(h[2].toAssigneeIds).toEqual([dev2.user.id]);
    expect(h[2].actorId).toBe(pm.user.id);
    expect(h[2].reason).toBe("dev1 moved to urgent work");
    expect(h[2].previousDueDate.toISOString()).toBe(day(5).toISOString());
    expect(h[2].newDueDate.toISOString()).toBe(day(8).toISOString());
    const task = await prisma.task.findUnique({ where: { id: t.id } });
    expect(task.originalDueDate.toISOString()).toBe(day(5).toISOString());
  });

  it("history rows cannot be modified or deleted directly (database-enforced)", async () => {
    const row = await prisma.taskHistory.findFirst();
    await expect(prisma.taskHistory.update({ where: { id: row.id }, data: { reason: "tampered" } })).rejects.toThrow(/append-only/);
    await expect(prisma.taskHistory.delete({ where: { id: row.id } })).rejects.toThrow(/append-only/);
  });

  it("deadline revisions require a manager, record a reason and preserve the original", async () => {
    const t = await createTask(pm.ctx, taskInput(proj.id, { assigneeIds: [dev1.user.id], dueDate: day(3) }));
    await expect(changeDueDate(dev1.ctx, { taskId: t.id, dueDate: day(10), reason: "please" })).rejects.toThrow(/managers/i);
    await changeDueDate(pm.ctx, { taskId: t.id, dueDate: day(10), reason: "Client delayed content" });
    const task = await prisma.task.findUnique({ where: { id: t.id } });
    expect(task.dueDate.toISOString()).toBe(day(10).toISOString());
    expect(task.originalDueDate.toISOString()).toBe(day(3).toISOString());
    // editing via the form also demands a reason
    await expect(updateTask(pm.ctx, { id: t.id, projectId: proj.id, title: task.title, priority: "LOW", labels: [], assigneeIds: [dev1.user.id], customFields: {}, dueDate: day(12) })).rejects.toThrow(/reason/i);
  });
});

describe("completion accountability", () => {
  it("records who completed, when, notes and time; reopen needs a reason", async () => {
    const t = await createTask(pm.ctx, taskInput(proj.id, { assigneeIds: [dev1.user.id], dueDate: day(2) }));
    await completeTask(dev1.ctx, { taskId: t.id, completionNotes: "Implemented and tested", actualMinutes: 90 });
    let task = await prisma.task.findUnique({ where: { id: t.id }, include: { status: true, timeEntries: true } });
    expect(task.status.category).toBe("DONE");
    expect(task.completedById).toBe(dev1.user.id);
    expect(task.completionNotes).toBe("Implemented and tested");
    expect(task.timeEntries[0].minutes).toBe(90);
    // moving out of Done without reopen is refused
    const todo = await prisma.taskStatus.findFirst({ where: { orgId: A.org.id, category: "TODO" } });
    await expect(changeStatus(dev1.ctx, { taskId: t.id, statusId: todo.id })).rejects.toThrow(/reopened/i);
    await expect(reopenTask(dev1.ctx, { taskId: t.id, reason: "x" })).rejects.toThrow(/managers/i);
    await reopenTask(pm.ctx, { taskId: t.id, reason: "Failed QA on mobile" });
    task = await prisma.task.findUnique({ where: { id: t.id }, include: { status: true } });
    expect(task.reopenCount).toBe(1);
    expect(task.completedAt).toBeNull();
    const h = await prisma.taskHistory.findFirst({ where: { taskId: t.id, type: "REOPENED" } });
    expect(h.reason).toBe("Failed QA on mobile");
    expect(h.meta.previousCompletedById).toBe(dev1.user.id);
  });

  it("supports the review workflow when configured", async () => {
    await updateWorkflowSettings(A.ownerCtx, { ...DEFAULT_ORG_SETTINGS, requireTaskReview: true });
    const devCtx = await ctxFor(dev1.user.id, A.org.id);
    const pmCtx = await ctxFor(pm.user.id, A.org.id);
    const t = await createTask(pmCtx, taskInput(proj.id, { assigneeIds: [dev1.user.id] }));
    await completeTask(devCtx, { taskId: t.id, completionNotes: "done" });
    let task = await prisma.task.findUnique({ where: { id: t.id }, include: { status: true } });
    expect(task.status.category).toBe("REVIEW");
    expect(task.reviewStatus).toBe("PENDING");
    await reviewTask(pmCtx, { taskId: t.id, decision: "REJECTED", feedback: "Missing tests" });
    task = await prisma.task.findUnique({ where: { id: t.id }, include: { status: true } });
    expect(task.reviewStatus).toBe("REJECTED");
    expect(task.status.category).toBe("IN_PROGRESS");
    await completeTask(devCtx, { taskId: t.id, completionNotes: "added tests" });
    await reviewTask(pmCtx, { taskId: t.id, decision: "APPROVED", feedback: "LGTM" });
    task = await prisma.task.findUnique({ where: { id: t.id }, include: { status: true } });
    expect(task.status.category).toBe("DONE");
    expect(task.reviewerId).toBe(pm.user.id);
    await updateWorkflowSettings(A.ownerCtx, { ...DEFAULT_ORG_SETTINGS, requireTaskReview: false });
  });

  it("blocks completion while dependencies are open", async () => {
    const a = await createTask(pm.ctx, taskInput(proj.id, { title: "API" }));
    const b = await createTask(pm.ctx, taskInput(proj.id, { title: "UI" }));
    await addDependency(pm.ctx, { taskId: b.id, dependsOnId: a.id });
    await expect(addDependency(pm.ctx, { taskId: a.id, dependsOnId: b.id })).rejects.toThrow(/cycle/);
    await expect(completeTask(pm.ctx, { taskId: b.id })).rejects.toThrow(/dependencies/);
    await completeTask(pm.ctx, { taskId: a.id });
    await completeTask(pm.ctx, { taskId: b.id });
  });

  it("spawns the next occurrence of a recurring task on completion", async () => {
    const t = await createTask(pm.ctx, taskInput(proj.id, { title: "Weekly report", dueDate: day(1), recurrence: { frequency: "WEEKLY", interval: 1 } }));
    await completeTask(pm.ctx, { taskId: t.id });
    const next = await prisma.task.findFirst({ where: { recurrenceOfId: t.id } });
    expect(next.dueDate.toISOString()).toBe(day(8).toISOString());
  });
});

describe("delay tracking and performance", () => {
  it("detects overdue work, notifies once, accepts explanations and excuses external delays", async () => {
    const late = await createTask(pm.ctx, taskInput(proj.id, { title: "Late by dev", assigneeIds: [dev2.user.id], dueDate: day(-4) }));
    const blocked = await createTask(pm.ctx, taskInput(proj.id, { title: "Waiting on client", assigneeIds: [dev2.user.id], dueDate: day(-2) }));
    const r1 = await runJobs();
    expect(r1.overdue).toBeGreaterThanOrEqual(2);
    const r2 = await runJobs();
    expect(r2.overdue).toBe(0);
    const notes = await prisma.notification.findMany({ where: { userId: dev2.user.id, type: "TASK_OVERDUE" } });
    expect(notes.length).toBe(2);
    const pmNotes = await prisma.notification.count({ where: { userId: pm.user.id, type: "TASK_OVERDUE" } });
    expect(pmNotes).toBeGreaterThanOrEqual(2);

    await explainDelay(dev2.ctx, { taskId: blocked.id, category: "CLIENT_DECISION", explanation: "Client has not approved designs", requestedDueDate: day(5) });
    const perf = await performanceData(pm.ctx, { userId: dev2.user.id });
    const m = perf.rows[0].metrics;
    expect(m.overdue).toBe(1);
    expect(m.overdueExcused).toBe(1);
    // the employee sees their own data but not colleagues'
    await expect(performanceData(dev2.ctx, { userId: dev1.user.id })).rejects.toThrow(/permission/i);
    const own = await performanceData(dev2.ctx, {});
    expect(own.rows.map((r) => r.userId)).toEqual([dev2.user.id]);

    const acc = await taskAccountability(pm.ctx, blocked.id);
    expect(acc.task.delays[0].category).toBe("CLIENT_DECISION");
    expect(acc.task.originalDueDate.toISOString()).toBe(day(-2).toISOString());

    const attention = await attentionCenter(A.ownerCtx);
    expect(attention.overdueTasks.find((t) => t.id === late.id).daysOverdue).toBe(4);
    const exec = await executiveData(A.ownerCtx);
    expect(exec.overview.overdueTasks).toBeGreaterThanOrEqual(2);
  });
});
