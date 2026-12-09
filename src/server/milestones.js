import { prisma } from "@/lib/db";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { getAccessibleProject, assertMember, hasPerm } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { notify, usersWithPermission } from "@/lib/notify";
import { milestoneProgress } from "@/lib/calc/tasks";

function canManage(ctx, project) {
  return hasPerm(ctx, "milestone.manage") || project.managerId === ctx.userId;
}
function canApprove(ctx, project) {
  return hasPerm(ctx, "milestone.approve") || project.managerId === ctx.userId;
}

async function loadMilestone(ctx, milestoneId) {
  const m = await prisma.milestone.findFirst({ where: { id: milestoneId, orgId: ctx.orgId }, include: { project: true } });
  if (!m) throw new NotFoundError("Milestone not found.");
  await getAccessibleProject(ctx, m.projectId); // visibility
  return m;
}

export async function saveMilestone(ctx, data) {
  const project = await getAccessibleProject(ctx, data.projectId);
  if (!canManage(ctx, project)) throw new ForbiddenError();
  if (data.responsibleId) await assertMember(ctx, data.responsibleId);
  const tasks = data.taskIds.length ? await prisma.task.findMany({ where: { id: { in: data.taskIds }, projectId: project.id }, select: { id: true } }) : [];
  if (tasks.length !== data.taskIds.length) throw new AppError("Some selected tasks are not part of this project.");
  const payload = {
    title: data.title, description: data.description, responsibleId: data.responsibleId, startDate: data.startDate, deadline: data.deadline,
    progressMode: data.progressMode, paymentAmount: data.paymentAmount, clientApprovalRequired: data.clientApprovalRequired || project.clientApprovalRequired,
  };
  return prisma.$transaction(async (tx) => {
    let m;
    if (data.id) {
      const existing = await tx.milestone.findFirst({ where: { id: data.id, projectId: project.id } });
      if (!existing) throw new NotFoundError();
      m = await tx.milestone.update({ where: { id: existing.id }, data: payload });
      await tx.task.updateMany({ where: { milestoneId: m.id, id: { notIn: data.taskIds } }, data: { milestoneId: null } });
      await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "milestone.update", entityType: "Milestone", entityId: m.id, projectId: project.id, summary: `Updated milestone "${m.title}"`, before: { deadline: existing.deadline, paymentAmount: String(existing.paymentAmount) }, after: { deadline: m.deadline, paymentAmount: String(m.paymentAmount) }, ip: ctx.ip });
    } else {
      const order = await tx.milestone.count({ where: { projectId: project.id } });
      m = await tx.milestone.create({ data: { ...payload, orgId: ctx.orgId, projectId: project.id, order, createdById: ctx.userId } });
      await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "milestone.create", entityType: "Milestone", entityId: m.id, projectId: project.id, summary: `Created milestone "${m.title}"`, ip: ctx.ip });
    }
    if (data.taskIds.length) await tx.task.updateMany({ where: { id: { in: data.taskIds } }, data: { milestoneId: m.id } });
    return m;
  });
}

export async function deleteMilestone(ctx, milestoneId) {
  const m = await loadMilestone(ctx, milestoneId);
  if (!canManage(ctx, m.project)) throw new ForbiddenError();
  if (m.approvalStatus === "APPROVED") throw new AppError("Approved milestones cannot be deleted.");
  await prisma.milestone.delete({ where: { id: m.id } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "milestone.delete", entityType: "Milestone", entityId: m.id, projectId: m.projectId, summary: `Deleted milestone "${m.title}"`, ip: ctx.ip });
}

/** Manual progress update with audit history (switches milestone to MANUAL mode). */
export async function updateMilestoneProgress(ctx, { milestoneId, progress, reason }) {
  const m = await loadMilestone(ctx, milestoneId);
  if (!canManage(ctx, m.project) && m.responsibleId !== ctx.userId) throw new ForbiddenError();
  await prisma.$transaction(async (tx) => {
    await tx.milestoneProgressLog.create({ data: { milestoneId, previous: m.manualProgress, next: progress, reason, userId: ctx.userId } });
    await tx.milestone.update({ where: { id: milestoneId }, data: { manualProgress: progress, progressMode: "MANUAL" } });
    await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "milestone.progress", entityType: "Milestone", entityId: milestoneId, projectId: m.projectId, summary: `Progress of "${m.title}" set ${m.manualProgress}% → ${progress}%: ${reason}`, ip: ctx.ip });
  });
}

export async function setProgressMode(ctx, milestoneId, mode) {
  const m = await loadMilestone(ctx, milestoneId);
  if (!canManage(ctx, m.project)) throw new ForbiddenError();
  await prisma.milestone.update({ where: { id: milestoneId }, data: { progressMode: mode } });
}

