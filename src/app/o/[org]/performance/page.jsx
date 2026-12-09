import Link from "next/link";
import { pageCtx, str, dateParam, projectOptions, memberOptions } from "@/lib/page";
import { prisma } from "@/lib/db";
import { performanceData } from "@/server/analytics";
import { PageHeader, Avatar, Alert } from "@/components/ui/misc";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { FilterBar } from "@/components/app/filters";
import { MetricsGrid, WorkloadBadge } from "@/components/app/metrics";
import { PRIORITIES, DELAY_CATEGORIES, EXCUSED_DELAY_CATEGORIES } from "@/lib/constants";
import { fmtDate } from "@/lib/utils";
import { isOverdue, completedOnTime } from "@/lib/calc/tasks";

export const metadata = { title: "Performance" };

export default async function PerformancePage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const sp = await searchParams;
  const f = { userId: str(sp.user), departmentId: str(sp.department), projectId: str(sp.project), priority: str(sp.priority), from: dateParam(sp.from), to: dateParam(sp.to, true) };
  const data = await performanceData(ctx, f);
  const [projects, members, departments] = await Promise.all([projectOptions(ctx), data.canViewAll ? memberOptions(ctx) : [], prisma.department.findMany({ where: { orgId: ctx.orgId }, orderBy: { name: "asc" } })]);
  const focus = data.rows.length === 1 ? data.rows[0] : null;
  return (
    <div className="space-y-6">
      <PageHeader title={data.canViewAll ? "Team performance" : "My performance"} description="Objective facts about delivered work — no scores, no rankings. Late work caused by dependencies, client decisions, management or scope changes is reported separately and not attributed to the person." />
      <FilterBar filters={[
        ...(data.canViewAll ? [{ name: "user", label: "Employee", options: members }, { name: "department", label: "Department", options: departments.map((d) => ({ value: d.id, label: d.name })) }] : []),
        { name: "project", label: "Project", options: projects },
        { name: "priority", label: "Priority", options: Object.entries(PRIORITIES).map(([value, label]) => ({ value, label })) },
        { name: "from", label: "From", type: "date" }, { name: "to", label: "To", type: "date" },
      ]} />
      {!focus && (
        <div className="overflow-hidden rounded-lg border bg-white">
          <Table>
            <THead><TR><TH>Person</TH><TH className="text-right">Assigned</TH><TH className="text-right">Completed</TH><TH className="text-right">On time</TH><TH className="text-right">Late</TH><TH className="text-right">Late (excused)</TH><TH className="text-right">Overdue</TH><TH className="text-right">Reopened</TH><TH className="text-right">Avg days</TH><TH className="text-right">Hours</TH><TH>Load</TH></TR></THead>
            <TBody>{data.rows.map((r) => (
              <TR key={r.userId}>
                <TD><Link href={`?user=${r.userId}`} className="flex items-center gap-2 font-medium hover:text-primary"><Avatar name={r.name} color={r.avatarColor} size={24} />{r.name}</Link><div className="pl-8 text-xs text-muted-foreground">{r.department || "No department"}</div></TD>
                {["assigned", "completed", "completedOnTime", "completedLate", "completedLateExcused", "overdue", "reopened"].map((k) => <TD key={k} className="text-right tabular-nums">{r.metrics[k]}</TD>)}
                <TD className="text-right tabular-nums">{r.metrics.avgCompletionDays ?? "—"}</TD>
                <TD className="text-right tabular-nums">{r.metrics.hoursLogged}</TD>
                <TD><WorkloadBadge pct={r.metrics.workloadPct} /></TD>
              </TR>
            ))}</TBody>
          </Table>
          {data.rows.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">No people match these filters.</p>}
        </div>
      )}
      {focus && (
        <>
          <div className="flex items-center gap-3"><Avatar name={focus.name} color={focus.avatarColor} size={40} /><div><div className="text-lg font-semibold">{focus.name}</div><div className="text-sm text-muted-foreground">{focus.department || "No department"} · capacity {focus.capacity}h/week</div></div><div className="ml-auto"><WorkloadBadge pct={focus.metrics.workloadPct} /></div></div>
          <MetricsGrid m={focus.metrics} />
          <Alert tone="blue">These figures describe work outcomes for discussion and support. They are not a rating and must not be used as the sole basis for employment decisions.</Alert>
          <Card>
            <CardHeader><CardTitle>Task-level detail ({focus.tasks.length})</CardTitle></CardHeader>
            <CardContent className="p-0">
              <Table>
                <THead><TR><TH>Task</TH><TH>Status</TH><TH>Original due</TH><TH>Due</TH><TH>Completed</TH><TH>Outcome</TH><TH>Delay context</TH></TR></THead>
                <TBody>{focus.tasks.map((t) => {
                  const late = t.category === "DONE" ? !completedOnTime(t) : isOverdue(t);
                  const excused = t.blockedByDependency || t.delays.some((d) => EXCUSED_DELAY_CATEGORIES.includes(d.category));
                  return (
                    <TR key={t.id}>
                      <TD><Link className="text-sm hover:text-primary" href={`/o/${ctx.org.slug}/tasks/${t.id}`}>{t.project.code}-{t.number} {t.title}</Link></TD>
                      <TD className="text-sm">{t.status.name}</TD>
                      <TD className="text-sm">{fmtDate(t.originalDueDate)}</TD>
                      <TD className="text-sm">{fmtDate(t.dueDate)}</TD>
                      <TD className="text-sm">{fmtDate(t.completedAt)}</TD>
                      <TD>{t.category === "CANCELLED" ? <Badge tone="slate">Cancelled</Badge> : !late ? (t.category === "DONE" ? <Badge tone="green">On time</Badge> : <Badge tone="slate">Open</Badge>) : excused ? <Badge tone="blue">Late — excused</Badge> : <Badge tone="amber">{t.category === "DONE" ? "Late" : "Overdue"}</Badge>}</TD>
                      <TD className="text-xs text-muted-foreground">{t.blockedByDependency && "Blocked by dependency. "}{t.delays.map((d) => `${DELAY_CATEGORIES[d.category]}: ${d.explanation}`).join(" · ")}</TD>
                    </TR>
                  );
                })}</TBody>
              </Table>
            </CardContent>
          </Card>
          {data.canViewAll && <Link href="?" className="text-sm text-primary hover:underline">← All people</Link>}
        </>
      )}
    </div>
  );
}
