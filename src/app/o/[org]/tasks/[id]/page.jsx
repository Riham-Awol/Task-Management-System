import Link from "next/link";
import { CalendarOff } from "lucide-react";
import { listTimeOff } from "@/server/time-off";
import { awayOn } from "@/lib/calc/availability";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { pageCtx, memberOptions } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm, taskScope } from "@/lib/context";
import { taskAccountability } from "@/server/analytics";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Avatar } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { PriorityBadge, TaskStatusBadge } from "@/components/app/badges";
import { CommentThread } from "@/components/app/comments";
import { FileList, UploadButton } from "@/components/app/files";
import { TaskActions, Checklist, Dependencies, HistoryList } from "./client";
import { ApplyChecklistTemplate } from "@/components/tasks/checklist-templates";
import { listChecklistTemplates } from "@/server/checklist-templates";
import { formatCustomValue } from "@/lib/custom-fields";
import { fmtDate, fmtDateTime, fmtMinutes, serialize } from "@/lib/utils";
import { DELAY_CATEGORIES, EXCUSED_DELAY_CATEGORIES } from "@/lib/constants";
import { isOverdue, daysOverdue } from "@/lib/calc/tasks";

export async function generateMetadata({ params }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  const t = await prisma.task.findFirst({ where: taskScope(ctx, { id }), select: { title: true } });
  return { title: t?.title || "Task" };
}

