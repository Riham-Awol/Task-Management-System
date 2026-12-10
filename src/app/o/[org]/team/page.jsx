import Link from "next/link";
import { pageCtx } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { performanceData } from "@/server/analytics";
import { PageHeader, Avatar } from "@/components/ui/misc";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { WorkloadBadge } from "@/components/app/metrics";
import { ColumnChart } from "@/components/charts/charts";
import { STATUS } from "@/lib/chart-colors";
import { startOfDayUTC } from "@/lib/calc/tasks";
import { TabNav } from "@/components/app/filters";
import { Badge } from "@/components/ui/badge";
import { teamTabs } from "@/lib/team-tabs";
import { listTimeOff } from "@/server/time-off";
import { availableCapacity, daysOffInRange, awayOn, addDays } from "@/lib/calc/availability";

export const metadata = { title: "Team & workload" };

export default async function TeamPage({ params }) {
  const ctx = await pageCtx(params);
  const manager = hasPerm(ctx, "performance.view_all") || hasPerm(ctx, "time.view_all");
  const weekStart = new Date(startOfDayUTC(new Date()) - ((new Date().getUTCDay() + 6) % 7) * 86400000);
  const weekEnd = addDays(weekStart, 4); // Mon–Fri
  const [members, perf, week, timeOff] = await Promise.all([
    prisma.membership.findMany({ where: { orgId: ctx.orgId, status: "ACTIVE", role: { isClient: false } }, include: { user: { select: { id: true, name: true, email: true, avatarColor: true } }, role: true, department: true }, orderBy: { user: { name: "asc" } } }),
    manager ? performanceData(ctx, {}) : null,
    manager ? prisma.timeEntry.groupBy({ by: ["userId"], where: { orgId: ctx.orgId, startedAt: { gte: weekStart }, endedAt: { not: null } }, _sum: { minutes: true } }) : [],
    listTimeOff(ctx, { from: weekStart, to: weekEnd }),
  ]);
  const capacityOf = (m) => availableCapacity(m.weeklyCapacityHours, timeOff, m.userId, weekStart, weekEnd);
  const byUser = Object.fromEntries((perf?.rows || []).map((r) => [r.userId, r]));
  const capByUser = Object.fromEntries(members.map((m) => [m.userId, capacityOf(m)]));
  const chart = (perf?.rows || []).map((r) => ({ name: r.name.split(" ")[0], estimate: r.metrics.openEstimatedHours, capacity: capByUser[r.userId] ?? r.capacity }));
  return (
    <div className="space-y-6">
      <PageHeader title="Team & workload" description={manager ? "Open work against weekly capacity. Workload uses open estimated hours; time logged is self-reported." : "Your organization's team directory."} actions={hasPerm(ctx, "member.manage") && <Link href={`/o/${ctx.org.slug}/settings/members`} className="text-sm text-primary hover:underline">Manage members</Link>} />
      <TabNav tabs={teamTabs(ctx.org.slug)} />
      {manager && (
        <Card>
          <CardHeader><CardTitle>Open estimated hours vs capacity this week</CardTitle></CardHeader>
          <CardContent><ColumnChart data={chart} x="name" unit="h" series={[{ key: "estimate", name: "Open estimated hours" }, { key: "capacity", name: "Weekly capacity", color: STATUS.neutral }]} /></CardContent>
        </Card>
      )}
      <div className="overflow-hidden rounded-lg border bg-white">
        <Table>
          <THead><TR><TH>Member</TH><TH>Role</TH><TH>Department</TH><TH>Job title</TH>{manager && <><TH className="text-right">Open tasks</TH><TH className="text-right">Overdue</TH><TH className="text-right">Open est. h</TH><TH className="text-right">Capacity this week</TH><TH className="text-right">Logged this week</TH><TH>Load</TH></>}</TR></THead>
          <TBody>
            {members.map((m) => {
              const r = byUser[m.userId];
              return (
                <TR key={m.id}>
                  <TD><span className="flex items-center gap-2"><Avatar name={m.user.name} color={m.user.avatarColor} size={28} /><span><span className="flex items-center gap-1.5"><span className="font-medium">{m.user.name}</span>{awayOn(timeOff, m.userId, new Date()) && <Badge tone="amber">Away today</Badge>}</span><div className="text-xs text-muted-foreground">{m.user.email}</div></span></span></TD>
                  <TD className="text-sm">{m.role.name}</TD>
                  <TD className="text-sm">{m.department?.name || "—"}</TD>
                  <TD className="text-sm">{m.jobTitle || "—"}</TD>
                  {manager && <>
                    <TD className="text-right tabular-nums">{r?.metrics.open ?? 0}</TD>
                    <TD className={`text-right tabular-nums ${r?.metrics.overdue ? "text-red-600" : ""}`}>{r?.metrics.overdue ?? 0}{r?.metrics.overdueExcused ? <span className="text-xs text-muted-foreground"> (+{r.metrics.overdueExcused} excused)</span> : null}</TD>
                    <TD className="text-right tabular-nums">{r?.metrics.openEstimatedHours ?? 0}</TD>
                    <TD className="text-right tabular-nums">{(() => { const off = daysOffInRange(timeOff, m.userId, weekStart, weekEnd); return off ? <span title={`${m.weeklyCapacityHours}h weekly, ${off} day${off > 1 ? "s" : ""} off`}>{capByUser[m.userId]}h <span className="text-xs text-muted-foreground">({off}d off)</span></span> : `${m.weeklyCapacityHours}h`; })()}</TD>
                    <TD className="text-right tabular-nums">{Math.round((week.find((w) => w.userId === m.userId)?._sum.minutes || 0) / 6) / 10}h</TD>
                    <TD><WorkloadBadge pct={!r ? null : daysOffInRange(timeOff, m.userId, weekStart, weekEnd) ? (capByUser[m.userId] > 0 ? Math.round((r.metrics.openEstimatedHours / capByUser[m.userId]) * 100) : r.metrics.openEstimatedHours > 0 ? null : 0) : r.metrics.workloadPct ?? null} /></TD>
                  </>}
                </TR>
              );
            })}
          </TBody>
        </Table>
      </div>
    </div>
  );
}
