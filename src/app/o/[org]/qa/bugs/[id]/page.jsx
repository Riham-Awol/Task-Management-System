import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { pageCtx, memberOptions } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm, projectScope } from "@/lib/context";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { BugStatusBadge, SeverityBadge, PriorityBadge } from "@/components/app/badges";
import { CommentThread } from "@/components/app/comments";
import { FileList, UploadButton } from "@/components/app/files";
import { BugActions } from "./actions";
import { fmtDateTime, serialize } from "@/lib/utils";

export default async function BugPage({ params }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  const bug = await prisma.bug.findFirst({
    where: { id, orgId: ctx.orgId, project: projectScope(ctx) },
    include: { project: { select: { id: true, name: true, code: true } }, task: { select: { id: true, title: true, number: true } }, release: { select: { version: true } }, comments: { include: { author: { select: { id: true, name: true, avatarColor: true } } }, orderBy: { createdAt: "asc" } }, attachments: { include: { uploadedBy: { select: { name: true } } } }, executions: { include: { testCase: { select: { title: true } } } } },
  });
  if (!bug) notFound();
  const [members, people] = await Promise.all([memberOptions(ctx), prisma.user.findMany({ where: { id: { in: [bug.reporterId, bug.assigneeId].filter(Boolean) } }, select: { id: true, name: true } })]);
  const name = (uid) => people.find((p) => p.id === uid)?.name || "—";
  const qa = hasPerm(ctx, "qa.manage");
  const canWork = qa || bug.assigneeId === ctx.userId;
  const s = (label, v) => v && <div><h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{label}</h4><p className="whitespace-pre-wrap text-sm">{v}</p></div>;
  return (
    <div className="space-y-6">
      <div>
        <Link href={`/o/${ctx.org.slug}/projects/${bug.project.id}/qa`} className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ChevronLeft className="size-3" />{bug.project.name} · QA</Link>
        <div className="font-mono text-xs text-muted-foreground">BUG-{bug.number}</div>
        <h1 className="text-xl font-semibold">{bug.title}</h1>
        <div className="mt-2 flex flex-wrap gap-2"><BugStatusBadge status={bug.status} /><SeverityBadge severity={bug.severity} /><PriorityBadge priority={bug.priority} /></div>
      </div>
      <BugActions orgSlug={ctx.org.slug} bug={serialize(bug)} members={members} qa={qa} canWork={canWork} canEdit={qa || bug.reporterId === ctx.userId} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card><CardContent className="space-y-4 pt-5">{s("Steps to reproduce", bug.stepsToReproduce)}{s("Expected result", bug.expectedResult)}{s("Actual result", bug.actualResult)}{s("Details", bug.description)}{!bug.stepsToReproduce && !bug.description && <p className="text-sm text-muted-foreground">No details provided.</p>}</CardContent></Card>
          <Card><CardHeader className="flex-row items-center justify-between"><CardTitle>Attachments</CardTitle><UploadButton orgSlug={ctx.org.slug} target={{ bugId: bug.id }} label="Attach" /></CardHeader><CardContent><FileList files={serialize(bug.attachments)} orgSlug={ctx.org.slug} canManage={qa} /></CardContent></Card>
          <Card><CardHeader><CardTitle>Discussion</CardTitle></CardHeader><CardContent><CommentThread comments={serialize(bug.comments)} target={{ bugId: bug.id }} orgSlug={ctx.org.slug} currentUserId={ctx.userId} canModerate={hasPerm(ctx, "communication.manage")} /></CardContent></Card>
        </div>
        <Card className="h-fit">
          <CardHeader><CardTitle>Details</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {[["Reporter", name(bug.reporterId)], ["Assignee", bug.assigneeId ? name(bug.assigneeId) : "Unassigned"], ["Environment", bug.environment || "—"], ["Release", bug.release?.version || "—"], ["Reported", fmtDateTime(bug.createdAt)], ["Closed", bug.closedAt ? fmtDateTime(bug.closedAt) : "—"]].map(([k, v]) => <div key={k} className="flex justify-between gap-2"><span className="text-muted-foreground">{k}</span><span className="text-right">{v}</span></div>)}
            {bug.task && <div className="flex justify-between gap-2"><span className="text-muted-foreground">Task</span><Link className="hover:text-primary" href={`/o/${ctx.org.slug}/tasks/${bug.task.id}`}>{bug.project.code}-{bug.task.number}</Link></div>}
            {bug.executions.length > 0 && <div className="border-t pt-2"><div className="text-xs text-muted-foreground">Found by test runs</div>{bug.executions.map((e) => <div key={e.id}>{e.testCase.title} · {e.result.toLowerCase()}</div>)}</div>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
