import "server-only";
import { prisma } from "@/lib/db";
import { projectScope, hasPerm } from "@/lib/context";
import { listTasks } from "@/server/tasks";
import { memberOptions, projectOptions, str } from "@/lib/page";
import { PRIORITIES } from "@/lib/constants";
import { serialize } from "@/lib/utils";

/** Shared loader for the org-wide and per-project task workspaces. */
export async function taskPageData(ctx, sp, { projectId } = {}) {
  const view = ["board", "list", "calendar", "timeline", "gantt", "team"].includes(sp.view) ? sp.view : "board";
  const f = {
    projectId: projectId || str(sp.project),
    assigneeId: sp.scope === "my" ? "me" : str(sp.assignee),
    statusId: str(sp.status),
    priority: str(sp.priority),
    milestoneId: str(sp.milestone),
    departmentId: str(sp.department),
    label: str(sp.label),
    q: str(sp.q),
    sort: str(sp.sort),
    overdue: sp.due === "overdue" ? "1" : undefined,
    parentOnly: sp.subtasks === "show" ? undefined : "1",
  };
  if (sp.due === "week") { f.from = new Date(new Date().toISOString().slice(0, 10)); f.to = new Date(Date.now() + 7 * 86400000); }
  const [tasks, statuses, members, projects, milestones, departments, customFields] = await Promise.all([
    listTasks(ctx, f),
    prisma.taskStatus.findMany({ where: { orgId: ctx.orgId }, orderBy: { order: "asc" } }),
    memberOptions(ctx),
    projectOptions(ctx),
    prisma.milestone.findMany({ where: { orgId: ctx.orgId, project: projectScope(ctx, { archivedAt: null, ...(projectId ? { id: projectId } : {}) }) }, select: { id: true, title: true, projectId: true, project: { select: { name: true } } }, orderBy: { deadline: "asc" } }),
    prisma.department.findMany({ where: { orgId: ctx.orgId }, orderBy: { name: "asc" } }),
    prisma.customFieldDefinition.findMany({ where: { orgId: ctx.orgId, entity: "TASK" }, orderBy: { order: "asc" } }),
  ]);
  const labels = [...new Set(tasks.flatMap((t) => t.labels))].sort();
  const filters = [
    { name: "q", label: "Search tasks…", type: "search" },
    !projectId && { name: "scope", label: "Scope", options: [{ value: "my", label: "My tasks" }] },
    !projectId && { name: "project", label: "Project", options: projects },
    { name: "assignee", label: "Assignee", options: [{ value: "none", label: "Unassigned" }, ...members] },
    { name: "status", label: "Status", options: statuses.map((s) => ({ value: s.id, label: s.name })) },
    { name: "priority", label: "Priority", options: Object.entries(PRIORITIES).map(([value, label]) => ({ value, label })) },
    { name: "due", label: "Due", options: [{ value: "overdue", label: "Overdue" }, { value: "week", label: "Next 7 days" }] },
    milestones.length > 0 && { name: "milestone", label: "Milestone", options: milestones.map((m) => ({ value: m.id, label: projectId ? m.title : `${m.project.name} · ${m.title}` })) },
    departments.length > 0 && { name: "department", label: "Department", options: departments.map((d) => ({ value: d.id, label: d.name })) },
    labels.length > 0 && { name: "label", label: "Label", options: labels.map((l) => ({ value: l, label: l })) },
    { name: "subtasks", label: "Subtasks", options: [{ value: "show", label: "Include subtasks" }] },
  ].filter(Boolean);
  return {
    view,
    tasks: serialize(tasks),
    statuses: serialize(statuses),
    filters,
    canCreate: hasPerm(ctx, "task.create"),
    opts: serialize({
      projects,
      members,
      statuses,
      milestones: milestones.map((m) => ({ id: m.id, title: m.title, projectId: m.projectId, projectName: m.project.name })),
      departments: departments.map((d) => ({ value: d.id, label: d.name })),
      customFields,
    }),
  };
}
