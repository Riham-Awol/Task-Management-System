import "server-only";
import { prisma } from "@/lib/db";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { getAccessibleProject, hasPerm } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { createTask } from "@/server/tasks";
import { saveChangeRequest } from "@/server/qa";
import { canPostStatusUpdate } from "@/server/status-updates";
import { CLIENT_REQUEST_KINDS, CLIENT_REQUEST_STATUSES } from "@/lib/constants";

/**
 * Client requests: portal users raise a change, question or problem on a shared project; the team
 * answers, and can turn a request into a task or a change request. The client sees the status and
 * the reply, never the internal task or change request behind it.
 */
const MAX_OPEN_PER_PERSON = 10;

export function canHandleRequests(ctx, project) {
  return !ctx.isClient && (canPostStatusUpdate(ctx, project) || hasPerm(ctx, "client.manage"));
}

const CLIENT_FIELDS = { id: true, kind: true, title: true, description: true, status: true, reply: true, repliedAt: true, createdAt: true, author: { select: { name: true } } };

export async function listClientRequests(ctx, projectId) {
  const project = await getAccessibleProject(ctx, projectId); // clients: only their own shared projects
  if (ctx.isClient) {
    return prisma.clientRequest.findMany({ where: { projectId: project.id }, select: CLIENT_FIELDS, orderBy: { createdAt: "desc" }, take: 100 });
  }
  return prisma.clientRequest.findMany({
    where: { projectId: project.id },
    select: { ...CLIENT_FIELDS, taskId: true, changeRequestId: true, repliedById: true, author: { select: { name: true, email: true } } },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 200,
  });
}

export async function openRequestCount(ctx, projectId) {
  return prisma.clientRequest.count({ where: { orgId: ctx.orgId, projectId, status: "OPEN" } });
}

export async function submitClientRequest(ctx, data) {
  if (!ctx.isClient) throw new ForbiddenError("Requests are raised by the client from the portal.");
  const project = await getAccessibleProject(ctx, data.projectId);
  const open = await prisma.clientRequest.count({ where: { projectId: project.id, authorId: ctx.userId, status: "OPEN" } });
  if (open >= MAX_OPEN_PER_PERSON) throw new AppError(`You have ${open} requests waiting for a reply on this project. Please wait for the team to respond before adding more.`);
  const row = await prisma.clientRequest.create({ data: { orgId: ctx.orgId, projectId: project.id, authorId: ctx.userId, kind: data.kind, title: data.title, description: data.description || null } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "client_request.create", entityType: "ClientRequest", entityId: row.id, projectId: project.id, summary: `Client raised "${row.title}" (${CLIENT_REQUEST_KINDS[row.kind]})`, ip: ctx.ip });
  if (project.managerId) {
    await notify(prisma, { orgId: ctx.orgId, userIds: [project.managerId], type: "PROJECT", title: `Client request on ${project.name}: ${row.title}`, body: CLIENT_REQUEST_KINDS[row.kind], link: `/o/${ctx.org.slug}/projects/${project.id}/requests` });
  }
  return row;
}

async function loadForStaff(ctx, requestId) {
  if (ctx.isClient) throw new ForbiddenError();
  const req = await prisma.clientRequest.findFirst({ where: { id: requestId, orgId: ctx.orgId }, include: { author: { select: { name: true } } } });
  if (!req) throw new NotFoundError();
  const project = await getAccessibleProject(ctx, req.projectId);
  if (!canHandleRequests(ctx, project)) throw new ForbiddenError();
  return { req, project };
}

async function tellClient(ctx, project, title, body) {
  if (!project.clientId || !project.clientPortalEnabled) return;
  const users = await prisma.membership.findMany({ where: { orgId: ctx.orgId, clientId: project.clientId, status: "ACTIVE", role: { isClient: true } }, select: { userId: true } });
  await notify(prisma, { orgId: ctx.orgId, userIds: users.map((u) => u.userId), type: "PROJECT", title, body, link: `/portal/${ctx.org.slug}/projects/${project.id}` });
}

export async function replyToRequest(ctx, { requestId, status, reply }) {
  const { req, project } = await loadForStaff(ctx, requestId);
  if (status === "DECLINED" && !reply) throw new AppError("Tell the client why when declining a request.");
  const updated = await prisma.clientRequest.update({
    where: { id: req.id },
    data: { status, ...(reply ? { reply, repliedById: ctx.userId, repliedAt: new Date() } : {}) },
  });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "client_request.reply", entityType: "ClientRequest", entityId: req.id, projectId: project.id, summary: `Set client request "${req.title}" to ${CLIENT_REQUEST_STATUSES[status]}${reply ? " with a reply" : ""}`, ip: ctx.ip });
  await tellClient(ctx, project, `${CLIENT_REQUEST_STATUSES[status]}: ${req.title}`, reply ? reply.slice(0, 280) : project.name);
  return updated;
}

/** Turn a request into a task (status → In progress). Uses the normal task rules (task.create). */
export async function requestToTask(ctx, requestId) {
  const { req, project } = await loadForStaff(ctx, requestId);
  if (req.taskId || req.changeRequestId) throw new AppError("This request is already linked to work.");
  const task = await createTask(ctx, {
    projectId: project.id, title: req.title, priority: req.kind === "ISSUE" ? "HIGH" : "MEDIUM",
    description: `Client request from ${req.author.name}${req.description ? `:\n\n${req.description}` : ""}`,
    labels: ["client-request"], assigneeIds: [], customFields: {},
  });
  await prisma.clientRequest.update({ where: { id: req.id }, data: { taskId: task.id, status: "IN_PROGRESS" } });
  await tellClient(ctx, project, `In progress: ${req.title}`, "The team has started work on your request.");
  return { taskId: task.id };
}

/** Turn a "change" request into a formal change request for cost and schedule decisions. */
export async function requestToChange(ctx, requestId) {
  const { req, project } = await loadForStaff(ctx, requestId);
  if (req.taskId || req.changeRequestId) throw new AppError("This request is already linked to work.");
  const cr = await saveChangeRequest(ctx, { projectId: project.id, title: req.title, description: req.description, reason: "Raised by the client in the portal", requestedBy: req.author.name, costImpact: "0", scheduleImpactDays: 0 });
  await prisma.clientRequest.update({ where: { id: req.id }, data: { changeRequestId: cr.id, status: "IN_PROGRESS" } });
  await tellClient(ctx, project, `Under review: ${req.title}`, "Your change is being assessed for cost and schedule.");
  return { changeRequestId: cr.id };
}
