"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, UserPlus, CheckCircle2, RotateCcw, CalendarClock, AlertCircle, Play, Square, Clock, Plus, Archive, Trash2, ThumbsUp, ThumbsDown, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Checkbox } from "@/components/ui/input";
import { FormDialog } from "@/components/forms/entity-form";
import { ConfirmAction, ActionButton } from "@/components/app/confirm";
import { TaskFormDialog } from "@/components/tasks/task-form";
import { TaskStatusBadge } from "@/components/app/badges";
import { useAction } from "@/components/app/use-action";
import * as A from "@/server/actions/tasks";
import * as v from "@/lib/validation";
import { DELAY_CATEGORIES, EXCUSED_DELAY_CATEGORIES } from "@/lib/constants";
import { fmtDate, fmtDateTime, cn } from "@/lib/utils";

export function TaskActions({ orgSlug, task, statuses, members, perms, running, opts }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const done = task.status.category === "DONE";
  const open = !["DONE", "CANCELLED"].includes(task.status.category);
  const nowLocal = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-white p-2 shadow-xs">
      {perms.edit && !done && (
        <NativeSelect className="h-8 w-44" value={task.statusId} disabled={pending} onChange={(e) => run(A.changeStatusAction, orgSlug, { taskId: task.id, statusId: e.target.value }, { success: "Status updated" })} aria-label="Status">
          {statuses.filter((s) => s.category !== "DONE").map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </NativeSelect>
      )}
      {perms.edit && open && (
        <FormDialog trigger={<Button size="sm"><CheckCircle2 /> Complete</Button>} title="Complete task" description="Describe what was delivered. Attach evidence from the Attachments section. If review is required, the task goes to a reviewer first." orgSlug={orgSlug} schema={v.completeTaskSchema} action={A.completeTaskAction} successMessage="Task completed"
          fields={[{ name: "completionNotes", label: "Completion notes / evidence", type: "textarea", rows: 4, placeholder: "What was done, links to PRs, deployed URL…" }, { name: "actualMinutes", label: "Log additional time (minutes)", type: "number", min: 0 }]}
          defaultValues={{ taskId: task.id }} transform={(d) => ({ ...d, taskId: task.id })} />
      )}
      {perms.review && (
        <>
          <ConfirmAction trigger={<Button size="sm" variant="outline" className="text-emerald-700"><ThumbsUp /> Approve</Button>} title="Approve completed work?" reason="optional" reasonLabel="Feedback" action={A.reviewTaskAction} orgSlug={orgSlug} buildInput={(r) => ({ taskId: task.id, decision: "APPROVED", feedback: r })} success="Work approved" />
          <ConfirmAction trigger={<Button size="sm" variant="outline" className="text-red-700"><ThumbsDown /> Request changes</Button>} title="Request changes" description="The task is reopened and the assignees are notified." reason="required" reasonLabel="What needs to change?" destructive action={A.reviewTaskAction} orgSlug={orgSlug} buildInput={(r) => ({ taskId: task.id, decision: "REJECTED", feedback: r })} success="Changes requested" />
        </>
      )}
      {perms.edit && done && (
        <ConfirmAction trigger={<Button size="sm" variant="outline"><RotateCcw /> Reopen</Button>} title="Reopen task" description="Reopening is recorded in the accountability history." reason="required" reasonLabel="Reason for reopening" action={A.reopenTaskAction} orgSlug={orgSlug} buildInput={(r) => ({ taskId: task.id, reason: r })} success="Task reopened" />
      )}
      {perms.assign && open && (
        <FormDialog trigger={<Button size="sm" variant="outline"><UserPlus /> Reassign</Button>} title="Assign / reassign" description="Previous and new assignees, reason and date are kept in the append-only history." orgSlug={orgSlug} schema={v.reassignSchema} action={A.reassignTaskAction} successMessage="Assignment updated"
          fields={[{ name: "assigneeIds", label: "Assignees", type: "multiselect", options: members }, { name: "reason", label: "Reason", type: "textarea", rows: 2 }, { name: "dueDate", label: "New due date (optional)", type: "date" }]}
          defaultValues={{ taskId: task.id, assigneeIds: task.assignees.map((a) => a.userId) }} transform={(d) => ({ ...d, taskId: task.id, dueDate: d.dueDate || undefined })} />
      )}
      {perms.edit && open && (
        <FormDialog trigger={<Button size="sm" variant="outline"><CalendarClock /> Change deadline</Button>} title="Change deadline" description={`Original deadline: ${fmtDate(task.originalDueDate)}. The original is always preserved.`} orgSlug={orgSlug} schema={v.dueDateChangeSchema} action={A.changeDueDateAction} successMessage="Deadline changed"
          fields={[{ name: "dueDate", label: "New due date", type: "date", required: true }, { name: "reason", label: "Reason", type: "textarea", rows: 2, required: true }]}
          defaultValues={{ taskId: task.id, dueDate: task.dueDate?.slice(0, 10) || "" }} transform={(d) => ({ ...d, taskId: task.id })} />
      )}
      {perms.edit && open && (
        <FormDialog trigger={<Button size="sm" variant="outline"><AlertCircle /> Explain delay</Button>} title="Explain a delay" description={`Delays caused by ${EXCUSED_DELAY_CATEGORIES.map((c) => DELAY_CATEGORIES[c].toLowerCase()).join(", ")} are not counted against the assignee.`} orgSlug={orgSlug} schema={v.delaySchema} action={A.explainDelayAction} successMessage="Delay recorded"
          fields={[{ name: "category", label: "Cause", type: "select", options: Object.entries(DELAY_CATEGORIES).map(([value, label]) => ({ value, label })), required: true }, { name: "explanation", label: "Explanation", type: "textarea", rows: 3, required: true }, { name: "requestedDueDate", label: "Requested new due date", type: "date" }]}
          defaultValues={{ taskId: task.id }} transform={(d) => ({ ...d, taskId: task.id })} />
      )}
      {open && (running
        ? <ActionButton size="sm" variant="outline" className="text-red-700" action={A.stopTimerAction} orgSlug={orgSlug} success="Timer stopped"><Square /> Stop timer</ActionButton>
        : <ActionButton size="sm" variant="outline" action={A.startTimerAction} orgSlug={orgSlug} input={{ taskId: task.id }} success="Timer started"><Play /> Start timer</ActionButton>)}
      <FormDialog trigger={<Button size="sm" variant="outline"><Clock /> Log time</Button>} title="Log time manually" orgSlug={orgSlug} schema={v.timeEntrySchema} action={A.saveTimeEntryAction} successMessage="Time logged"
        fields={[{ name: "startedAt", label: "Start", type: "datetime", required: true }, { name: "minutes", label: "Duration (minutes)", type: "number", min: 1, required: true }, { name: "description", label: "Description", col: 2 }, { name: "billable", label: "Billable", type: "checkbox" }]}
        defaultValues={{ projectId: task.projectId, taskId: task.id, startedAt: nowLocal, billable: true }} transform={(d) => ({ ...d, projectId: task.projectId, taskId: task.id, startedAt: new Date(d.startedAt).toISOString() })} />
      <div className="ml-auto flex flex-wrap gap-2">
        {perms.edit && <TaskFormDialog orgSlug={orgSlug} task={{ ...task, assigneeIds: task.assignees.map((a) => a.userId) }} opts={opts} trigger={<Button size="sm" variant="ghost"><Pencil /> Edit</Button>} />}
        {perms.createSub && !task.parentId && <TaskFormDialog orgSlug={orgSlug} opts={opts} defaults={{ projectId: task.projectId, parentId: task.id, milestoneId: task.milestoneId || "" }} trigger={<Button size="sm" variant="ghost"><Plus /> Subtask</Button>} />}
        {perms.archive && <ConfirmAction trigger={<Button size="sm" variant="ghost"><Archive /> {task.archivedAt ? "Restore" : "Archive"}</Button>} title={task.archivedAt ? "Restore task?" : "Archive task?"} description="Archived tasks are hidden from boards and reports but kept with their history." action={A.archiveTaskAction} orgSlug={orgSlug} buildInput={() => ({ id: task.id, archive: !task.archivedAt })} success="Saved" />}
        {perms.delete && <ConfirmAction trigger={<Button size="sm" variant="ghost" className="text-red-600"><Trash2 /> Delete</Button>} title="Delete task permanently?" description="This removes the task, its subtasks, comments and history. Prefer archiving to keep the record." destructive typeToConfirm="DELETE" confirmLabel="Delete" action={A.deleteTaskAction} orgSlug={orgSlug} buildInput={() => task.id} success="Task deleted" onSuccess={() => router.push(`/o/${orgSlug}/projects/${task.projectId}/tasks`)} />}
      </div>
    </div>
  );
}

