import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { pageCtx, projectOptions, memberOptions } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm, projectScope } from "@/lib/context";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/input";
import { ActionButton } from "@/components/app/confirm";
import { MeetingDialog, DecisionDialog, ActionItemDialog } from "../../client";
import { toggleActionItemAction } from "@/server/actions/work";
import { fmtDate, fmtDateTime, serialize } from "@/lib/utils";

export default async function MeetingPage({ params }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  const m = await prisma.meeting.findFirst({ where: { id, orgId: ctx.orgId, OR: [{ projectId: null }, { project: projectScope(ctx) }] }, include: { project: { select: { id: true, name: true } }, actionItems: { orderBy: { id: "asc" } }, decisions: { orderBy: { decidedAt: "desc" } } } });
  if (!m) notFound();
  const [projects, members, users] = await Promise.all([projectOptions(ctx), memberOptions(ctx), prisma.user.findMany({ where: { id: { in: [...m.attendeeIds, ...m.actionItems.map((a) => a.assigneeId).filter(Boolean)] } }, select: { id: true, name: true } })]);
  const name = (uid) => users.find((u) => u.id === uid)?.name || "—";
  const manage = hasPerm(ctx, "communication.manage");
  return (
    <div className="space-y-6">
      <div>
        <Link href={`/o/${ctx.org.slug}/communication?tab=meetings`} className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ChevronLeft className="size-3" />Meetings</Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h1 className="text-xl font-semibold">{m.title}</h1><p className="text-sm text-muted-foreground">{fmtDateTime(m.date)} · {m.project ? <Link className="hover:text-primary" href={`/o/${ctx.org.slug}/projects/${m.project.id}`}>{m.project.name}</Link> : "Company-wide"}</p></div>
          {manage && <MeetingDialog orgSlug={ctx.org.slug} projects={projects} members={members} meeting={serialize(m)} />}
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardHeader><CardTitle>Notes</CardTitle></CardHeader><CardContent>{m.notes ? <p className="whitespace-pre-wrap text-sm">{m.notes}</p> : <p className="text-sm text-muted-foreground">No notes recorded.</p>}</CardContent></Card>
        <Card><CardHeader><CardTitle>Attendees ({m.attendeeIds.length})</CardTitle></CardHeader><CardContent><ul className="space-y-1 text-sm">{m.attendeeIds.map((a) => <li key={a}>{name(a)}</li>)}</ul></CardContent></Card>
      </div>
      <Card>
        <CardHeader className="flex-row items-center justify-between"><CardTitle>Action items</CardTitle>{manage && <ActionItemDialog orgSlug={ctx.org.slug} meetingId={m.id} members={members} hasProject={!!m.projectId} />}</CardHeader>
        <CardContent>
          {m.actionItems.length === 0 ? <p className="text-sm text-muted-foreground">No action items.</p> : (
            <ul className="space-y-2">{m.actionItems.map((a) => (
              <li key={a.id} className="flex items-center gap-3 text-sm">
                {(a.assigneeId === ctx.userId || manage) ? <ActionButton variant="ghost" size="icon" action={toggleActionItemAction} orgSlug={ctx.org.slug} input={a.id} aria-label="Toggle done"><Checkbox checked={a.done} readOnly /></ActionButton> : <Checkbox checked={a.done} disabled />}
                <span className={a.done ? "text-muted-foreground line-through" : ""}>{a.text}</span>
                <span className="ml-auto text-xs text-muted-foreground">{a.assigneeId ? name(a.assigneeId) : "Unassigned"}{a.dueDate && ` · due ${fmtDate(a.dueDate)}`}{a.taskId && <> · <Link className="text-primary hover:underline" href={`/o/${ctx.org.slug}/tasks/${a.taskId}`}>task</Link></>}</span>
              </li>
            ))}</ul>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex-row items-center justify-between"><CardTitle>Decisions</CardTitle>{manage && <DecisionDialog orgSlug={ctx.org.slug} meetingId={m.id} projectId={m.projectId} />}</CardHeader>
        <CardContent>{m.decisions.length === 0 ? <p className="text-sm text-muted-foreground">No decisions recorded.</p> : m.decisions.map((d) => <div key={d.id} className="mb-3 text-sm"><div className="font-medium">{d.title}</div>{d.description && <p className="text-slate-600">{d.description}</p>}{d.rationale && <p className="text-xs text-muted-foreground">Rationale: {d.rationale}</p>}</div>)}</CardContent>
      </Card>
    </div>
  );
}
