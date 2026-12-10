import "server-only";
import { prisma } from "@/lib/db";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { hasPerm, assertMember, taskScope } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { toDay } from "@/lib/calc/availability";
import { fmtDate } from "@/lib/utils";

/**
 * Time off is self-declared availability, not attendance tracking. Everyone in the org can see
 * *that* a colleague is away (so work can be planned around it); the reason (kind) and note are
 * visible only to the person and to members who manage people (member.manage).
 */
const canManageOthers = (ctx) => hasPerm(ctx, "member.manage");

function requireStaff(ctx) {
  if (ctx.isClient) throw new ForbiddenError();
}

export function redactTimeOff(ctx, e) {
  const full = e.userId === null || e.userId === ctx.userId || canManageOthers(ctx);
  return full ? { ...e, private: false } : { ...e, kind: "AWAY", note: null, private: true };
}

export async function listTimeOff(ctx, { from, to, userId } = {}) {
  requireStaff(ctx);
  const rows = await prisma.timeOff.findMany({
    where: {
      orgId: ctx.orgId,
      ...(from ? { endDate: { gte: toDay(from) } } : {}),
      ...(to ? { startDate: { lte: toDay(to) } } : {}),
      ...(userId ? { OR: [{ userId }, { userId: null }] } : {}),
    },
    orderBy: [{ startDate: "asc" }],
    select: { id: true, userId: true, kind: true, startDate: true, endDate: true, note: true, createdById: true, user: { select: { name: true, avatarColor: true } } },
  });
  return rows.map((e) => redactTimeOff(ctx, e));
}

const span = (a, b) => `${fmtDate(a)}${toDay(a).getTime() === toDay(b).getTime() ? "" : ` – ${fmtDate(b)}`}`;

export async function saveTimeOff(ctx, data) {
  requireStaff(ctx);
  const startDate = toDay(data.startDate);
  const endDate = toDay(data.endDate);
  if (endDate < startDate) throw new AppError("The end date must be on or after the start date.");
  if ((endDate - startDate) / 86400000 > 366) throw new AppError("Time off can span at most one year; add separate entries for longer periods.");

  const holiday = data.kind === "HOLIDAY";
  if (holiday && !canManageOthers(ctx)) throw new ForbiddenError("Only people managers can add organization holidays.");
  const userId = holiday ? null : data.userId || ctx.userId;
  if (userId && userId !== ctx.userId) {
    if (!canManageOthers(ctx)) throw new ForbiddenError();
    await assertMember(ctx, userId);
  }

  let existing = null;
  if (data.id) {
    existing = await prisma.timeOff.findFirst({ where: { id: data.id, orgId: ctx.orgId } });
    if (!existing) throw new NotFoundError();
    if (existing.userId !== ctx.userId && !canManageOthers(ctx)) throw new ForbiddenError();
  }

  const payload = { userId, kind: data.kind, startDate, endDate, note: data.note || null };
  const row = existing
    ? await prisma.timeOff.update({ where: { id: existing.id }, data: payload })
    : await prisma.timeOff.create({ data: { ...payload, orgId: ctx.orgId, createdById: ctx.userId } });

  // The reason stays out of the audit trail: it records who and when, not why.
  const who = userId ? (userId === ctx.userId ? "own" : (await prisma.user.findUnique({ where: { id: userId }, select: { name: true } }))?.name + "'s") : null;
  await writeAudit(prisma, {
    orgId: ctx.orgId, actorId: ctx.userId, action: existing ? "time_off.update" : "time_off.create", entityType: "TimeOff", entityId: row.id, ip: ctx.ip,
    summary: holiday ? `${existing ? "Updated" : "Added"} organization holiday ${span(startDate, endDate)}${data.note ? ` (${data.note.slice(0, 80)})` : ""}` : `${existing ? "Updated" : "Recorded"} ${who} time off ${span(startDate, endDate)}`,
  });
  if (userId && userId !== ctx.userId) {
    await notify(prisma, { orgId: ctx.orgId, userIds: [userId], type: "CREATED", title: `Time off ${existing ? "updated" : "recorded"} for you`, body: span(startDate, endDate), link: `/o/${ctx.org.slug}/team/availability` });
  }
  return row;
}

export async function deleteTimeOff(ctx, id) {
  requireStaff(ctx);
  const existing = await prisma.timeOff.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!existing) throw new NotFoundError();
  if (existing.userId !== ctx.userId && !canManageOthers(ctx)) throw new ForbiddenError();
  await prisma.timeOff.delete({ where: { id: existing.id } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "time_off.delete", entityType: "TimeOff", entityId: existing.id, ip: ctx.ip, summary: `Removed ${existing.userId ? "time off" : "an organization holiday"} ${span(existing.startDate, existing.endDate)}` });
  return null;
}

/** Open tasks assigned to `userId` that are due inside [from, to] — what needs covering while they're away. */
export async function openTasksDueBetween(ctx, userId, from, to) {
  return prisma.task.findMany({
    where: taskScope(ctx, { archivedAt: null, dueDate: { gte: toDay(from), lt: new Date(toDay(to).getTime() + 86400000) }, assignees: { some: { userId } }, status: { category: { notIn: ["DONE", "CANCELLED"] } } }),
    select: { id: true, title: true, dueDate: true, project: { select: { code: true } } },
    orderBy: { dueDate: "asc" },
    take: 50,
  });
}
