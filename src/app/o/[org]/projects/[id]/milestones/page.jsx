import { pageCtx, loadProject } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { loadMilestones } from "@/lib/milestone-page";
import { MilestoneList, MilestoneTimeline } from "@/components/milestones/milestones";
import { serialize } from "@/lib/utils";

export default async function ProjectMilestonesPage({ params }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  const p = await loadProject(ctx, id);
  const [milestones, tasks] = await Promise.all([
    loadMilestones({ projectId: p.id }),
    prisma.task.findMany({ where: { projectId: p.id, archivedAt: null }, select: { id: true, title: true, number: true, projectId: true }, orderBy: { number: "asc" } }),
  ]);
  const isPM = p.managerId === ctx.userId;
  const perms = { manage: (hasPerm(ctx, "milestone.manage") || isPM) && !p.archivedAt, approve: hasPerm(ctx, "milestone.approve") || isPM, approveDeliverables: hasPerm(ctx, "deliverable.approve") || isPM, finance: hasPerm(ctx, "finance.manage"), userId: ctx.userId };
  return (
    <div>
      <MilestoneTimeline milestones={milestones} />
      <MilestoneList milestones={milestones} orgSlug={ctx.org.slug} perms={perms} project={serialize({ id: p.id, currency: p.currency, clientApprovalRequired: p.clientApprovalRequired })} members={p.members.map((m) => ({ value: m.userId, label: m.user.name }))} tasks={tasks.map((t) => ({ value: t.id, label: `${p.code}-${t.number} ${t.title}`, projectId: t.projectId }))} />
    </div>
  );
}
