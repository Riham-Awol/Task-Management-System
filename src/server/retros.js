import "server-only";
import { prisma } from "@/lib/db";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { getAccessibleProject } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { createTask } from "@/server/tasks";
import { canPostStatusUpdate } from "@/server/status-updates";
import { RETRO_COLUMNS } from "@/lib/constants";

/**
 * Project retrospective board. Any staff member with access to the project adds cards and votes
 * (one vote per person per card). Votes rank ideas, never people. Leads turn cards into tasks.
 */
const MAX_CARDS_PER_PROJECT = 300;

function requireStaff(ctx) {
  if (ctx.isClient) throw new ForbiddenError();
}

export async function retroBoard(ctx, projectId) {
  requireStaff(ctx);
  const project = await getAccessibleProject(ctx, projectId);
  const items = await prisma.retroItem.findMany({
    where: { projectId: project.id },
    select: { id: true, column: true, text: true, taskId: true, createdAt: true, authorId: true, author: { select: { name: true, avatarColor: true } }, votes: { select: { userId: true } } },
    orderBy: { createdAt: "asc" },
  });
  const lead = canPostStatusUpdate(ctx, project);
  const cards = items
    .map(({ votes, ...i }) => ({ ...i, votes: votes.length, voted: votes.some((v) => v.userId === ctx.userId), canDelete: i.authorId === ctx.userId || lead, canConvert: lead && !i.taskId && i.column !== "WENT_WELL" }))
    .sort((a, b) => b.votes - a.votes || new Date(a.createdAt) - new Date(b.createdAt));
  return Object.fromEntries(Object.keys(RETRO_COLUMNS).map((c) => [c, cards.filter((x) => x.column === c)]));
}

export async function addRetroItem(ctx, data) {
  requireStaff(ctx);
  const project = await getAccessibleProject(ctx, data.projectId);
  if ((await prisma.retroItem.count({ where: { projectId: project.id } })) >= MAX_CARDS_PER_PROJECT) throw new AppError("This retrospective board is full.");
  return prisma.retroItem.create({ data: { orgId: ctx.orgId, projectId: project.id, authorId: ctx.userId, column: data.column, text: data.text } });
}

async function loadItem(ctx, id) {
  requireStaff(ctx);
  const item = await prisma.retroItem.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!item) throw new NotFoundError();
  const project = await getAccessibleProject(ctx, item.projectId);
  return { item, project };
}

export async function toggleRetroVote(ctx, id) {
  const { item } = await loadItem(ctx, id);
  const key = { itemId_userId: { itemId: item.id, userId: ctx.userId } };
  const existing = await prisma.retroVote.findUnique({ where: key });
  if (existing) await prisma.retroVote.delete({ where: key });
  else await prisma.retroVote.create({ data: { itemId: item.id, userId: ctx.userId } });
  return { voted: !existing };
}

export async function deleteRetroItem(ctx, id) {
  const { item, project } = await loadItem(ctx, id);
  if (item.authorId !== ctx.userId && !canPostStatusUpdate(ctx, project)) throw new ForbiddenError();
  await prisma.retroItem.delete({ where: { id: item.id } });
  return null;
}

export async function retroItemToTask(ctx, id) {
  const { item, project } = await loadItem(ctx, id);
  if (!canPostStatusUpdate(ctx, project)) throw new ForbiddenError();
  if (item.taskId) throw new AppError("This card already has a task.");
  if (item.column === "WENT_WELL") throw new AppError("Only improvements and ideas become tasks.");
  const task = await createTask(ctx, { projectId: project.id, title: item.text.slice(0, 200), description: `From the project retrospective (${RETRO_COLUMNS[item.column]}):\n\n${item.text}`, priority: "MEDIUM", labels: ["retro"], assigneeIds: [], customFields: {} });
  await prisma.retroItem.update({ where: { id: item.id }, data: { taskId: task.id } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "retro.to_task", entityType: "RetroItem", entityId: item.id, projectId: project.id, summary: `Turned a retrospective card into a task`, ip: ctx.ip });
  return { taskId: task.id };
}
