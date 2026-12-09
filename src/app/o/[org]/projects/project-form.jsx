"use client";
import { useRouter } from "next/navigation";
import { EntityForm } from "@/components/forms/entity-form";
import { projectSchema } from "@/lib/validation";
import { createProjectAction, updateProjectAction } from "@/server/actions/projects";
import { PROJECT_TYPES, PROJECT_STATUSES, PRIORITIES, CURRENCIES } from "@/lib/constants";
import { customFieldInputs } from "@/lib/custom-fields";

const opts = (o) => Object.entries(o).map(([value, label]) => ({ value, label }));

export function ProjectForm({ orgSlug, project, clients, members, templates = [], customFields = [], canFinance, baseCurrency }) {
  const router = useRouter();
  const editing = !!project;
  const fields = [
    { name: "name", label: "Project name", required: true, col: 2 },
    !editing && templates.length > 0 && { name: "templateId", label: "Start from template", type: "select", options: templates.map((t) => ({ value: t.id, label: t.name })), placeholder: "— Blank project —", help: "Creates the template's milestones and tasks, scheduled from the start date." },
    { name: "code", label: "Project code", placeholder: "Auto-generated", help: "Short code used in task keys, e.g. WEB" },
    { name: "type", label: "Type", type: "select", options: opts(PROJECT_TYPES), placeholder: false },
    { name: "status", label: "Status", type: "select", options: opts(PROJECT_STATUSES), placeholder: false },
    { name: "priority", label: "Priority", type: "select", options: opts(PRIORITIES), placeholder: false },
    { name: "clientId", label: "Client", type: "select", options: clients, placeholder: "— Internal project —" },
    { name: "managerId", label: "Project manager", type: "select", options: members },
    { name: "startDate", label: "Start date", type: "date" },
    { name: "deadline", label: "Deadline", type: "date" },
    { name: "memberIds", label: "Team members", type: "multiselect", options: members },
    { name: "techStack", label: "Technology stack", placeholder: "Next.js, PostgreSQL, …", help: "Comma separated", col: 2 },
    { name: "description", label: "Description", type: "textarea", rows: 3 },
    canFinance && { name: "currency", label: "Currency", type: "select", options: CURRENCIES.map((c) => ({ value: c, label: c })), placeholder: false },
    canFinance && { name: "contractValue", label: "Contract value", type: "money" },
    canFinance && { name: "budget", label: "Budget", type: "money" },
    canFinance && { name: "estimatedCost", label: "Estimated cost", type: "money" },
    canFinance && editing && { name: "budgetChangeReason", label: "Reason for budget/contract change", help: "Recorded in the budget history when the budget or contract value changes.", col: 2 },
    { name: "clientPortalEnabled", label: "Share with client portal", type: "checkbox", help: "Client users of this client can see progress, approved milestones, shared files and invoices." },
    { name: "clientApprovalRequired", label: "Require client approval of milestones", type: "checkbox" },
    ...customFieldInputs(customFields),
    { name: "documentation", label: "Documentation / notes (Markdown)", type: "textarea", rows: 5 },
  ].filter(Boolean);
  const d = (v) => (v ? String(v).slice(0, 10) : "");
  const defaults = project
    ? { ...project, startDate: d(project.startDate), deadline: d(project.deadline), techStack: (project.techStack || []).join(", "), memberIds: project.members.map((m) => m.userId), clientId: project.clientId || "", managerId: project.managerId || "", code: project.code, customFields: project.customFields || {} }
    : { type: "WEB_APP", status: "PLANNING", priority: "MEDIUM", currency: baseCurrency, contractValue: "", budget: "", estimatedCost: "", memberIds: [], customFields: {} };
  return (
    <EntityForm
      orgSlug={orgSlug}
      schema={projectSchema}
      fields={fields}
      defaultValues={defaults}
      action={editing ? updateProjectAction : createProjectAction}
      transform={(v) => ({ ...v, id: project?.id, currency: v.currency || project?.currency || baseCurrency, contractValue: canFinance ? v.contractValue : project?.contractValue, budget: canFinance ? v.budget : project?.budget, estimatedCost: canFinance ? v.estimatedCost : project?.estimatedCost })}
      submitLabel={editing ? "Save changes" : "Create project"}
      successMessage={editing ? "Project updated" : "Project created"}
      onSuccess={(data) => router.push(`/o/${orgSlug}/projects/${data.id}`)}
    />
  );
}