export async function submitMilestone(ctx, { milestoneId, comment }) {
  const m = await loadMilestone(ctx, milestoneId);
  if (!canManage(ctx, m.project) && m.responsibleId !== ctx.userId) throw new ForbiddenError();
  if (!["DRAFT", "REJECTED"].includes(m.approvalStatus)) throw new AppError("Only draft or rejected milestones can be submitted.");
  await prisma.$transaction(async (tx) => {
    await tx.milestone.update({ where: { id: milestoneId }, data: { approvalStatus: "SUBMITTED", submittedAt: new Date() } });
    await tx.milestoneApproval.create({ data: { milestoneId, actorId: ctx.userId, stage: "SUBMISSION", decision: "SUBMITTED", comment } });
    await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "milestone.submit", entityType: "Milestone", entityId: milestoneId, projectId: m.projectId, summary: `Submitted milestone "${m.title}" for approval`, ip: ctx.ip });
  });
  const approvers = new Set([m.project.managerId, ...(await usersWithPermission(ctx.orgId, "milestone.approve"))].filter(Boolean));
  await notify(prisma, { orgId: ctx.orgId, userIds: [...approvers], excludeUserId: ctx.userId, type: "MILESTONE", title: `Milestone awaiting approval: ${m.title}`, body: m.project.name, link: `/o/${ctx.org.slug}/projects/${m.projectId}/milestones` });
}

export async function decideMilestone(ctx, { milestoneId, decision, comment }) {
  const m = await loadMilestone(ctx, milestoneId);
  if (!canApprove(ctx, m.project)) throw new ForbiddenError();
  if (m.approvalStatus !== "SUBMITTED") throw new AppError("This milestone is not awaiting manager approval.");
  const needsClient = decision === "APPROVED" && m.clientApprovalRequired && m.project.clientPortalEnabled && m.project.clientId;
  const status = decision === "REJECTED" ? "REJECTED" : needsClient ? "AWAITING_CLIENT" : "APPROVED";
  await prisma.$transaction(async (tx) => {
    await tx.milestone.update({ where: { id: milestoneId }, data: { approvalStatus: status, approvedAt: status === "APPROVED" ? new Date() : null } });
    await tx.milestoneApproval.create({ data: { milestoneId, actorId: ctx.userId, stage: "MANAGER", decision, comment } });
    await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: decision === "APPROVED" ? "milestone.approve" : "milestone.reject", entityType: "Milestone", entityId: milestoneId, projectId: m.projectId, summary: `${decision === "APPROVED" ? "Approved" : "Rejected"} milestone "${m.title}"${needsClient ? " (sent to client)" : ""}${comment ? `: ${comment}` : ""}`, ip: ctx.ip });
  });
  const recipients = [m.responsibleId, m.project.managerId].filter(Boolean);
  await notify(prisma, { orgId: ctx.orgId, userIds: recipients, excludeUserId: ctx.userId, type: "MILESTONE", title: `Milestone ${status === "REJECTED" ? "rejected" : status === "AWAITING_CLIENT" ? "sent for client approval" : "approved"}: ${m.title}`, body: comment, link: `/o/${ctx.org.slug}/projects/${m.projectId}/milestones` });
  if (needsClient) {
    const clientUsers = await prisma.membership.findMany({ where: { orgId: ctx.orgId, clientId: m.project.clientId, status: "ACTIVE" }, select: { userId: true } });
    await notify(prisma, { orgId: ctx.orgId, userIds: clientUsers.map((c) => c.userId), type: "MILESTONE", title: `Please review milestone: ${m.title}`, body: m.project.name, link: `/portal/${ctx.org.slug}/projects/${m.projectId}` });
  }
}

/** Client decision from the portal. ctx is a client context. */
export async function clientDecideMilestone(ctx, { milestoneId, decision, comment }) {
  if (!ctx.isClient) throw new ForbiddenError();
  const m = await loadMilestone(ctx, milestoneId);
  if (m.approvalStatus !== "AWAITING_CLIENT") throw new AppError("This milestone is not awaiting your approval.");
  const status = decision === "APPROVED" ? "APPROVED" : "REJECTED";
  await prisma.$transaction(async (tx) => {
    await tx.milestone.update({ where: { id: milestoneId }, data: { approvalStatus: status, approvedAt: status === "APPROVED" ? new Date() : null } });
    await tx.milestoneApproval.create({ data: { milestoneId, actorId: ctx.userId, stage: "CLIENT", decision, comment } });
    await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: `milestone.client_${decision.toLowerCase()}`, entityType: "Milestone", entityId: milestoneId, projectId: m.projectId, summary: `Client ${decision === "APPROVED" ? "approved" : "rejected"} milestone "${m.title}"${comment ? `: ${comment}` : ""}`, ip: ctx.ip });
  });
  await notify(prisma, { orgId: ctx.orgId, userIds: [m.project.managerId, m.responsibleId].filter(Boolean), type: "MILESTONE", title: `Client ${decision === "APPROVED" ? "approved" : "rejected"} milestone: ${m.title}`, body: comment, link: `/o/${ctx.org.slug}/projects/${m.projectId}/milestones` });
}