export function Checklist({ orgSlug, taskId, items, canEdit }) {
  const [text, setText] = useState("");
  const { run, pending } = useAction();
  const done = items.filter((i) => i.done).length;
  return (
    <div className="space-y-2">
      {items.length > 0 && <p className="text-xs text-muted-foreground">{done}/{items.length} done</p>}
      <ul className="space-y-1">
        {items.map((i) => (
          <li key={i.id} className="group flex items-center gap-2 rounded px-1 py-1 text-sm hover:bg-muted/50">
            <Checkbox checked={i.done} disabled={!canEdit || pending} onChange={() => run(A.toggleChecklistItemAction, orgSlug, i.id)} />
            <span className={cn("flex-1", i.done && "text-muted-foreground line-through")}>{i.text}</span>
            {canEdit && <button className="opacity-0 group-hover:opacity-100" aria-label="Remove item" onClick={() => run(A.deleteChecklistItemAction, orgSlug, i.id)}><X className="size-3.5 text-muted-foreground" /></button>}
          </li>
        ))}
      </ul>
      {canEdit && (
        <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (!text.trim()) return; const r = await run(A.addChecklistItemAction, orgSlug, { taskId, text }); if (r?.ok) setText(""); }}>
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add checklist item" className="h-8" />
          <Button size="sm" variant="outline" disabled={pending || !text.trim()}>{pending ? <Loader2 className="animate-spin" /> : <Plus />}Add</Button>
        </form>
      )}
    </div>
  );
}

