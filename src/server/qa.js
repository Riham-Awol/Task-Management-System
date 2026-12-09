import { prisma } from "@/lib/db";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { requirePerm, getAccessibleProject, assertMember, hasPerm, projectScope } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { BUG_STATUSES } from "@/lib/constants";
import { D } from "@/lib/calc/money";

async function scoped(ctx, model, id, include) {
  const row = await prisma[model].findFirst({ where: { id, orgId: ctx.orgId, project: projectScope(ctx) }, include });
  if (!row) throw new NotFoundError();
  return row;
}

// ───────── bugs ─────────
export async function saveBug(ctx, data) {
  const project = await getAccessibleProject(ctx, data.projectId);
  if (!hasPerm(ctx, "qa.manage") && !hasPerm(ctx, "task.create")) throw new ForbiddenError();
  if (data.assigneeId) await assertMember(ctx, data.assigneeId);
  if (data.taskId && !(await prisma.task.findFirst({ where: { id: data.taskId, projectId: project.id } }))) throw new NotFoundError("Task not found in project.");
  if (data.releaseId && !(await prisma.release.findFirst({ where: { id: data.releaseId, projectId: project.id } }))) throw new NotFoundError("Release not found.");
  const payload = { taskId: data.taskId, releaseId: data.releaseId, title: data.title, description: data.description, severity: data.severity, priority: data.priority, stepsToReproduce: data.stepsToReproduce, expectedResult: data.expectedResult, actualResult: data.actualResult, environment: data.environment, assigneeId: data.assigneeId };
  if (data.id) {
    const bug = await scoped(ctx, "bug", data.id);
    const updated = await prisma.bug.update({ where: { id: bug.id }, data: { ...payload, status: bug.status === "OPEN" && data.assigneeId ? "ASSIGNED" : bug.status } });
    await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "bug.update", entityType: "Bug", entityId: bug.id, projectId: project.id, summary: `Updated bug #${bug.number} "${data.title}"`, ip: ctx.ip });
    if (data.assigneeId && data.assigneeId !== bug.assigneeId) await notify(prisma, { orgId: ctx.orgId, userIds: [data.assigneeId], excludeUserId: ctx.userId, type: "TASK_ASSIGNED", title: `Bug assigned: ${data.title}`, link: `/o/${ctx.org.slug}/qa/bugs/${bug.id}` });
    return updated;
  }
  const bug = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"bugnum:" + project.id}))`;
    const max = await tx.bug.aggregate({ where: { projectId: project.id }, _max: { number: true } });
    const b = await tx.bug.create({ data: { ...payload, orgId: ctx.orgId, projectId: project.id, number: (max._max.number || 0) + 1, reporterId: ctx.userId, status: data.assigneeId ? "ASSIGNED" : "OPEN" } });
    await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "bug.create", entityType: "Bug", entityId: b.id, projectId: project.id, summary: `Reported ${data.severity.toLowerCase()} bug #${b.number} "${b.title}"`, ip: ctx.ip });
    return b;
  });
  await notify(prisma, { orgId: ctx.orgId, userIds: [data.assigneeId, project.managerId], excludeUserId: ctx.userId, type: "TASK_ASSIGNED", title: `${data.assigneeId ? "Bug assigned" : "New bug"}: ${bug.title}`, body: `${data.severity} · ${project.name}`, link: `/o/${ctx.org.slug}/qa/bugs/${bug.id}` });
  return bug;
}

export async function changeBugStatus(ctx, { bugId, status, note }) {
  const bug = await scoped(ctx, "bug", bugId);
  const isDev = bug.assigneeId === ctx.userId;
  if (!hasPerm(ctx, "qa.manage") && !isDev) throw new ForbiddenError();
  if (["CLOSED", "REOPENED"].includes(status) && !hasPerm(ctx, "qa.manage")) throw new ForbiddenError("Only QA can close or reopen bugs.");
  await prisma.bug.update({ where: { id: bug.id }, data: { status, closedAt: status === "CLOSED" ? new Date() : null } });
  if (note) await prisma.comment.create({ data: { orgId: ctx.orgId, authorId: ctx.userId, bugId: bug.id, body: `Status → ${BUG_STATUSES[status]}: ${note}` } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "bug.status", entityType: "Bug", entityId: bug.id, projectId: bug.projectId, summary: `Bug #${bug.number} ${BUG_STATUSES[bug.status]} → ${BUG_STATUSES[status]}${note ? `: ${note}` : ""}`, ip: ctx.ip });
  const notifyIds = status === "FIXED" ? [bug.reporterId] : [bug.assigneeId];
  await notify(prisma, { orgId: ctx.orgId, userIds: notifyIds, excludeUserId: ctx.userId, type: "TASK_ASSIGNED", title: `Bug #${bug.number} is ${BUG_STATUSES[status]}`, body: bug.title, link: `/o/${ctx.org.slug}/qa/bugs/${bug.id}` });
}

