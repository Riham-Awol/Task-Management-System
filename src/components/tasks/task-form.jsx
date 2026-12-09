"use client";
import { useRouter } from "next/navigation";
import { FormDialog } from "@/components/forms/entity-form";
import { taskSchema } from "@/lib/validation";
import { createTaskAction, updateTaskAction } from "@/server/actions/tasks";
import { PRIORITIES } from "@/lib/constants";
import { customFieldInputs } from "@/lib/custom-fields";

/**
 * Create/edit task dialog.
 * opts: { projects, members, statuses, milestones (with projectId), departments, customFields, parents }
 */
export function TaskFormDialog({ trigger, orgSlug, task, defaults = {}, opts, open, onOpenChange }) {
  const router = useRouter();
  const editing = !!task;
  const d = (v) => (v ? String(v).slice(0, 10) : "");
  const fields = [
    { name: "title", label: "Title", required: true, col: 2 },
    { name: "projectId", label: "Project", type: "select", options: opts.projects, required: true, hidden: editing || !!defaults.projectId },
    { name: "statusId", label: "Status", type: "select", options: opts.statuses.map((s) => ({ value: s.id, label: s.name })), placeholder: "Default status", hidden: editing },
    { name: "priority", label: "Priority", type: "select", options: Object.entries(PRIORITIES).map(([value, label]) => ({ value, label })), placeholder: false },
    { name: "assigneeIds", label: "Assignees", type: "multiselect", options: opts.members, hidden: editing, help: "Reassign from the task page to keep a full assignment history." },
    { name: "startDate", label: "Start date", type: "date" },
    { name: "dueDate", label: "Due date", type: "date" },
    editing && { name: "reason", label: "Reason for deadline change", help: "Required if you change the due date. The original deadline is always preserved.", col: 2 },
    { name: "estimatedHours", label: "Estimated hours", type: "number", step: "0.25", min: 0 },
    { name: "milestoneId", label: "Milestone", type: "select", options: (v) => v, hidden: false },
    { name: "departmentId", label: "Department", type: "select", options: opts.departments || [] },
    { name: "labels", label: "Labels", placeholder: "frontend, api", help: "Comma separated" },
    { name: "recurrence.frequency", label: "Repeat", type: "select", options: [{ value: "DAILY", label: "Daily" }, { value: "WEEKLY", label: "Weekly" }, { value: "MONTHLY", label: "Monthly" }], placeholder: "Does not repeat" },
    { name: "recurrence.interval", label: "Every (interval)", type: "number", min: 1, hidden: (v) => !v.recurrence?.frequency },
    { name: "description", label: "Description", type: "textarea", rows: 4 },
    ...customFieldInputs(opts.customFields || []),
  ].filter(Boolean);
  // milestone options depend on the selected project
  const msField = fields.find((f) => f.name === "milestoneId");
  msField.options = opts.milestones.filter((m) => !(task?.projectId || defaults.projectId) || m.projectId === (task?.projectId || defaults.projectId)).map((m) => ({ value: m.id, label: opts.projects.length > 1 && !(task?.projectId || defaults.projectId) ? `${m.projectName} · ${m.title}` : m.title }));
  const defaultValues = task
    ? { ...task, startDate: d(task.startDate), dueDate: d(task.dueDate), labels: (task.labels || []).join(", "), estimatedHours: task.estimatedHours ?? "", milestoneId: task.milestoneId || "", departmentId: task.departmentId || "", recurrence: task.recurrence || { frequency: "", interval: 1 }, customFields: task.customFields || {}, reason: "" }
    : { priority: "MEDIUM", assigneeIds: [], recurrence: { frequency: "", interval: 1 }, customFields: {}, ...defaults };
  return (
    <FormDialog
      trigger={trigger}
      open={open}
      onOpenChange={onOpenChange}
      wide
      title={editing ? "Edit task" : "New task"}
      orgSlug={orgSlug}
      schema={taskSchema}
      fields={fields}
      defaultValues={defaultValues}
      action={editing ? updateTaskAction : createTaskAction}
      transform={(v) => ({ ...v, id: task?.id, projectId: task?.projectId || v.projectId, assigneeIds: editing ? task.assigneeIds : v.assigneeIds, parentId: task?.parentId || v.parentId || defaults.parentId, recurrence: v.recurrence?.frequency ? { frequency: v.recurrence.frequency, interval: Number(v.recurrence.interval) || 1 } : null })}
      submitLabel={editing ? "Save task" : "Create task"}
      successMessage={editing ? "Task updated" : "Task created"}
      onSuccess={(data) => { if (!editing && data?.id && defaults.openAfter) router.push(`/o/${orgSlug}/tasks/${data.id}`); }}
    />
  );
}