export default async function TaskPage({ params }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  const task = await prisma.task.findFirst({
    where: taskScope(ctx, { id }),
    include: {
      project: { select: { id: true, name: true, code: true, managerId: true, archivedAt: true } },
      status: true, milestone: { select: { id: true, title: true } }, department: true,
      parent: { select: { id: true, title: true, number: true } },
      subtasks: { where: { archivedAt: null }, include: { status: true, assignees: { include: { user: { select: { id: true, name: true, avatarColor: true } } } } }, orderBy: { number: "asc" } },
      assignees: { include: { user: { select: { id: true, name: true, avatarColor: true } } }, orderBy: { assignedAt: "asc" } },
      dependencies: { include: { dependsOn: { select: { id: true, title: true, number: true, status: true } } } },
      dependents: { include: { task: { select: { id: true, title: true, number: true, status: true } } } },
      checklist: { orderBy: { order: "asc" } },
      comments: { include: { author: { select: { id: true, name: true, avatarColor: true } } }, orderBy: { createdAt: "asc" } },
      attachments: { include: { uploadedBy: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
      timeEntries: { where: { endedAt: { not: null } }, include: { user: { select: { name: true } } }, orderBy: { startedAt: "desc" } },
    },
  });
  if (!task) notFound();
  const [acc, statuses, members, siblings, defs, running] = await Promise.all([
    taskAccountability(ctx, task.id),
    prisma.taskStatus.findMany({ where: { orgId: ctx.orgId }, orderBy: { order: "asc" } }),
    memberOptions(ctx),
    prisma.task.findMany({ where: { projectId: task.projectId, archivedAt: null, id: { not: task.id } }, select: { id: true, title: true, number: true }, orderBy: { number: "asc" } }),
    prisma.customFieldDefinition.findMany({ where: { orgId: ctx.orgId, entity: "TASK" }, orderBy: { order: "asc" } }),
    prisma.timeEntry.findFirst({ where: { orgId: ctx.orgId, userId: ctx.userId, endedAt: null, isManual: false } }),
  ]);
  const isAssignee = task.assignees.some((a) => a.userId === ctx.userId);
  const isPM = task.project.managerId === ctx.userId;
  const perms = {
    edit: hasPerm(ctx, "task.edit") || isAssignee || isPM,
    assign: hasPerm(ctx, "task.assign") || isPM,
    review: (hasPerm(ctx, "task.review") || isPM) && task.reviewStatus === "PENDING" && (task.completedById !== ctx.userId || hasPerm(ctx, "task.review")),
    archive: hasPerm(ctx, "task.delete") || isPM,
    delete: hasPerm(ctx, "task.delete"),
    moderate: hasPerm(ctx, "communication.manage"),
    createSub: hasPerm(ctx, "task.create"),
  };
  const overdue = isOverdue({ dueDate: task.dueDate, category: task.status.category });
  // Assignees who have time off (or an org holiday) on the due date. Only names and dates are shown.
  const openTask = !["DONE", "CANCELLED"].includes(task.status.category);
  const awayEntries = openTask && task.dueDate && task.assignees.length ? await listTimeOff(ctx, { from: task.dueDate, to: task.dueDate }) : [];
  const awayOnDue = task.assignees.filter((a) => awayOn(awayEntries, a.userId, task.dueDate)).map((a) => a.user.name);
  const loggedMin = task.timeEntries.reduce((a, e) => a + e.minutes, 0);
  const base = `/o/${ctx.org.slug}`;
  const s = serialize(task);
  return (
    <div className="space-y-6">
      <div>
        <Link href={`${base}/projects/${task.project.id}/tasks`} className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ChevronLeft className="size-3" /> {task.project.name}</Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-mono text-muted-foreground">{task.project.code}-{task.number}{task.parent && <> · subtask of <Link className="hover:text-primary" href={`${base}/tasks/${task.parent.id}`}>{task.project.code}-{task.parent.number} {task.parent.title}</Link></>}</div>
            <h1 className="mt-1 text-xl font-semibold tracking-tight">{task.title}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2"><TaskStatusBadge status={task.status} /><PriorityBadge priority={task.priority} />{overdue && <Badge tone="red">{daysOverdue({ dueDate: task.dueDate, category: task.status.category })}d overdue</Badge>}{task.reviewStatus === "PENDING" && <Badge tone="amber">Awaiting review</Badge>}{task.reviewStatus === "REJECTED" && <Badge tone="red">Changes requested</Badge>}{task.recurrence && <Badge tone="purple">Repeats {String(task.recurrence.frequency).toLowerCase()}</Badge>}{task.archivedAt && <Badge tone="slate">Archived</Badge>}{task.labels.map((l) => <Badge key={l} tone="blue">{l}</Badge>)}</div>
            {awayOnDue.length > 0 && <p role="status" className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs text-amber-900"><CalendarOff className="size-3.5" />{awayOnDue.join(", ")} {awayOnDue.length > 1 ? "are" : "is"} away on the due date ({fmtDate(task.dueDate)}). Consider reassigning or moving the date.</p>}
          </div>
        </div>
      </div>

      <TaskActions orgSlug={ctx.org.slug} task={s} statuses={serialize(statuses)} members={members} perms={perms} running={running?.taskId === task.id} opts={serialize({ projects: [{ value: task.project.id, label: task.project.name }], members, statuses, milestones: [], departments: [], customFields: defs })} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader><CardTitle>Description</CardTitle></CardHeader>
            <CardContent>{task.description ? <p className="whitespace-pre-wrap text-sm text-slate-800">{task.description}</p> : <p className="text-sm text-muted-foreground">No description.</p>}</CardContent>
          </Card>
          {task.completedAt && (
            <Card className="border-emerald-200">
              <CardHeader><CardTitle>Completion record</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p>Completed by <b>{acc.users[task.completedById] || "—"}</b> on {fmtDateTime(task.completedAt)}{task.originalDueDate && <> · original deadline {fmtDate(task.originalDueDate)}</>}</p>
                {task.completionNotes && <p className="whitespace-pre-wrap rounded-md bg-slate-50 p-3">{task.completionNotes}</p>}
                {task.reviewStatus !== "NONE" && <p>Review: <b>{task.reviewStatus.toLowerCase()}</b>{task.reviewerId && <> by {acc.users[task.reviewerId]}</>}{task.reviewedAt && <> on {fmtDateTime(task.reviewedAt)}</>}{task.reviewFeedback && <> — “{task.reviewFeedback}”</>}</p>}
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader className="flex-row items-center justify-between"><CardTitle>Subtasks ({task.subtasks.length})</CardTitle></CardHeader>
            <CardContent>
              {task.subtasks.length === 0 ? <p className="text-sm text-muted-foreground">No subtasks.</p> : (
                <ul className="divide-y rounded-md border">{task.subtasks.map((st) => <li key={st.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm"><Link className="hover:text-primary" href={`${base}/tasks/${st.id}`}>{task.project.code}-{st.number} {st.title}</Link><TaskStatusBadge status={st.status} /></li>)}</ul>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2"><CardTitle>Checklist</CardTitle>{perms.edit && !ctx.isClient && <ApplyChecklistTemplate orgSlug={ctx.org.slug} taskId={task.id} templates={serialize(await listChecklistTemplates(ctx))} />}</CardHeader>
            <CardContent><Checklist orgSlug={ctx.org.slug} taskId={task.id} items={serialize(task.checklist)} canEdit={perms.edit} /></CardContent>
          </Card>
          <Card>
            <CardHeader className="flex-row items-center justify-between"><CardTitle>Attachments & evidence</CardTitle>{perms.edit && <span className="flex gap-2"><UploadButton orgSlug={ctx.org.slug} target={{ taskId: task.id }} category="EVIDENCE" label="Add evidence" /><UploadButton orgSlug={ctx.org.slug} target={{ taskId: task.id }} label="Attach" /></span>}</CardHeader>
            <CardContent><FileList files={serialize(task.attachments)} orgSlug={ctx.org.slug} canManage={perms.edit} empty="No files. Attach screenshots, links or documents as completion evidence." /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Comments</CardTitle></CardHeader>
            <CardContent><CommentThread comments={serialize(task.comments)} target={{ taskId: task.id }} orgSlug={ctx.org.slug} currentUserId={ctx.userId} canModerate={perms.moderate} /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Accountability history</CardTitle></CardHeader>
            <CardContent><HistoryList history={serialize(acc.task.history)} users={acc.users} /></CardContent>
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Details</CardTitle></CardHeader>
            <CardContent>
              <dl className="space-y-2.5 text-sm">
                <Row k="Assignees">{task.assignees.length ? <div className="flex flex-col items-end gap-1">{task.assignees.map((a) => <span key={a.userId} className="flex items-center gap-1.5"><Avatar name={a.user.name} color={a.user.avatarColor} size={20} />{a.user.name}</span>)}</div> : <span className="text-amber-700">Unassigned</span>}</Row>
                <Row k="Start date">{fmtDate(task.startDate)}</Row>
                <Row k="Due date"><span className={overdue ? "font-medium text-red-600" : ""}>{fmtDate(task.dueDate)}</span></Row>
                <Row k="Original deadline">{fmtDate(task.originalDueDate)}</Row>
                <Row k="Estimated">{task.estimatedHours ? `${task.estimatedHours} h` : "—"}</Row>
                <Row k="Logged">{fmtMinutes(loggedMin)}</Row>
                <Row k="Milestone">{task.milestone ? <Link className="hover:text-primary" href={`${base}/projects/${task.project.id}/milestones`}>{task.milestone.title}</Link> : "—"}</Row>
                <Row k="Department">{task.department?.name || "—"}</Row>
                <Row k="Reopened">{task.reopenCount}×</Row>
                <Row k="Created">{fmtDate(task.createdAt)}</Row>
                {defs.map((d) => <Row key={d.id} k={d.label}>{formatCustomValue(d, task.customFields?.[d.key])}</Row>)}
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Dependencies</CardTitle></CardHeader>
            <CardContent><Dependencies orgSlug={ctx.org.slug} task={s} candidates={siblings.map((x) => ({ value: x.id, label: `${task.project.code}-${x.number} ${x.title}` }))} canEdit={perms.edit} base={base} code={task.project.code} /></CardContent>
          </Card>
          {acc.task.delays.length > 0 && (
            <Card>
              <CardHeader><CardTitle>Delay explanations</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {acc.task.delays.map((d) => (
                  <div key={d.id} className="text-sm">
                    <div className="flex flex-wrap items-center gap-1.5"><Badge tone={EXCUSED_DELAY_CATEGORIES.includes(d.category) ? "blue" : "amber"}>{DELAY_CATEGORIES[d.category]}</Badge>{EXCUSED_DELAY_CATEGORIES.includes(d.category) && <span className="text-[11px] text-muted-foreground">Not attributed to the assignee</span>}</div>
                    <p className="mt-1 text-slate-700">{d.explanation}</p>
                    <p className="text-xs text-muted-foreground">{acc.users[d.userId]} · {fmtDateTime(d.createdAt)}{d.requestedDueDate && ` · requested new date ${fmtDate(d.requestedDueDate)}`}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader><CardTitle>Time log</CardTitle></CardHeader>
            <CardContent>
              {task.timeEntries.length === 0 ? <p className="text-sm text-muted-foreground">No time logged.</p> : (
                <ul className="space-y-1.5 text-sm">{task.timeEntries.slice(0, 15).map((e) => <li key={e.id} className="flex justify-between gap-2"><span className="truncate">{e.user.name}{e.description ? ` · ${e.description}` : ""}</span><span className="shrink-0 tabular-nums text-muted-foreground">{fmtMinutes(e.minutes)} · {fmtDate(e.startedAt)}</span></li>)}</ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Row({ k, children }) {
  return <div className="flex justify-between gap-3"><dt className="shrink-0 text-muted-foreground">{k}</dt><dd className="text-right">{children}</dd></div>;
}
