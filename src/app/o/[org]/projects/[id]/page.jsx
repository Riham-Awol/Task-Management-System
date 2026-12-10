import Link from "next/link";
import { pageCtx, loadProject } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { projectsOverview } from "@/server/analytics";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Progress, Avatar, Stat } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { HealthBadge, MilestoneBadge } from "@/components/app/badges";
import { AuditList } from "@/components/app/audit-list";
import { formatCustomValue } from "@/lib/custom-fields";
import { money, fmtDate } from "@/lib/utils";
import { daysUntil } from "@/lib/calc/tasks";
import { StatusUpdateCard } from "@/components/projects/status-updates";
import { canPostStatusUpdate, daysSinceUpdate, STALE_AFTER_DAYS } from "@/server/status-updates";
import { serialize } from "@/lib/utils";
import { feedbackSummary } from "@/server/client-feedback";
import { ClientSatisfaction } from "@/components/projects/client-feedback";

const SEV = { critical: "border-red-200 bg-red-50 text-red-800", warning: "border-amber-200 bg-amber-50 text-amber-900", info: "border-slate-200 bg-slate-50 text-slate-700" };

export default async function ProjectOverview({ params }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  const p = await loadProject(ctx, id);
  const [[ov], milestones, activity, defs, latestUpdate] = await Promise.all([
    projectsOverview(ctx, { projectId: p.id, includeArchived: true }),
    prisma.milestone.findMany({ where: { projectId: p.id }, orderBy: { deadline: { sort: "asc", nulls: "last" } } }),
    prisma.auditLog.findMany({ where: { orgId: ctx.orgId, projectId: p.id }, orderBy: { seq: "desc" }, take: 8, include: { actor: { select: { name: true, avatarColor: true } } } }),
    prisma.customFieldDefinition.findMany({ where: { orgId: ctx.orgId, entity: "PROJECT" }, orderBy: { order: "asc" } }),
    prisma.projectStatusUpdate.findFirst({ where: { projectId: p.id }, orderBy: { createdAt: "desc" }, include: { author: { select: { name: true, avatarColor: true } } } }),
  ]);
  const canPost = canPostStatusUpdate(ctx, p);
  const satisfaction = p.clientId ? await feedbackSummary(ctx, p) : null;
  const stale = daysSinceUpdate(latestUpdate);
  const base = `/o/${ctx.org.slug}/projects/${p.id}`;
  const left = daysUntil(p.deadline);
  const f = ov.fin;
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Progress" value={`${ov.progress}%`} hint={`${ov.counts.done}/${ov.counts.total} tasks done`} />
          <Stat label="Open tasks" value={ov.counts.open} hint={`${ov.counts.unassigned} unassigned`} href={`${base}/tasks`} />
          <Stat label="Overdue tasks" value={ov.counts.overdue} tone={ov.counts.overdue ? "red" : undefined} href={`${base}/tasks?due=overdue`} />
          <Stat label="Deadline" value={left === null ? "—" : left < 0 ? `${-left}d late` : `${left}d left`} hint={fmtDate(p.deadline)} tone={left !== null && left < 0 && !["COMPLETED", "DELIVERED", "CANCELLED"].includes(p.status) ? "red" : undefined} />
        </div>
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Latest status update</CardTitle>
            <Link href={`${base}/updates`} className="text-xs text-primary hover:underline">{latestUpdate ? "All updates" : canPost ? "Post an update" : "Updates"}</Link>
          </CardHeader>
          <CardContent>
            {latestUpdate ? <StatusUpdateCard u={serialize(latestUpdate)} compact actions={null} /> : <p className="text-sm text-muted-foreground">No status update has been posted for this project yet.</p>}
            {canPost && latestUpdate && stale >= STALE_AFTER_DAYS && !["COMPLETED", "DELIVERED", "CANCELLED"].includes(p.status) && <p className="mt-2 text-xs text-amber-700">Last update was {stale} days ago. <Link href={`${base}/updates`} className="font-medium underline">Post a new one</Link></p>}
          </CardContent>
        </Card>
        {satisfaction && (
          <Card>
            <CardHeader><CardTitle>Client satisfaction</CardTitle></CardHeader>
            <CardContent><ClientSatisfaction summary={serialize(satisfaction)} portalEnabled={p.clientPortalEnabled} /></CardContent>
          </Card>
        )}
        <Card>
          <CardHeader className="flex-row items-center justify-between"><CardTitle>Health</CardTitle><HealthBadge health={ov.health} /></CardHeader>
          <CardContent className="space-y-2">
            <Progress value={ov.progress} />
            <ul className="space-y-1.5 pt-2">{ov.healthReasons.map((r, i) => <li key={i} className={`rounded-md border px-3 py-1.5 text-sm ${SEV[r.severity] || SEV.info}`}>{r.message}</li>)}</ul>
          </CardContent>
        </Card>
        {f && (
          <Card>
            <CardHeader className="flex-row items-center justify-between"><CardTitle>Financial summary ({p.currency})</CardTitle><Link href={`${base}/finance`} className="text-xs text-primary hover:underline">Details</Link></CardHeader>
            <CardContent className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
              {[["Contract value", f.contractValue], ["Invoiced", f.totalInvoiced], ["Collected", f.collected], ["Outstanding", f.outstanding], ["Budget", f.budget], ["Actual cost", f.actualCost], ["Remaining budget", f.remainingBudget], ["Actual profit", f.actualProfit]].map(([l, v]) => (
                <div key={l}><div className="text-xs text-muted-foreground">{l}</div><div className={`font-semibold tabular-nums ${v < 0 ? "text-red-600" : ""}`}>{money(v, p.currency)}</div></div>
              ))}
              <div className="col-span-2 sm:col-span-4">
                <div className="mb-1 flex justify-between text-xs text-muted-foreground"><span>Budget used</span><span>{f.budgetUtilization === null ? "No budget set" : `${f.budgetUtilization}%`}</span></div>
                <Progress value={f.budgetUtilization || 0} tone={f.budgetUtilization > 100 ? "red" : f.budgetUtilization > 75 ? "amber" : "green"} />
              </div>
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader><CardTitle>About this project</CardTitle></CardHeader>
          <CardContent className="space-y-4 text-sm">
            {p.description ? <p className="whitespace-pre-wrap text-slate-700">{p.description}</p> : <p className="text-muted-foreground">No description.</p>}
            {p.techStack.length > 0 && <div className="flex flex-wrap gap-1.5">{p.techStack.map((t) => <Badge key={t} tone="blue">{t}</Badge>)}</div>}
            {p.documentation && <div><h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Documentation</h4><pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-md bg-slate-50 p-3 font-sans text-sm">{p.documentation}</pre></div>}
            {defs.length > 0 && (
              <dl className="grid grid-cols-2 gap-3 border-t pt-3">{defs.map((d) => <div key={d.id}><dt className="text-xs text-muted-foreground">{d.label}</dt><dd>{formatCustomValue(d, p.customFields?.[d.key])}</dd></div>)}</dl>
            )}
          </CardContent>
        </Card>
      </div>
      <div className="space-y-6">
        <Card>
          <CardHeader><CardTitle>Key details</CardTitle></CardHeader>
          <CardContent>
            <dl className="space-y-2.5 text-sm">
              {[["Client", p.client?.name || "Internal"], ["Project manager", p.manager?.name || "Unassigned"], ["Start date", fmtDate(p.startDate)], ["Deadline", fmtDate(p.deadline)], ["Created", fmtDate(p.createdAt)], ["Last activity", fmtDate(p.lastActivityAt)]].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3"><dt className="text-muted-foreground">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
              ))}
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between"><CardTitle>Milestones</CardTitle><Link href={`${base}/milestones`} className="text-xs text-primary hover:underline">All</Link></CardHeader>
          <CardContent>
            {milestones.length === 0 ? <p className="text-sm text-muted-foreground">No milestones yet.</p> : (
              <ul className="space-y-2.5">{milestones.slice(0, 6).map((m) => <li key={m.id} className="flex items-center justify-between gap-2 text-sm"><span className="truncate">{m.title}</span><span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">{fmtDate(m.deadline)}<MilestoneBadge status={m.approvalStatus} /></span></li>)}</ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Team</CardTitle></CardHeader>
          <CardContent><ul className="space-y-2">{p.members.map((m) => <li key={m.userId} className="flex items-center gap-2 text-sm"><Avatar name={m.user.name} color={m.user.avatarColor} size={24} />{m.user.name}{m.userId === p.managerId && <Badge tone="indigo">PM</Badge>}</li>)}</ul></CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between"><CardTitle>Recent activity</CardTitle><Link href={`${base}/activity`} className="text-xs text-primary hover:underline">All</Link></CardHeader>
          <CardContent><AuditList entries={activity} /></CardContent>
        </Card>
      </div>
    </div>
  );
}
