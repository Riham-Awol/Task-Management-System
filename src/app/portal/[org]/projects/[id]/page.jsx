import { notFound } from "next/navigation";
import { portalCtx } from "@/lib/portal-context";
import { portalProject } from "@/server/portal";
import { NotFoundError } from "@/lib/errors";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Progress, PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { MilestoneBadge, ProjectStatusBadge } from "@/components/app/badges";
import { FileList } from "@/components/app/files";
import { CommentThread } from "@/components/app/comments";
import { ClientDecision } from "../../decision";
import { fmtDate, serialize } from "@/lib/utils";
import { StatusUpdateCard } from "@/components/projects/status-updates";
import { FeedbackCard } from "../../feedback";
import { myFeedback } from "@/server/client-feedback";
import { listClientRequests } from "@/server/client-requests";
import { PortalRequests } from "@/components/projects/client-requests";

const DEL_TONE = { PENDING: "slate", SUBMITTED: "amber", APPROVED: "green", REJECTED: "red" };
const DEL_LABEL = { PENDING: "In progress", SUBMITTED: "Awaiting your review", APPROVED: "Approved", REJECTED: "Changes requested" };

export default async function PortalProject({ params }) {
  const ctx = await portalCtx(params);
  const { id } = await params;
  let data;
  try { data = await portalProject(ctx, id); } catch (e) { if (e instanceof NotFoundError) notFound(); throw e; }
  const { project, progress, milestones, deliverables, documents, messages, updates } = data;
  const [mine, requests] = await Promise.all([myFeedback(ctx, id), listClientRequests(ctx, id)]);
  const slug = ctx.org.slug;
  return (
    <div className="space-y-6">
      <PageHeader title={project.name} description={`${project.code}${project.manager ? ` · Project manager: ${project.manager.name}` : ""}`} actions={<ProjectStatusBadge status={project.status} />} />
      <Card>
        <CardContent className="grid gap-4 p-5 sm:grid-cols-4">
          <div className="sm:col-span-2"><div className="mb-1 flex justify-between text-sm"><span className="font-medium">Overall progress</span><span className="tabular-nums">{progress.pct}%</span></div><Progress value={progress.pct} /><p className="mt-1 text-xs text-muted-foreground">{progress.done} of {progress.total} tasks complete</p></div>
          <div><div className="text-xs text-muted-foreground">Start</div><div className="font-medium">{fmtDate(project.startDate)}</div></div>
          <div><div className="text-xs text-muted-foreground">Target delivery</div><div className="font-medium">{fmtDate(project.deadline)}</div></div>
          {project.description && <p className="whitespace-pre-wrap text-sm text-slate-700 sm:col-span-4">{project.description}</p>}
        </CardContent>
      </Card>

      {updates.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Project updates</CardTitle><CardDescription>Status updates your project team has shared with you.</CardDescription></CardHeader>
          <CardContent><ol className="space-y-3">{serialize(updates).map((u, i) => <li key={u.id}><StatusUpdateCard u={u} compact={i > 0} /></li>)}</ol></CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle>Your requests</CardTitle><CardDescription>Ask for a change, ask a question or report a problem. The team replies here.</CardDescription></CardHeader>
        <CardContent><PortalRequests requests={serialize(requests)} orgSlug={slug} projectId={project.id} /></CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>How are we doing?</CardTitle><CardDescription>Rate this project so far. It helps the team know what to keep doing and what to change.</CardDescription></CardHeader>
        <CardContent><FeedbackCard projectId={project.id} orgSlug={slug} mine={mine ? serialize(mine) : null} /></CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Milestones</CardTitle><CardDescription>Milestones awaiting your approval can be approved or sent back with feedback.</CardDescription></CardHeader>
          <CardContent>
            {milestones.length === 0 ? <p className="text-sm text-muted-foreground">No milestones shared yet.</p> : (
              <ul className="space-y-4">{milestones.map((m) => (
                <li key={m.id} className="rounded-lg border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{m.title}</span><MilestoneBadge status={m.approvalStatus} /></div>
                  {m.description && <p className="mt-1 text-sm text-slate-600">{m.description}</p>}
                  <div className="mt-2 flex items-center gap-3 text-xs text-muted-foreground"><span className="w-28">Due {fmtDate(m.deadline)}</span><Progress value={m.progress} className="flex-1" /><span className="tabular-nums">{m.progress}%</span></div>
                  {m.approvalStatus === "AWAITING_CLIENT" && <div className="mt-3"><ClientDecision kind="milestone" id={m.id} title={m.title} orgSlug={slug} /></div>}
                  {m.approvedAt && <p className="mt-1 text-xs text-emerald-700">Approved {fmtDate(m.approvedAt)}</p>}
                </li>
              ))}</ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Deliverables</CardTitle></CardHeader>
          <CardContent>
            {deliverables.length === 0 ? <p className="text-sm text-muted-foreground">No deliverables shared yet.</p> : (
              <ul className="space-y-4">{deliverables.map((d) => (
                <li key={d.id} className="rounded-lg border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{d.title}</span><Badge tone={DEL_TONE[d.status]}>{DEL_LABEL[d.status]}</Badge></div>
                  <div className="text-xs text-muted-foreground">{d.milestone ? `Milestone: ${d.milestone.title} · ` : ""}{d.submittedAt ? `Submitted ${fmtDate(d.submittedAt)}` : "Not submitted yet"}</div>
                  {d.description && <p className="mt-1 text-sm text-slate-600">{d.description}</p>}
                  {d.feedback && <p className="mt-2 rounded bg-slate-50 p-2 text-xs"><span className="font-medium">Your feedback:</span> {d.feedback}</p>}
                  {d.attachments.length > 0 && <div className="mt-2"><FileList files={serialize(d.attachments)} orgSlug={slug} /></div>}
                  {d.status === "SUBMITTED" && <div className="mt-3"><ClientDecision kind="deliverable" id={d.id} title={d.title} orgSlug={slug} /></div>}
                </li>
              ))}</ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Shared documents</CardTitle></CardHeader>
          <CardContent><FileList files={serialize(documents)} orgSlug={slug} empty="No documents have been shared with you yet." /></CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Messages</CardTitle><CardDescription>Messages go to your project manager and the project team.</CardDescription></CardHeader>
          <CardContent><CommentThread comments={serialize(messages)} target={{ projectId: project.id }} orgSlug={slug} currentUserId={ctx.userId} isClient placeholder="Write a message to the project team…" /></CardContent>
        </Card>
      </div>
    </div>
  );
}