// ───────── test cases ─────────
export async function saveTestCase(ctx, data) {
  requirePerm(ctx, "qa.manage");
  const project = await getAccessibleProject(ctx, data.projectId);
  const payload = { title: data.title, description: data.description, preconditions: data.preconditions, steps: data.steps, expectedResult: data.expectedResult, priority: data.priority };
  if (data.id) {
    const tc = await scoped(ctx, "testCase", data.id);
    return prisma.testCase.update({ where: { id: tc.id }, data: payload });
  }
  return prisma.testCase.create({ data: { ...payload, orgId: ctx.orgId, projectId: project.id, createdById: ctx.userId } });
}

export async function toggleTestCase(ctx, id) {
  requirePerm(ctx, "qa.manage");
  const tc = await scoped(ctx, "testCase", id);
  await prisma.testCase.update({ where: { id }, data: { active: !tc.active } });
}

export async function recordExecution(ctx, data) {
  requirePerm(ctx, "qa.manage");
  const tc = await scoped(ctx, "testCase", data.testCaseId);
  if (data.releaseId && !(await prisma.release.findFirst({ where: { id: data.releaseId, projectId: tc.projectId } }))) throw new NotFoundError("Release not found.");
  if (data.bugId && !(await prisma.bug.findFirst({ where: { id: data.bugId, projectId: tc.projectId } }))) throw new NotFoundError("Bug not found.");
  const ex = await prisma.testExecution.create({ data: { testCaseId: tc.id, releaseId: data.releaseId, result: data.result, notes: data.notes, bugId: data.bugId, executedById: ctx.userId } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "test.execute", entityType: "TestCase", entityId: tc.id, projectId: tc.projectId, summary: `Test "${tc.title}" ${data.result.toLowerCase()}`, ip: ctx.ip });
  return ex;
}

// ───────── backlog: feature requests & tech debt ─────────
export async function saveBacklogItem(ctx, data) {
  const project = await getAccessibleProject(ctx, data.projectId);
  if (!hasPerm(ctx, "qa.manage") && !hasPerm(ctx, "task.create")) throw new ForbiddenError();
  const payload = { type: data.type, title: data.title, description: data.description, priority: data.priority, status: data.status, effort: data.effort, requestedBy: data.requestedBy };
  if (data.id) {
    const item = await scoped(ctx, "backlogItem", data.id);
    return prisma.backlogItem.update({ where: { id: item.id }, data: payload });
  }
  return prisma.backlogItem.create({ data: { ...payload, orgId: ctx.orgId, projectId: project.id, createdById: ctx.userId } });
}

// ───────── change requests ─────────
export async function saveChangeRequest(ctx, data) {
  const project = await getAccessibleProject(ctx, data.projectId);
  if (!hasPerm(ctx, "project.edit") && project.managerId !== ctx.userId && !hasPerm(ctx, "qa.manage")) throw new ForbiddenError();
  const payload = { title: data.title, description: data.description, reason: data.reason, requestedBy: data.requestedBy, costImpact: data.costImpact, scheduleImpactDays: data.scheduleImpactDays };
  if (data.id) {
    const cr = await scoped(ctx, "changeRequest", data.id);
    if (!["PROPOSED", "UNDER_REVIEW"].includes(cr.status)) throw new AppError("Decided change requests cannot be edited.");
    return prisma.changeRequest.update({ where: { id: cr.id }, data: payload });
  }
  const cr = await prisma.changeRequest.create({ data: { ...payload, orgId: ctx.orgId, projectId: project.id, createdById: ctx.userId } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "change_request.create", entityType: "ChangeRequest", entityId: cr.id, projectId: project.id, summary: `Proposed change "${cr.title}" (cost ${data.costImpact}, schedule ${data.scheduleImpactDays}d)`, ip: ctx.ip });
  if (project.managerId) await notify(prisma, { orgId: ctx.orgId, userIds: [project.managerId], excludeUserId: ctx.userId, type: "PROJECT", title: `Change request: ${cr.title}`, link: `/o/${ctx.org.slug}/projects/${project.id}/changes` });
  return cr;
}

/**
 * Decide a change request. Approved requests can optionally apply their cost
 * impact to the project contract value and schedule impact to the deadline;
 * both are recorded as budget changes in the audit trail.
 */
