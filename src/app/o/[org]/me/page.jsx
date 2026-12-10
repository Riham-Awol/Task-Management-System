import Link from "next/link";
import { pageCtx } from "@/lib/page";
import { prisma } from "@/lib/db";
import { taskScope } from "@/lib/context";
import { performanceData } from "@/server/analytics";
import { listTimeEntries } from "@/server/time";
import { PageHeader } from "@/components/ui/misc";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { MetricsGrid, WorkloadBadge } from "@/components/app/metrics";
import { TaskStatusBadge, PriorityBadge } from "@/components/app/badges";
import { ColumnChart } from "@/components/charts/charts";
import { fmtDate, fmtMinutes } from "@/lib/utils";
import { daysUntil, startOfDayUTC } from "@/lib/calc/tasks";
import { feedStatus } from "@/server/calendar-feed";
import { CalendarFeedCard } from "@/components/app/calendar-feed";
import { serialize } from "@/lib/utils";

export const metadata = { title: "My work" };
const DAY = 86400000;

export default async function MyWorkPage({ params }) {
  const ctx = await pageCtx(params);
  const today = startOfDayUTC(new Date());
  const weekStart = new Date(today - 6 * DAY);
  const [perf, tasks, entries, reviews, calendar] = await Promise.all([
    performanceData(ctx, { userId: ctx.userId }),
    prisma.task.findMany({ where: taskScope(ctx, { archivedAt: null, assignees: { some: { userId: ctx.userId } }, status: { category: { notIn: ["DONE", "CANCELLED"] } } }), include: { status: true, project: { select: { name: true, code: true } } }, orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }] }),
    listTimeEntries(ctx, { from: weekStart }),
    prisma.task.findMany({ where: taskScope(ctx, { reviewerId: ctx.userId, reviewStatus: "PENDING" }), include: { project: { select: { code: true } } } }),
    feedStatus(ctx),
  ]);
  const me = perf.rows[0];
  const days = Array.from({ length: 7 }, (_, i) => {
    const s = new Date(weekStart.getTime() + i * DAY);
    const mins = entries.filter((e) => e.startedAt >= s && e.startedAt < new Date(s.getTime() + DAY)).reduce((a, e) => a + e.minutes, 0);
    return { day: s.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }), hours: Math.round((mins / 60) * 10) / 10 };
  });
  const groups = {
    Overdue: tasks.filter((t) => t.dueDate && daysUntil(t.dueDate) < 0),
    "Due this week": tasks.filter((t) => t.dueDate && daysUntil(t.dueDate) >= 0 && daysUntil(t.dueDate) <= 7),
    Later: tasks.filter((t) => !t.dueDate || daysUntil(t.dueDate) > 7),
  };
  const base = `/o/${ctx.org.slug}`;
  return (
    <div className="space-y-6">
      <PageHeader title="My work" description="Your tasks, time and your own objective metrics. Delays caused by dependencies, clients or management changes are shown separately and are not counted against you." actions={me && <WorkloadBadge pct={me.metrics.workloadPct} />} />
      {me && <MetricsGrid m={me.metrics} />}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>My open tasks ({tasks.length})</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            {tasks.length === 0 && <p className="text-sm text-muted-foreground">You have no open tasks.</p>}
            {Object.entries(groups).filter(([, l]) => l.length).map(([label, list]) => (
              <div key={label}>
                <h3 className={`mb-1 text-xs font-semibold uppercase tracking-wide ${label === "Overdue" ? "text-red-600" : "text-muted-foreground"}`}>{label} · {list.length}</h3>
                <ul className="divide-y rounded-md border">
                  {list.map((t) => (
                    <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                      <div className="min-w-0"><Link href={`${base}/tasks/${t.id}`} className="font-medium hover:text-primary">{t.title}</Link><div className="text-xs text-muted-foreground">{t.project.code}-{t.number} · {t.project.name}</div></div>
                      <div className="flex items-center gap-2"><PriorityBadge priority={t.priority} /><TaskStatusBadge status={t.status} /><span className="w-24 text-right text-xs text-muted-foreground">{fmtDate(t.dueDate)}</span></div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </CardContent>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader className="flex-row items-center justify-between"><CardTitle>Hours, last 7 days</CardTitle><Link href={`${base}/time`} className="text-xs text-primary hover:underline">Timesheet</Link></CardHeader>
            <CardContent>
              <ColumnChart data={days} x="day" series={[{ key: "hours", name: "Hours" }]} unit="h" height={180} />
              <p className="mt-2 text-sm text-muted-foreground">Total {fmtMinutes(entries.reduce((a, e) => a + e.minutes, 0))}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Waiting for my review</CardTitle></CardHeader>
            <CardContent>
              {reviews.length === 0 ? <p className="text-sm text-muted-foreground">Nothing to review.</p> : (
                <ul className="space-y-1.5 text-sm">{reviews.map((t) => <li key={t.id}><Link className="hover:text-primary" href={`${base}/tasks/${t.id}`}>{t.project.code}-{t.number} {t.title}</Link> <Badge tone="amber">Review</Badge></li>)}</ul>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Calendar subscription</CardTitle></CardHeader>
            <CardContent><CalendarFeedCard orgSlug={ctx.org.slug} status={calendar ? serialize(calendar) : null} /></CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
