import "server-only";
import { prisma } from "@/lib/db";
import { projectScope, hasPerm } from "@/lib/context";
import { memberOptions, projectOptions } from "@/lib/page";
import { serialize } from "@/lib/utils";

/** QA / SDLC data for a project (or all visible projects). */
export async function loadQa(ctx, { projectId, bugStatus, severity } = {}) {
  const pw = projectId ? { projectId } : { project: projectScope(ctx, { archivedAt: null }) };
  const [bugs, testCases, releases, deployments, backlog, members, projects] = await Promise.all([
    prisma.bug.findMany({ where: { orgId: ctx.orgId, ...pw, ...(bugStatus ? { status: bugStatus } : {}), ...(severity ? { severity } : {}) }, include: { project: { select: { id: true, name: true, code: true } } }, orderBy: [{ status: "asc" }, { createdAt: "desc" }], take: 500 }),
    prisma.testCase.findMany({ where: { orgId: ctx.orgId, ...pw }, include: { project: { select: { name: true } }, executions: { orderBy: { executedAt: "desc" }, take: 1 } }, orderBy: { createdAt: "desc" } }),
    prisma.release.findMany({ where: { orgId: ctx.orgId, ...pw }, include: { project: { select: { name: true } }, _count: { select: { bugs: true, executions: true } } }, orderBy: { createdAt: "desc" } }),
    prisma.deployment.findMany({ where: { orgId: ctx.orgId, ...pw }, include: { project: { select: { name: true } }, release: { select: { version: true } } }, orderBy: { deployedAt: "desc" }, take: 100 }),
    prisma.backlogItem.findMany({ where: { orgId: ctx.orgId, ...pw }, include: { project: { select: { name: true } } }, orderBy: [{ status: "asc" }, { createdAt: "desc" }] }),
    memberOptions(ctx),
    projectOptions(ctx),
  ]);
  const ids = [...bugs.flatMap((b) => [b.reporterId, b.assigneeId]), ...deployments.map((d) => d.deployedById)].filter(Boolean);
  const users = Object.fromEntries((await prisma.user.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  return serialize({
    bugs: bugs.map((b) => ({ ...b, reporter: users[b.reporterId], assignee: users[b.assigneeId] })),
    testCases, releases, backlog,
    deployments: deployments.map((d) => ({ ...d, deployedBy: users[d.deployedById] })),
    members, projects,
    perms: { manage: hasPerm(ctx, "qa.manage"), report: hasPerm(ctx, "qa.manage") || hasPerm(ctx, "task.create") },
  });
}
