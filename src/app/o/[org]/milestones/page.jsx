import { pageCtx, str, projectOptions } from "@/lib/page";
import { hasPerm, projectScope } from "@/lib/context";
import { loadMilestones } from "@/lib/milestone-page";
import { PageHeader } from "@/components/ui/misc";
import { FilterBar } from "@/components/app/filters";
import { MilestoneList, MilestoneTimeline } from "@/components/milestones/milestones";
import { MILESTONE_STATUSES } from "@/lib/constants";

export const metadata = { title: "Milestones" };

export default async function MilestonesPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const sp = await searchParams;
  const where = { orgId: ctx.orgId, project: projectScope(ctx, { archivedAt: null }) };
  if (str(sp.project)) where.projectId = sp.project;
  if (sp.approval === "pending") where.approvalStatus = { in: ["SUBMITTED", "AWAITING_CLIENT"] };
  else if (str(sp.approval)) where.approvalStatus = sp.approval;
  if (sp.when === "overdue") { where.deadline = { lt: new Date(new Date().toISOString().slice(0, 10)) }; where.approvalStatus = { not: "APPROVED" }; }
  const [milestones, projects] = await Promise.all([loadMilestones(where), projectOptions(ctx)]);
  // PM rights are per project: approval buttons render only where permitted (server re-checks)
  const perms = { manage: false, approve: hasPerm(ctx, "milestone.approve"), approveDeliverables: hasPerm(ctx, "deliverable.approve"), finance: hasPerm(ctx, "finance.view"), userId: ctx.userId };
  return (
    <div>
      <PageHeader title="Milestones" description="All milestones across your projects. Open a project to create or edit milestones." />
      <FilterBar className="mb-4" filters={[
        { name: "project", label: "Project", options: projects },
        { name: "approval", label: "Approval", options: [{ value: "pending", label: "Awaiting approval" }, ...Object.entries(MILESTONE_STATUSES).map(([value, label]) => ({ value, label }))] },
        { name: "when", label: "Deadline", options: [{ value: "overdue", label: "Past deadline" }] },
      ]} />
      <MilestoneTimeline milestones={milestones} />
      <MilestoneList milestones={milestones} orgSlug={ctx.org.slug} perms={perms} showProject />
    </div>
  );
}