// ───────── deliverables ─────────
export async function saveDeliverable(ctx, data) {
  const project = await getAccessibleProject(ctx, data.projectId);
  if (!canManage(ctx, project) && !hasPerm(ctx, "task.edit")) throw new ForbiddenError();
  if (data.milestoneId && !(await prisma.milestone.findFirst({ where: { id: data.milestoneId, projectId: project.id } }))) throw new NotFoundError("Milestone not found.");
  const payload = { title: data.title, description: data.description, milestoneId: data.milestoneId, clientVisible: data.clientVisible };
  if (data.id) {
    const d = await prisma.deliverable.findFirst({ where: { id: data.id, projectId: project.id } });
    if (!d) throw new NotFoundError();
    return prisma.deliverable.update({ where: { id: d.id }, data: payload });
  }
  const d = await prisma.deliverable.create({ data: { ...payload, projectId: project.id } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "deliverable.create", entityType: "Deliverable", entityId: d.id, projectId: project.id, summary: `Added deliverable "${d.title}"`, ip: ctx.ip });
  return d;
}

async function loadDeliverable(ctx, id) {
  const d = await prisma.deliverable.findFirst({ where: { id, project: { orgId: ctx.orgId } }, include: { project: true } });
  if (!d) throw new NotFoundError("Deliverable not found.");
  await getAccessibleProject(ctx, d.projectId);
  if (ctx.isClient && !d.clientVisible) throw new NotFoundError("Deliverable not found.");
  return d;
}

export async function submitDeliverable(ctx, deliverableId) {
  const d = await loadDeliverable(ctx, deliverableId);
  if (ctx.isClient) throw new ForbiddenError();
  if (!["PENDING", "REJECTED"].includes(d.status)) throw new AppError("Deliverable already submitted.");
  await prisma.deliverable.update({ where: { id: d.id }, data: { status: "SUBMITTED", submittedAt: new Date(), submittedById: ctx.userId } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "deliverable.submit", entityType: "Deliverable", entityId: d.id, projectId: d.projectId, summary: `Submitted deliverable "${d.title}" for review`, ip: ctx.ip });
  if (d.clientVisible && d.project.clientPortalEnabled && d.project.clientId) {
    const clientUsers = await prisma.membership.findMany({ where: { orgId: ctx.orgId, clientId: d.project.clientId, status: "ACTIVE" }, select: { userId: true } });
    await notify(prisma, { orgId: ctx.orgId, userIds: clientUsers.map((c) => c.userId), type: "MILESTONE", title: `Deliverable ready for review: ${d.title}`, link: `/portal/${ctx.org.slug}/projects/${d.projectId}` });
  }
}

export async function decideDeliverable(ctx, { deliverableId, decision, feedback }) {
  const d = await loadDeliverable(ctx, deliverableId);
  if (!ctx.isClient && !hasPerm(ctx, "deliverable.approve") && d.project.managerId !== ctx.userId) throw new ForbiddenError();
  if (d.status !== "SUBMITTED") throw new AppError("This deliverable is not awaiting review.");
  await prisma.deliverable.update({ where: { id: d.id }, data: { status: decision, reviewedAt: new Date(), reviewedById: ctx.userId, feedback } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: `deliverable.${decision.toLowerCase()}`, entityType: "Deliverable", entityId: d.id, projectId: d.projectId, summary: `${ctx.isClient ? "Client " : ""}${decision === "APPROVED" ? "approved" : "rejected"} deliverable "${d.title}"${feedback ? `: ${feedback}` : ""}`, ip: ctx.ip });
  await notify(prisma, { orgId: ctx.orgId, userIds: [d.submittedById, d.project.managerId].filter(Boolean), excludeUserId: ctx.userId, type: "MILESTONE", title: `Deliverable ${decision === "APPROVED" ? "approved" : "rejected"}: ${d.title}`, body: feedback, link: `/o/${ctx.org.slug}/projects/${d.projectId}/milestones` });
}

export async function deleteDeliverable(ctx, id) {
  const d = await loadDeliverable(ctx, id);
  if (!canManage(ctx, d.project)) throw new ForbiddenError();
  if (d.status === "APPROVED") throw new AppError("Approved deliverables cannot be deleted.");
  await prisma.deliverable.delete({ where: { id } });
}

/** Milestones with computed progress for a set of projects. */
export async function milestonesWithProgress(where) {
  const ms = await prisma.milestone.findMany({
    where,
    include: {
      project: { select: { id: true, name: true, code: true, currency: true, managerId: true } },
      tasks: { where: { archivedAt: null }, select: { id: true, status: { select: { category: true } } } },
      deliverables: true,
      schedules: { include: { payments: { where: { status: "CONFIRMED" } } } },
    },
    orderBy: [{ deadline: { sort: "asc", nulls: "last" } }, { order: "asc" }],
  });
  return ms.map((m) => ({
    ...m,
    progress: milestoneProgress({ ...m, tasks: m.tasks.map((t) => ({ category: t.status.category })) }),
    taskTotal: m.tasks.length,
    taskDone: m.tasks.filter((t) => t.status.category === "DONE").length,
    paid: m.schedules.reduce((s, sc) => s + sc.payments.reduce((a, p) => a + Number(p.amount), 0), 0),
  }));
}
