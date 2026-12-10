import "server-only";
import { prisma } from "@/lib/db";
import { ForbiddenError } from "@/lib/errors";
import { loadOrgContext, taskScope, projectScope } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { randomToken, sha256 } from "@/lib/auth/crypto";
import { buildCalendar } from "@/lib/ical";
import { appUrl } from "@/lib/url";
import { toDay } from "@/lib/calc/availability";
import { TIME_OFF_KINDS } from "@/lib/constants";

/**
 * Personal calendar subscription. The secret URL is shown once; only its SHA-256 is stored.
 * Every fetch re-loads the member's context, so removed members, disabled users, suspended
 * orgs and lost project access take effect on the next refresh.
 */
const DAY = 86400000;
export const FEED_PATH = "/api/calendar";

export function feedUrl(token) {
  return appUrl(`${FEED_PATH}/${token}.ics`);
}

function requireStaff(ctx) {
  if (ctx.isClient) throw new ForbiddenError("Calendar feeds are available to team members.");
}

export async function feedStatus(ctx) {
  return prisma.calendarFeed.findUnique({ where: { orgId_userId: { orgId: ctx.orgId, userId: ctx.userId } }, select: { createdAt: true, lastUsedAt: true } });
}

/** Create the feed, or replace its URL (the old URL stops working immediately). Returns the new URL once. */
export async function rotateFeed(ctx) {
  requireStaff(ctx);
  const token = randomToken(32);
  const existing = await feedStatus(ctx);
  await prisma.calendarFeed.upsert({
    where: { orgId_userId: { orgId: ctx.orgId, userId: ctx.userId } },
    create: { orgId: ctx.orgId, userId: ctx.userId, tokenHash: sha256(token) },
    update: { tokenHash: sha256(token), createdAt: new Date(), lastUsedAt: null },
  });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: existing ? "calendar_feed.rotate" : "calendar_feed.create", entityType: "CalendarFeed", entityId: ctx.userId, ip: ctx.ip, summary: existing ? "Replaced their calendar feed URL (the old URL no longer works)" : "Created a calendar feed URL" });
  return { url: feedUrl(token) };
}

export async function revokeFeed(ctx) {
  const { count } = await prisma.calendarFeed.deleteMany({ where: { orgId: ctx.orgId, userId: ctx.userId } });
  if (count) await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "calendar_feed.revoke", entityType: "CalendarFeed", entityId: ctx.userId, ip: ctx.ip, summary: "Turned off their calendar feed" });
  return null;
}

/** Resolve a feed token to a live member context, or null (unknown token, lost access, MFA not satisfied). */
export async function contextForToken(token) {
  if (!/^[A-Za-z0-9_-]{20,128}$/.test(token || "")) return null;
  const feed = await prisma.calendarFeed.findUnique({ where: { tokenHash: sha256(token) } });
  if (!feed) return null;
  const ctx = await loadOrgContext(feed.userId, feed.orgId, { byId: true });
  if (!ctx || ctx.isClient || ctx.suspended) return null;
  if (ctx.settings.requireMfa && !ctx.user.mfaEnabledAt) return null;
  // Record use at most hourly to avoid a write on every calendar poll.
  if (!feed.lastUsedAt || Date.now() - feed.lastUsedAt.getTime() > 3600000) {
    await prisma.calendarFeed.update({ where: { id: feed.id }, data: { lastUsedAt: new Date() } });
  }
  return ctx;
}

/** Events for the member: their open tasks, milestones of their projects, their meetings, their time off and holidays. */
export async function feedEvents(ctx, now = new Date()) {
  const from = new Date(toDay(now).getTime() - 30 * DAY);
  const to = new Date(toDay(now).getTime() + 366 * DAY);
  const slug = ctx.org.slug;
  const mineOnly = { OR: [{ managerId: ctx.userId }, { members: { some: { userId: ctx.userId } } }] };

  const [tasks, milestones, meetings, timeOff] = await Promise.all([
    prisma.task.findMany({
      where: taskScope(ctx, { archivedAt: null, dueDate: { gte: from, lte: to }, assignees: { some: { userId: ctx.userId } }, status: { category: { notIn: ["DONE", "CANCELLED"] } } }),
      select: { id: true, number: true, title: true, dueDate: true, priority: true, status: { select: { name: true } }, project: { select: { code: true, name: true } } },
      take: 1000,
    }),
    prisma.milestone.findMany({
      where: { deadline: { gte: from, lte: to }, approvalStatus: { not: "APPROVED" }, project: projectScope(ctx, { archivedAt: null, ...mineOnly }) },
      select: { id: true, title: true, deadline: true, project: { select: { id: true, code: true, name: true } } },
      take: 500,
    }),
    prisma.meeting.findMany({
      where: { orgId: ctx.orgId, date: { gte: from, lte: to }, OR: [{ attendeeIds: { has: ctx.userId } }, { createdById: ctx.userId }] },
      select: { id: true, title: true, date: true, projectId: true, project: { select: { code: true } } },
      take: 500,
    }),
    prisma.timeOff.findMany({
      where: { orgId: ctx.orgId, endDate: { gte: from }, startDate: { lte: to }, OR: [{ userId: ctx.userId }, { userId: null }] },
      select: { id: true, userId: true, kind: true, startDate: true, endDate: true, note: true },
    }),
  ]);

  // Meetings tied to a project the member can no longer see are dropped.
  const visibleProjects = new Set((await prisma.project.findMany({ where: projectScope(ctx, { id: { in: meetings.map((m) => m.projectId).filter(Boolean) } }), select: { id: true } })).map((p) => p.id));

  const ev = [];
  for (const t of tasks) {
    ev.push({ uid: `task-${t.id}@taskflow`, allDay: true, start: t.dueDate, summary: `Due: ${t.project.code}-${t.number} ${t.title}`, description: `${t.project.name}\nStatus: ${t.status.name} · Priority: ${t.priority.toLowerCase()}`, url: appUrl(`/o/${slug}/tasks/${t.id}`), categories: ["Task"] });
  }
  for (const m of milestones) {
    ev.push({ uid: `milestone-${m.id}@taskflow`, allDay: true, start: m.deadline, summary: `Milestone: ${m.title} (${m.project.code})`, description: m.project.name, url: appUrl(`/o/${slug}/projects/${m.project.id}/milestones`), categories: ["Milestone"] });
  }
  for (const m of meetings) {
    if (m.projectId && !visibleProjects.has(m.projectId)) continue;
    ev.push({ uid: `meeting-${m.id}@taskflow`, start: m.date, summary: `${m.title}${m.project ? ` (${m.project.code})` : ""}`, url: appUrl(`/o/${slug}/communication/meetings/${m.id}`), categories: ["Meeting"] });
  }
  for (const e of timeOff) {
    ev.push({ uid: `timeoff-${e.id}@taskflow`, allDay: true, start: e.startDate, end: e.endDate, summary: e.userId ? `Time off: ${TIME_OFF_KINDS[e.kind]}` : `Holiday: ${e.note || "Organization holiday"}`, categories: ["Time off"] });
  }
  return ev;
}

export async function renderFeed(ctx) {
  return buildCalendar({ name: `TaskFlow · ${ctx.org.name}`, description: `Your tasks, milestones, meetings and time off in ${ctx.org.name}`, events: await feedEvents(ctx) });
}
