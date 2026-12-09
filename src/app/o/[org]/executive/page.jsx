import { pageCtx, str, memberOptions } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { executiveData, attentionCenter } from "@/server/analytics";
import { PROJECT_STATUSES, HEALTH } from "@/lib/constants";
import { PageHeader, Stat } from "@/components/ui/misc";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { FilterBar } from "@/components/app/filters";
import { Forbidden } from "@/components/app/forbidden";
import { ColumnChart } from "@/components/charts/charts";
import { STATUS } from "@/lib/chart-colors";
import { ProjectTable } from "./project-table";
import { AttentionCenter } from "./attention";
import { serialize } from "@/lib/utils";

export const metadata = { title: "Executive overview" };

export default async function ExecutivePage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "executive.view")) return <Forbidden />;
  const sp = await searchParams;
  const filters = { health: str(sp.health), managerId: str(sp.manager), clientId: str(sp.client), status: str(sp.status) };
  const [data, attention, managers, clients] = await Promise.all([
    executiveData(ctx, filters),
    attentionCenter(ctx),
    memberOptions(ctx),
    prisma.client.findMany({ where: { orgId: ctx.orgId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const o = data.overview;
  const base = `/o/${ctx.org.slug}`;
  const healthColor = { HEALTHY: STATUS.good, AT_RISK: STATUS.warning, DELAYED: STATUS.critical, ON_HOLD: STATUS.neutral, COMPLETED: "#6366f1" };
  return (
    <div className="space-y-6">
      <PageHeader title="Executive overview" description="Calculated project health, workload and everything that needs management attention." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Stat label="Active projects" value={o.active} href={`${base}/projects`} />
        <Stat label="Completed projects" value={o.completed} />
        <Stat label="Delayed projects" value={o.delayed} tone={o.delayed ? "red" : undefined} href="?health=DELAYED" />
        <Stat label="At-risk projects" value={o.atRisk} tone={o.atRisk ? "amber" : undefined} href="?health=AT_RISK" />
        <Stat label="On hold" value={o.onHold} href="?status=ON_HOLD" />
        <Stat label="Needing attention" value={o.needingAttention} tone={o.needingAttention ? "amber" : undefined} />
        <Stat label="Assigned tasks" value={o.assignedTasks} />
        <Stat label="Completed tasks" value={o.completedTasks} tone="green" />
        <Stat label="Pending tasks" value={o.pendingTasks} />
        <Stat label="Overdue tasks" value={o.overdueTasks} tone={o.overdueTasks ? "red" : undefined} href={`${base}/tasks?due=overdue`} />
        <Stat label="Deadlines in 7 days" value={o.upcomingDeadlines} href={`${base}/tasks?due=week`} />
        <Stat label="Milestones awaiting approval" value={o.milestonesAwaitingApproval} tone={o.milestonesAwaitingApproval ? "amber" : undefined} href={`${base}/milestones?approval=pending`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Project health</CardTitle></CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {data.healthCounts.map((h) => (
                <li key={h.health}>
                  <a href={`?health=${h.health}`} className="flex items-center justify-between rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                    <span className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: healthColor[h.health] }} />{HEALTH[h.health].label}</span>
                    <span className="font-semibold tabular-nums">{h.count}</span>
                  </a>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Workload — open tasks per person</CardTitle></CardHeader>
          <CardContent><ColumnChart data={data.workload} x="name" stacked height={220} series={[{ key: "openNotOverdue", name: "Open" }, { key: "overdue", name: "Overdue", color: STATUS.critical }]} /></CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="gap-3"><CardTitle>Management project table</CardTitle>
          <FilterBar filters={[
            { name: "health", label: "Health", options: Object.entries(HEALTH).filter(([k]) => k !== "CANCELLED").map(([value, h]) => ({ value, label: h.label })) },
            { name: "status", label: "Status", options: Object.entries(PROJECT_STATUSES).map(([value, label]) => ({ value, label })) },
            { name: "manager", label: "Manager", options: managers },
            { name: "client", label: "Client", options: clients.map((c) => ({ value: c.id, label: c.name })) },
          ]} />
        </CardHeader>
        <CardContent className="p-0"><ProjectTable projects={serialize(data.projects)} base={base} showFinance={hasPerm(ctx, "finance.view")} /></CardContent>
      </Card>

      <AttentionCenter items={serialize(attention)} />
    </div>
  );
}
