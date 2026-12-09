import "server-only";
import { prisma } from "@/lib/db";
import { milestonesWithProgress } from "@/server/milestones";
import { serialize } from "@/lib/utils";

/** Milestones with progress, approvals and progress logs (actor names resolved). */
export async function loadMilestones(where) {
  const ms = await milestonesWithProgress(where);
  const ids = ms.map((m) => m.id);
  const [approvals, logs] = await Promise.all([
    prisma.milestoneApproval.findMany({ where: { milestoneId: { in: ids } }, orderBy: { createdAt: "asc" } }),
    prisma.milestoneProgressLog.findMany({ where: { milestoneId: { in: ids } }, orderBy: { createdAt: "asc" } }),
  ]);
  const userIds = [...new Set([...approvals.map((a) => a.actorId), ...logs.map((l) => l.userId)])];
  const users = Object.fromEntries((await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  return serialize(ms.map((m) => ({
    ...m,
    approvals: approvals.filter((a) => a.milestoneId === m.id).map((a) => ({ ...a, actorName: users[a.actorId] || "—" })),
    progressLogs: logs.filter((l) => l.milestoneId === m.id).map((l) => ({ ...l, userName: users[l.userId] || "—" })),
  })));
}