export function Dependencies({ orgSlug, task, candidates, canEdit, base, code }) {
  const [sel, setSel] = useState("");
  const { run, pending } = useAction();
  const used = new Set(task.dependencies.map((d) => d.dependsOnId));
  return (
    <div className="space-y-3 text-sm">
      <div>
        <div className="mb-1 text-xs font-medium text-muted-foreground">Blocked by</div>
        {task.dependencies.length === 0 ? <p className="text-xs text-muted-foreground">No dependencies.</p> : (
          <ul className="space-y-1">{task.dependencies.map((d) => (
            <li key={d.dependsOnId} className="flex items-center justify-between gap-2">
              <a href={`${base}/tasks/${d.dependsOn.id}`} className="truncate hover:text-primary">{code}-{d.dependsOn.number} {d.dependsOn.title}</a>
              <span className="flex shrink-0 items-center gap-1"><TaskStatusBadge status={d.dependsOn.status} />{canEdit && <button aria-label="Remove dependency" onClick={() => run(A.removeDependencyAction, orgSlug, { taskId: task.id, dependsOnId: d.dependsOnId }, { success: "Dependency removed" })}><X className="size-3.5 text-muted-foreground" /></button>}</span>
            </li>
          ))}</ul>
        )}
      </div>
      {task.dependents.length > 0 && (
        <div>
          <div className="mb-1 text-xs font-medium text-muted-foreground">Blocks</div>
          <ul className="space-y-1">{task.dependents.map((d) => <li key={d.taskId}><a href={`${base}/tasks/${d.task.id}`} className="hover:text-primary">{code}-{d.task.number} {d.task.title}</a></li>)}</ul>
        </div>
      )}
      {canEdit && (
        <div className="flex gap-2">
          <NativeSelect className="h-8" value={sel} onChange={(e) => setSel(e.target.value)}>
            <option value="">Add dependency…</option>
            {candidates.filter((c) => !used.has(c.value)).map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </NativeSelect>
          <Button size="sm" variant="outline" disabled={!sel || pending} onClick={async () => { const r = await run(A.addDependencyAction, orgSlug, { taskId: task.id, dependsOnId: sel }, { success: "Dependency added" }); if (r?.ok) setSel(""); }}>Add</Button>
        </div>
      )}
    </div>
  );
}

const HLABEL = { CREATED: "Created", ASSIGNED: "Assigned", REASSIGNED: "Reassigned", UNASSIGNED: "Unassigned", STATUS_CHANGED: "Status changed", DUE_DATE_CHANGED: "Deadline changed", COMPLETED: "Completed", REVIEW_APPROVED: "Review approved", REVIEW_REJECTED: "Changes requested", REOPENED: "Reopened", DELAY_EXPLAINED: "Delay explained" };
const HTONE = { COMPLETED: "bg-emerald-500", REVIEW_APPROVED: "bg-emerald-500", REOPENED: "bg-red-500", REVIEW_REJECTED: "bg-red-500", DUE_DATE_CHANGED: "bg-amber-500", DELAY_EXPLAINED: "bg-amber-500" };

export function HistoryList({ history, users }) {
  const names = (ids) => ids.map((i) => users[i] || "Former member").join(", ") || "nobody";
  return (
    <ol className="relative space-y-4 border-l border-slate-200 pl-5">
      {[...history].reverse().map((h) => (
        <li key={h.id} className="relative text-sm">
          <span className={cn("absolute -left-[25px] top-1 size-2.5 rounded-full ring-2 ring-white", HTONE[h.type] || "bg-slate-400")} />
          <div><b>{HLABEL[h.type]}</b> by {users[h.actorId] || "System"} <span className="text-xs text-muted-foreground">· {fmtDateTime(h.createdAt)}</span></div>
          <div className="text-slate-700">
            {["ASSIGNED", "REASSIGNED", "UNASSIGNED"].includes(h.type) && <>From <b>{names(h.fromAssigneeIds)}</b> to <b>{names(h.toAssigneeIds)}</b></>}
            {h.type === "STATUS_CHANGED" && <>{h.previousStatus} → {h.newStatus}</>}
            {(h.previousDueDate || h.type === "DUE_DATE_CHANGED") && <> · Deadline {fmtDate(h.previousDueDate)} → {fmtDate(h.newDueDate)}</>}
            {h.reason && <div className="mt-0.5 text-slate-600">“{h.reason}”</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}
