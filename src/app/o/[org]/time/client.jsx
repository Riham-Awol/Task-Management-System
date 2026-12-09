"use client";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/forms/entity-form";
import { ConfirmAction } from "@/components/app/confirm";
import { saveTimeEntryAction, deleteTimeEntryAction } from "@/server/actions/tasks";
import { timeEntrySchema } from "@/lib/validation";

const local = (d) => new Date(new Date(d).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export function WeekNav({ monday }) {
  const router = useRouter(); const pathname = usePathname(); const sp = useSearchParams();
  const go = (days) => { const p = new URLSearchParams(sp.toString()); p.set("week", new Date(new Date(monday).getTime() + days * 86400000).toISOString().slice(0, 10)); router.replace(`${pathname}?${p}`); };
  return (
    <div className="flex items-center gap-1">
      <Button variant="outline" size="icon" onClick={() => go(-7)} aria-label="Previous week"><ChevronLeft /></Button>
      <Button variant="outline" size="sm" onClick={() => { const p = new URLSearchParams(sp.toString()); p.delete("week"); router.replace(`${pathname}?${p}`); }}>This week</Button>
      <Button variant="outline" size="icon" onClick={() => go(7)} aria-label="Next week"><ChevronRight /></Button>
    </div>
  );
}

const fields = (projects, tasks) => [
  { name: "projectId", label: "Project", type: "select", options: projects, required: true },
  { name: "taskId", label: "Task (optional)", type: "select", options: tasks },
  { name: "startedAt", label: "Start", type: "datetime", required: true },
  { name: "minutes", label: "Duration (minutes)", type: "number", min: 1, max: 1440, required: true },
  { name: "description", label: "Description", col: 2 },
  { name: "billable", label: "Billable", type: "checkbox" },
];

export function NewTimeEntry({ orgSlug, projects, tasks }) {
  return <FormDialog trigger={<Button size="sm"><Plus /> Log time</Button>} title="Log time" orgSlug={orgSlug} schema={timeEntrySchema} action={saveTimeEntryAction} successMessage="Time logged" fields={fields(projects, tasks)} defaultValues={{ startedAt: local(Date.now()), billable: true }} transform={(d) => ({ ...d, startedAt: new Date(d.startedAt).toISOString() })} />;
}

export function TimeEntryActions({ orgSlug, entry }) {
  return (
    <span className="inline-flex">
      <FormDialog trigger={<Button size="icon" variant="ghost" aria-label="Edit entry"><Pencil /></Button>} title="Edit time entry" orgSlug={orgSlug} schema={timeEntrySchema} action={saveTimeEntryAction} successMessage="Entry updated"
        fields={fields([{ value: entry.projectId, label: entry.project.name }], entry.task ? [{ value: entry.taskId, label: entry.task.title }] : []).map((f) => (["projectId", "taskId"].includes(f.name) ? { ...f, hidden: true } : f))}
        defaultValues={{ ...entry, startedAt: local(entry.startedAt), taskId: entry.taskId || "" }} transform={(d) => ({ ...d, id: entry.id, projectId: entry.projectId, taskId: entry.taskId, startedAt: new Date(d.startedAt).toISOString() })} />
      <ConfirmAction trigger={<Button size="icon" variant="ghost" aria-label="Delete entry"><Trash2 /></Button>} title="Delete time entry?" destructive confirmLabel="Delete" action={deleteTimeEntryAction} orgSlug={orgSlug} buildInput={() => entry.id} success="Entry deleted" />
    </span>
  );
}
