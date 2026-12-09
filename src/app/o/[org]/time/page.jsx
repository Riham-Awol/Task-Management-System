import { pageCtx, str, dateParam, projectOptions, memberOptions } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm, taskScope } from "@/lib/context";
import { listTimeEntries } from "@/server/time";
import { PageHeader, Stat } from "@/components/ui/misc";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { FilterBar } from "@/components/app/filters";
import { ColumnChart } from "@/components/charts/charts";
import { TimeEntryActions, NewTimeEntry, WeekNav } from "./client";
import { fmtMinutes, fmtDate, serialize } from "@/lib/utils";
import { startOfDayUTC } from "@/lib/calc/tasks";

export const metadata = { title: "Time tracking" };
const DAY = 86400000;

export default async function TimePage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const sp = await searchParams;
  const viewAll = hasPerm(ctx, "time.view_all");
  const userId = viewAll ? str(sp.user) || ctx.userId : ctx.userId;
  const anchor = dateParam(sp.week) || new Date();
  const monday = new Date(startOfDayUTC(anchor) - ((new Date(anchor).getUTCDay() + 6) % 7) * DAY);
  const sunday = new Date(monday.getTime() + 7 * DAY - 1);
  const [entries, projects, members, tasks] = await Promise.all([
    listTimeEntries(ctx, { userId, from: monday, to: sunday, projectId: str(sp.project) }),
    projectOptions(ctx),
    viewAll ? memberOptions(ctx) : [],
    prisma.task.findMany({ where: taskScope(ctx, { archivedAt: null, assignees: { some: { userId: ctx.userId } }, status: { category: { notIn: ["DONE", "CANCELLED"] } } }), select: { id: true, title: true, number: true, projectId: true, project: { select: { code: true } } }, take: 300 }),
  ]);
  const days = Array.from({ length: 7 }, (_, i) => new Date(monday.getTime() + i * DAY));
  const dayKey = (d) => new Date(d).toISOString().slice(0, 10);
  // Timesheet rows: project + task
  const rows = {};
  for (const e of entries) {
    const k = `${e.projectId}:${e.taskId || ""}`;
    rows[k] ||= { project: e.project, task: e.task, byDay: {}, total: 0 };
    rows[k].byDay[dayKey(e.startedAt)] = (rows[k].byDay[dayKey(e.startedAt)] || 0) + e.minutes;
    rows[k].total += e.minutes;
  }
  const total = entries.reduce((s, e) => s + e.minutes, 0);
  const billable = entries.filter((e) => e.billable).reduce((s, e) => s + e.minutes, 0);
  const chart = days.map((d) => ({ day: d.toLocaleDateString("en-US", { weekday: "short", day: "numeric", timeZone: "UTC" }), hours: Math.round(entries.filter((e) => dayKey(e.startedAt) === dayKey(d)).reduce((s, e) => s + e.minutes, 0) / 6) / 10 }));
  // Estimated vs actual for tasks touched this week (actual = all-time logged)
  const taskIds = [...new Set(entries.map((e) => e.taskId).filter(Boolean))];
  const [estTasks, allTime] = await Promise.all([
    prisma.task.findMany({ where: { id: { in: taskIds } }, select: { id: true, title: true, number: true, estimatedHours: true, project: { select: { code: true } } } }),
    prisma.timeEntry.groupBy({ by: ["taskId"], where: { taskId: { in: taskIds }, endedAt: { not: null } }, _sum: { minutes: true } }),
  ]);
  const capacity = (await prisma.membership.findFirst({ where: { orgId: ctx.orgId, userId }, select: { weeklyCapacityHours: true } }))?.weeklyCapacityHours || 40;
  const isMe = userId === ctx.userId;
  return (
    <div className="space-y-6">
      <PageHeader title="Time tracking" description="Timers, manual entries and weekly timesheets. Time is self-reported — there is no screen or activity monitoring." actions={isMe && <NewTimeEntry orgSlug={ctx.org.slug} projects={projects} tasks={tasks.map((t) => ({ value: t.id, label: `${t.project.code}-${t.number} ${t.title}`, projectId: t.projectId }))} />} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <WeekNav monday={monday.toISOString()} />
        <FilterBar filters={[...(viewAll ? [{ name: "user", label: "Person", options: members }] : []), { name: "project", label: "Project", options: projects }]} />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Logged this week" value={fmtMinutes(total)} hint={`Capacity ${capacity}h`} />
        <Stat label="Billable" value={fmtMinutes(billable)} hint={total ? `${Math.round((billable / total) * 100)}% of logged` : undefined} />
        <Stat label="Daily average (Mon–Fri)" value={fmtMinutes(total / 5)} />
        <Stat label="Utilization" value={`${Math.round((total / 60 / capacity) * 100)}%`} hint="Logged ÷ weekly capacity" />
      </div>
      <Card>
        <CardHeader><CardTitle>Weekly timesheet · {fmtDate(monday)} – {fmtDate(sunday)}</CardTitle></CardHeader>
        <CardContent className="p-0">
          {Object.keys(rows).length === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground">No time logged this week.</p> : (
            <Table>
              <THead><TR><TH>Project / task</TH>{days.map((d) => <TH key={d.toISOString()} className="text-right">{d.toLocaleDateString("en-US", { weekday: "short", day: "numeric", timeZone: "UTC" })}</TH>)}<TH className="text-right">Total</TH></TR></THead>
              <TBody>
                {Object.entries(rows).map(([k, r]) => (
                  <TR key={k}><TD><div className="text-sm font-medium">{r.task ? `${r.project.code}-${r.task.number} ${r.task.title}` : "General project work"}</div><div className="text-xs text-muted-foreground">{r.project.name}</div></TD>{days.map((d) => <TD key={d.toISOString()} className="text-right tabular-nums text-sm">{r.byDay[dayKey(d)] ? fmtMinutes(r.byDay[dayKey(d)]) : <span className="text-slate-300">—</span>}</TD>)}<TD className="text-right font-medium tabular-nums">{fmtMinutes(r.total)}</TD></TR>
                ))}
                <TR className="bg-slate-50 font-medium"><TD>Daily total</TD>{days.map((d) => <TD key={d.toISOString()} className="text-right tabular-nums">{fmtMinutes(entries.filter((e) => dayKey(e.startedAt) === dayKey(d)).reduce((s, e) => s + e.minutes, 0))}</TD>)}<TD className="text-right tabular-nums">{fmtMinutes(total)}</TD></TR>
              </TBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Hours per day</CardTitle></CardHeader><CardContent><ColumnChart data={chart} x="day" series={[{ key: "hours", name: "Hours" }]} unit="h" height={220} /></CardContent></Card>
        <Card>
          <CardHeader><CardTitle>Estimated vs actual (tasks worked this week)</CardTitle></CardHeader>
          <CardContent className="p-0">
            {estTasks.length === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground">No task time this week.</p> : (
              <Table><THead><TR><TH>Task</TH><TH className="text-right">Estimated</TH><TH className="text-right">Actual (all time)</TH><TH className="text-right">Variance</TH></TR></THead>
                <TBody>{estTasks.map((t) => {
                  const act = (allTime.find((a) => a.taskId === t.id)?._sum.minutes || 0) / 60;
                  const est = Number(t.estimatedHours || 0);
                  const varPct = est ? Math.round(((act - est) / est) * 100) : null;
                  return <TR key={t.id}><TD className="text-sm">{t.project.code}-{t.number} {t.title}</TD><TD className="text-right tabular-nums">{est ? `${est}h` : "—"}</TD><TD className="text-right tabular-nums">{act.toFixed(1)}h</TD><TD className={`text-right tabular-nums ${varPct > 20 ? "text-red-600" : ""}`}>{varPct === null ? "—" : `${varPct > 0 ? "+" : ""}${varPct}%`}</TD></TR>;
                })}</TBody></Table>
            )}
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader><CardTitle>Entries</CardTitle></CardHeader>
        <CardContent className="p-0">
          {entries.length === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground">No entries.</p> : (
            <Table><THead><TR><TH>Date</TH><TH>Project / task</TH><TH>Description</TH><TH>Type</TH><TH className="text-right">Duration</TH>{isMe && <TH />}</TR></THead>
              <TBody>{entries.map((e) => <TR key={e.id}><TD className="whitespace-nowrap text-sm">{fmtDate(e.startedAt)}</TD><TD className="text-sm">{e.project.code}{e.task ? `-${e.task.number} ${e.task.title}` : ` · ${e.project.name}`}</TD><TD className="text-sm text-muted-foreground">{e.description || "—"}</TD><TD className="text-xs">{e.isManual ? "Manual" : "Timer"}{e.billable ? " · billable" : ""}</TD><TD className="text-right tabular-nums">{fmtMinutes(e.minutes)}</TD>{isMe && <TD className="text-right"><TimeEntryActions orgSlug={ctx.org.slug} entry={serialize(e)} /></TD>}</TR>)}</TBody></Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
