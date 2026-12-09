// Permission catalogue and default role definitions.
// Permissions are plain strings stored on each organization's Role rows, so
// organization administrators can build custom roles from this catalogue.

export const PERMISSIONS = {
  "project.view": "View projects they are a member of",
  "project.view_all": "View every project in the organization",
  "project.create": "Create projects",
  "project.edit": "Edit projects",
  "project.delete": "Delete and archive projects",
  "task.create": "Create tasks",
  "task.edit": "Edit tasks",
  "task.assign": "Assign and reassign tasks",
  "task.delete": "Delete tasks",
  "task.review": "Review completed tasks and reopen them",
  "milestone.manage": "Create and edit milestones",
  "milestone.approve": "Approve or reject milestone submissions",
  "deliverable.approve": "Approve deliverables",
  "finance.view": "View financial data (payments, invoices, profitability)",
  "finance.manage": "Record payments and manage invoices, schedules, budgets and rates",
  "expense.submit": "Submit expenses",
  "expense.approve": "Approve or reject expenses",
  "report.view": "View operational reports",
  "report.financial": "View financial reports",
  "executive.view": "Access the executive dashboard and attention center",
  "performance.view_all": "View performance of all employees",
  "time.view_all": "View everyone's timesheets",
  "client.manage": "Manage clients",
  "qa.manage": "Manage bugs, test cases, releases and deployments",
  "document.manage": "Upload and manage documents",
  "communication.manage": "Post announcements, meetings and decisions",
  "member.manage": "Invite and manage organization members",
  "role.manage": "Create and edit custom roles",
  "settings.manage": "Manage organization settings, branding and workflows",
  "audit.view": "View the audit trail",
  "report.schedule": "Schedule reports for other members and manage everyone's schedules",
};

/** Permissions added after the first release (granted to matching default roles by `npm run roles:sync`). */
export const ADDED_PERMISSIONS = ["report.schedule"];

/** Default roles from earlier versions that no longer exist. */
export const RETIRED_ROLE_KEYS = ["CFO", "PROCUREMENT_MANAGER", "IT_ADMIN", "HR_MANAGER", "AUDITOR", "DEPARTMENT_MANAGER", "EMPLOYEE"];

export const ALL_PERMISSIONS = Object.keys(PERMISSIONS);

export const PERMISSION_GROUPS = [
  { label: "Projects", keys: ["project.view", "project.view_all", "project.create", "project.edit", "project.delete"] },
  { label: "Tasks", keys: ["task.create", "task.edit", "task.assign", "task.delete", "task.review"] },
  { label: "Milestones & deliverables", keys: ["milestone.manage", "milestone.approve", "deliverable.approve"] },
  { label: "Finance", keys: ["finance.view", "finance.manage", "expense.submit", "expense.approve"] },
  { label: "Reports & management", keys: ["report.view", "report.financial", "report.schedule", "executive.view", "performance.view_all", "time.view_all"] },
  { label: "Work areas", keys: ["client.manage", "qa.manage", "document.manage", "communication.manage"] },
  { label: "Administration", keys: ["member.manage", "role.manage", "settings.manage", "audit.view"] },
];

const all = ALL_PERMISSIONS;

export const DEFAULT_ROLES = [
  { key: "OWNER", name: "Organization Owner", description: "Full control of the organization", permissions: all },
  { key: "ADMIN", name: "Admin", description: "Administers members, settings and all modules", permissions: all },
  {
    key: "PROJECT_MANAGER",
    name: "Project Manager",
    description: "Plans projects, assigns work and approves milestones",
    permissions: [
      "project.view", "project.view_all", "project.create", "project.edit",
      "task.create", "task.edit", "task.assign", "task.delete", "task.review",
      "milestone.manage", "milestone.approve", "deliverable.approve",
      "finance.view", "expense.submit", "report.view", "report.schedule", "executive.view",
      "performance.view_all", "time.view_all", "client.manage", "qa.manage",
      "document.manage", "communication.manage",
    ],
  },
  {
    key: "TEAM_LEAD",
    name: "Team Lead",
    description: "Leads a team, assigns and reviews tasks",
    permissions: [
      "project.view", "task.create", "task.edit", "task.assign", "task.review",
      "milestone.manage", "expense.submit", "report.view", "performance.view_all",
      "time.view_all", "qa.manage", "document.manage", "communication.manage",
    ],
  },
  {
    key: "DEVELOPER",
    name: "Developer",
    description: "Works on assigned tasks",
    permissions: ["project.view", "task.create", "task.edit", "expense.submit", "document.manage"],
  },
  {
    key: "QA_TESTER",
    name: "QA Tester",
    description: "Tests software and manages bugs",
    permissions: ["project.view", "task.create", "task.edit", "qa.manage", "expense.submit", "document.manage"],
  },
  {
    key: "FINANCE_MANAGER",
    name: "Finance Manager",
    description: "Manages payments, invoices, expenses and budgets",
    permissions: [
      "project.view", "project.view_all", "finance.view", "finance.manage", "expense.submit",
      "expense.approve", "report.view", "report.financial", "report.schedule", "executive.view", "client.manage",
      "document.manage",
    ],
  },
  { key: "CLIENT", name: "Client", description: "Client portal access to shared projects only", permissions: [], isClient: true },
  { key: "VIEWER", name: "Viewer", description: "Read-only access to projects", permissions: ["project.view", "project.view_all", "report.view"] },
];

export const SYSTEM_ROLE_KEYS = DEFAULT_ROLES.map((r) => r.key);

/** True when the permission set grants `perm`. */
export function can(permissions, perm) {
  if (!permissions) return false;
  const set = permissions instanceof Set ? permissions : new Set(permissions);
  return set.has(perm);
}

export function canAny(permissions, perms) {
  return perms.some((p) => can(permissions, p));
}

/** Filter arbitrary strings to known permissions (used when saving custom roles). */
export function sanitizePermissions(list) {
  return [...new Set((list || []).filter((p) => ALL_PERMISSIONS.includes(p)))];
}

