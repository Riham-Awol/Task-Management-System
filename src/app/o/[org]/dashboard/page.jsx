import Link from "next/link";
import { FolderKanban, CheckCircle2, AlertTriangle, Flag, Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { pageCtx, dateParam, str, projectOptions } from "@/lib/page";
import { dashboardData } from "@/server/analytics";
import { DASHBOARD_WIDGETS, PROJECT_STATUSES } from "@/lib/constants";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Stat, HeroStat, HeroBanner, Progress, EmptyState } from "@/components/ui/misc";
import { FilterBar } from "@/components/app/filters";
import { HealthBadge, TaskStatusBadge, MilestoneBadge } from "@/components/app/badges";
import { ColumnChart, BarList, TrendChart } from "@/components/charts/charts";
import { STATUS } from "@/lib/chart-colors";
import { WidgetPicker } from "./widgets";
import { money, fmtDate, serialize } from "@/lib/utils";
import { daysUntil } from "@/lib/calc/tasks";

export const metadata = { title: "Dashboard" };
const HEALTH_COLOR = { HEALTHY: STATUS.good, AT_RISK: STATUS.warning, DELAYED: STATUS.critical, ON_HOLD: STATUS.neutral, COMPLETED: "#6366f1" };

export default async function DashboardPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const sp = await searchParams;
  const from = dateParam(sp.from), to = dateParam(sp.to, true), projectId = str(sp.project);
  const [d, projects] = await Promise.all([dashboardData(ctx, { from, to, projectId }), projectOptions(ctx)]);
  const enabled = ctx.membership.dashboardWidgets.length ? new Set(ctx.membership.dashboardWidgets) : new Set(Object.keys(DASHBOARD_WIDGETS));
  const show = (k) => enabled.has(k) && (!["incomeExpense", "expenseBreakdown", "paymentCollection"].includes(k) || d.finance);
  const base = `/o/${ctx.org.slug}`;
  const f = d.finance;
  const cur = ctx.org.baseCurrency;

  return (
    <div className="space-y-6">
      <HeroBanner
        eyebrow={`Dashboard · ${ctx.org.name} · ${ctx.role.name}`}
        title={`Welcome back, ${ctx.user.name.split(" ")[0]}.`}
        highlight="Here's your work."
        description="Plan, prioritize and deliver. Every number below is calculated from your projects and tasks."
        actions={<>
          {ctx.perms.has("project.create") && <Link href={`${base}/projects/new`} className={buttonVariants()}><Plus /> New project</Link>}
          <WidgetPicker orgSlug={ctx.org.slug} enabled={[...enabled]} widgets={DASHBOARD_WIDGETS} />
        </>}
      >
        {show("kpis") && (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <HeroStat highlight label="Total tasks" value={d.kpis.totalTasks} hint="In projects you can see" href={`${base}/tasks`} />
            <HeroStat label="Completed" value={d.kpis.completedTasks} hint={from || to ? "Completed in the selected period" : `of ${d.kpis.totalTasks} tasks`} />
            <HeroStat label="Open" value={d.kpis.openTasks} hint="Not done or cancelled" href={`${base}/tasks?view=list`} />
            <HeroStat label="Overdue" value={d.kpis.overdueTasks} hint={d.kpis.overdueTasks ? "Past their due date" : "Nothing overdue"} href={`${base}/tasks?due=overdue`} />
          </div>
        )}
      </HeroBanner>
      <FilterBar filters={[{ name: "project", label: "Project", options: projects }, { name: "from", label: "From", type: "date" }, { name: "to", label: "To", type: "date" }]} />

      {show("kpis") && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Active projects" value={d.kpis.activeProjects} icon={FolderKanban} href={`${base}/projects`} />
            <Stat label="Completed projects" value={d.kpis.completedProjects} icon={CheckCircle2} />
            <Stat label="Milestones (30 days)" value={d.kpis.upcomingMilestones} icon={Flag} href={`${base}/milestones`} />
            <Stat label="Projects needing attention" value={d.kpis.atRisk} tone={d.kpis.atRisk ? "amber" : undefined} icon={AlertTriangle} href={ctx.perms.has("executive.view") ? `${base}/executive` : `${base}/projects`} />
          </div>
        </>
      )}

      {f && show("kpis") && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Stat label="Contract value" value={money(f.totals.contractValue, cur, true)} hint={`Base currency ${cur}`} />
          <Stat label="Invoiced" value={money(f.totals.invoiced, cur, true)} />
          <Stat label="Collected" value={money(f.totals.collected, cur, true)} tone="green" />
          <Stat label="Outstanding" value={money(f.totals.outstanding, cur, true)} hint={f.totals.overdue ? `${money(f.totals.overdue, cur, true)} overdue` : "Nothing overdue"} tone={f.totals.overdue ? "red" : undefined} href={`${base}/finance/invoices`} />
          <Stat label="Approved expenses" value={money(f.totals.expenses, cur, true)} hint={f.totals.pendingExpenses ? `${money(f.totals.pendingExpenses, cur, true)} pending (excluded)` : undefined} />
          <Stat label="Actual profit" value={money(f.profit, cur, true)} hint={f.margin === null ? "Margin: n/a (no revenue)" : `Margin ${f.margin}%`} tone={f.profit < 0 ? "red" : "green"} />
        </div>
      )}
      {f?.missingRates?.length > 0 && <p className="text-xs text-amber-700">Missing exchange rates for {f.missingRates.join(", ")} — those amounts are excluded from consolidated totals. Add rates under Finance → Rates.</p>}

      <div className="grid gap-6 lg:grid-cols-2">
        {show("projectProgress") && (
          <Card>
            <CardHeader><CardTitle>Project progress</CardTitle></CardHeader>
            <CardContent>
              {d.projectProgress.length === 0 ? <EmptyState icon={FolderKanban} title="No active projects" description="Create a project to start tracking progress." /> : (
                <ul className="space-y-3">
                  {d.projectProgress.map((p) => (
                    <li key={p.id}>
                      <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                        <Link href={`${base}/projects/${p.id}`} className="truncate font-medium hover:text-primary">{p.name}</Link>
                        <span className="flex shrink-0 items-center gap-2"><HealthBadge health={p.health} /><span className="w-9 text-right tabular-nums text-muted-foreground">{p.progress}%</span></span>
                      </div>
                      <Progress value={p.progress} />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}
        {show("incomeExpense") && (
          <Card>
            <CardHeader><CardTitle>Monthly collected vs expenses ({cur})</CardTitle></CardHeader>
            <CardContent><ColumnChart data={f.monthly} x="month" money series={[{ key: "collected", name: "Collected" }, { key: "expenses", name: "Approved expenses" }]} /></CardContent>
          </Card>
        )}
        {show("taskTrend") && (
          <Card>
            <CardHeader><CardTitle>Task trend (12 weeks)</CardTitle></CardHeader>
            <CardContent><TrendChart data={d.taskTrend} x="week" series={[{ key: "created", name: "Created" }, { key: "completed", name: "Completed" }]} /></CardContent>
          </Card>
        )}
        {show("statusDistribution") && (
          <Card>
            <CardHeader><CardTitle>Projects by status</CardTitle></CardHeader>
            <CardContent><BarList data={d.statusDistribution.map((s) => ({ name: PROJECT_STATUSES[s.status], count: s.count }))} label="name" value="count" name="Projects" /></CardContent>
          </Card>
        )}
        {show("workload") && (
          <Card>
            <CardHeader><CardTitle>Team workload (open tasks)</CardTitle></CardHeader>
            <CardContent><ColumnChart data={d.workload} x="name" stacked series={[{ key: "openNotOverdue", name: "Open" }, { key: "overdue", name: "Overdue", color: STATUS.critical }]} height={240} /></CardContent>
          </Card>
        )}
        {show("expenseBreakdown") && (
          <Card>
            <CardHeader><CardTitle>Approved expenses by category ({cur})</CardTitle></CardHeader>
            <CardContent><BarList data={f.byCategory} label="name" value="value" money name="Expenses" /></CardContent>
          </Card>
        )}
        {show("paymentCollection") && (
          <Card>
            <CardHeader><CardTitle>Invoiced vs collected ({cur})</CardTitle></CardHeader>
            <CardContent><ColumnChart data={f.monthly} x="month" money series={[{ key: "invoiced", name: "Invoiced" }, { key: "collected", name: "Collected" }]} /></CardContent>
          </Card>
        )}
        {show("upcomingMilestones") && (
          <Card>
            <CardHeader><CardTitle>Upcoming milestones</CardTitle></CardHeader>
            <CardContent className="p-0">
              {d.upcomingMilestones.length === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground">No milestones due in the next 30 days.</p> : (
                <ul className="divide-y">
                  {d.upcomingMilestones.map((m) => (
                    <li key={m.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                      <div className="min-w-0"><Link href={`${base}/projects/${m.project.id}/milestones`} className="font-medium hover:text-primary">{m.title}</Link><div className="truncate text-xs text-muted-foreground">{m.project.name}</div></div>
                      <div className="flex shrink-0 items-center gap-2"><MilestoneBadge status={m.approvalStatus} /><span className="text-xs text-muted-foreground">{fmtDate(m.deadline)} · {daysUntil(m.deadline)}d</span></div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}
        {show("myTasks") && (
          <Card>
            <CardHeader className="flex-row items-center justify-between"><CardTitle>My open tasks</CardTitle><Link href={`${base}/tasks?scope=my`} className="text-xs text-primary hover:underline">View all</Link></CardHeader>
            <CardContent className="p-0">
              {d.myTasks.length === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground">You have no open tasks assigned.</p> : (
                <ul className="divide-y">
                  {d.myTasks.map((t) => {
                    const du = daysUntil(t.dueDate);
                    return (
                      <li key={t.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                        <div className="min-w-0"><Link href={`${base}/tasks/${t.id}`} className="font-medium hover:text-primary">{t.title}</Link><div className="text-xs text-muted-foreground">{t.project.code}-{t.number} · {t.project.name}</div></div>
                        <div className="flex shrink-0 items-center gap-2"><TaskStatusBadge status={t.status} /><span className={du !== null && du < 0 ? "text-xs font-medium text-red-600" : "text-xs text-muted-foreground"}>{t.dueDate ? (du < 0 ? `${-du}d overdue` : fmtDate(t.dueDate)) : "No due date"}</span></div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