export async function decideChangeRequest(ctx, { changeRequestId, status, note, applyToBudget }) {
  const cr = await scoped(ctx, "changeRequest", changeRequestId, { project: true });
  if (!hasPerm(ctx, "project.edit") && cr.project.managerId !== ctx.userId) throw new ForbiddenError();
  if (status === "IMPLEMENTED" && cr.status !== "APPROVED") throw new AppError("Only approved changes can be marked implemented.");
  if (["APPROVED", "REJECTED"].includes(status) && !["PROPOSED", "UNDER_REVIEW"].includes(cr.status)) throw new AppError("This change request was already decided.");
  await prisma.$transaction(async (tx) => {
    await tx.changeRequest.update({ where: { id: cr.id }, data: { status, decidedById: ctx.userId, decidedAt: new Date(), decisionNote: note } });
    if (status === "APPROVED" && applyToBudget) {
      if (!hasPerm(ctx, "finance.manage") && !hasPerm(ctx, "project.edit")) throw new ForbiddenError("You cannot change project financials.");
      const p = cr.project;
      const newContract = D(p.contractValue).plus(D(cr.costImpact)).toFixed(2);
      const newDeadline = p.deadline && cr.scheduleImpactDays ? new Date(p.deadline.getTime() + cr.scheduleImpactDays * 86400000) : p.deadline;
      await tx.project.update({ where: { id: p.id }, data: { contractValue: newContract, deadline: newDeadline } });
      if (!D(cr.costImpact).isZero()) await tx.budgetChange.create({ data: { projectId: p.id, field: "contractValue", previousAmount: p.contractValue, newAmount: newContract, reason: `Change request: ${cr.title}`, changedById: ctx.userId } });
      await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "project.budget_change", entityType: "Project", entityId: p.id, projectId: p.id, summary: `Applied change request "${cr.title}": contract ${p.contractValue} → ${newContract}${newDeadline !== p.deadline ? `, deadline +${cr.scheduleImpactDays}d` : ""}`, before: { contractValue: String(p.contractValue), deadline: p.deadline }, after: { contractValue: newContract, deadline: newDeadline }, ip: ctx.ip });
    }
    await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: `change_request.${status.toLowerCase()}`, entityType: "ChangeRequest", entityId: cr.id, projectId: cr.projectId, summary: `Change request "${cr.title}" → ${status.toLowerCase()}${note ? `: ${note}` : ""}`, ip: ctx.ip });
  });
}

// ───────── releases & deployments ─────────
export async function saveRelease(ctx, data) {
  requirePerm(ctx, "qa.manage");
  const project = await getAccessibleProject(ctx, data.projectId);
  const payload = { version: data.version, name: data.name, notes: data.notes, status: data.status, releaseDate: data.releaseDate || (data.status === "RELEASED" ? new Date() : null) };
  if (data.id) {
    const r = await scoped(ctx, "release", data.id);
    const updated = await prisma.release.update({ where: { id: r.id }, data: payload });
    if (r.status !== data.status) await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "release.status", entityType: "Release", entityId: r.id, projectId: project.id, summary: `Release ${data.version} ${r.status.toLowerCase()} → ${data.status.toLowerCase()}`, ip: ctx.ip });
    return updated;
  }
  const r = await prisma.release.create({ data: { ...payload, orgId: ctx.orgId, projectId: project.id } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "release.create", entityType: "Release", entityId: r.id, projectId: project.id, summary: `Created release ${r.version}`, ip: ctx.ip });
  return r;
}

export async function recordDeployment(ctx, data) {
  requirePerm(ctx, "qa.manage");
  const project = await getAccessibleProject(ctx, data.projectId);
  if (data.releaseId && !(await prisma.release.findFirst({ where: { id: data.releaseId, projectId: project.id } }))) throw new NotFoundError("Release not found.");
  const d = await prisma.deployment.create({ data: { ...data, orgId: ctx.orgId, projectId: project.id, deployedById: ctx.userId } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "deployment.record", entityType: "Deployment", entityId: d.id, projectId: project.id, summary: `Deployed ${data.version} to ${data.environment.toLowerCase()} (${data.status.toLowerCase()})`, ip: ctx.ip });
  return d;
}

// ───────── risks ─────────
export async function saveRisk(ctx, data) {
  const project = await getAccessibleProject(ctx, data.projectId);
  if (!hasPerm(ctx, "project.edit") && project.managerId !== ctx.userId && !hasPerm(ctx, "milestone.manage")) throw new ForbiddenError();
  if (data.ownerId) await assertMember(ctx, data.ownerId);
  const payload = { title: data.title, description: data.description, probability: data.probability, impact: data.impact, status: data.status, ownerId: data.ownerId, mitigation: data.mitigation };
  if (data.id) {
    const r = await scoped(ctx, "risk", data.id);
    const updated = await prisma.risk.update({ where: { id: r.id }, data: payload });
    await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "risk.update", entityType: "Risk", entityId: r.id, projectId: project.id, summary: `Updated risk "${data.title}" (${data.status.toLowerCase()}, score ${data.probability * data.impact})`, ip: ctx.ip });
    return updated;
  }
  const r = await prisma.risk.create({ data: { ...payload, orgId: ctx.orgId, projectId: project.id, createdById: ctx.userId } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "risk.create", entityType: "Risk", entityId: r.id, projectId: project.id, summary: `Logged risk "${r.title}" (score ${r.probability * r.impact})`, ip: ctx.ip });
  return r;
}
