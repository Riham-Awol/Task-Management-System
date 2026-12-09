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
  // CostIQ — cost intelligence
  "cost.view": "View cost intelligence for their own department",
  "cost.view_all": "View cost intelligence for every department and branch",
  "cost.manage": "Manage spend data, suppliers, subscriptions, workforce register, budgets and imports; run leakage detection",
  "procurement.manage": "Create purchase orders, record goods receipts and supplier invoices",
  "procurement.approve": "Approve purchase orders and supplier invoices (never their own)",
  "savings.manage": "Create, edit, assign and comment on savings opportunities",
  "savings.approve": "Approve or reject savings opportunities",
  "savings.verify": "Verify realized savings (never for opportunities they are responsible for)",
  "automation.manage": "Create and edit automation rules and scheduled cost alerts",
  "integration.manage": "Manage API keys and outbound webhooks",
};

/** Permission keys added by the CostIQ module (used to upgrade existing organizations' roles). */
export const COST_PERMISSIONS = ["cost.view", "cost.view_all", "cost.manage", "procurement.manage", "procurement.approve", "savings.manage", "savings.approve", "savings.verify", "automation.manage", "integration.manage"];

export const ALL_PERMISSIONS = Object.keys(PERMISSIONS);

export const PERMISSION_GROUPS = [
  { label: "Projects", keys: ["project.view", "project.view_all", "project.create", "project.edit", "project.delete"] },
  { label: "Tasks", keys: ["task.create", "task.edit", "task.assign", "task.delete", "task.review"] },
  { label: "Milestones & deliverables", keys: ["milestone.manage", "milestone.approve", "deliverable.approve"] },
  { label: "Finance", keys: ["finance.view", "finance.manage", "expense.submit", "expense.approve"] },
  { label: "Reports & management", keys: ["report.view", "report.financial", "executive.view", "performance.view_all", "time.view_all"] },
  { label: "Work areas", keys: ["client.manage", "qa.manage", "document.manage", "communication.manage"] },
  { label: "Administration", keys: ["member.manage", "role.manage", "settings.manage", "audit.view"] },
  { label: "Cost intelligence", keys: ["cost.view", "cost.view_all", "cost.manage", "procurement.manage", "procurement.approve", "savings.manage", "savings.approve", "savings.verify", "automation.manage"] },
  { label: "Integrations", keys: ["integration.manage"] },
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
      "finance.view", "expense.submit", "report.view", "executive.view",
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
      "expense.approve", "report.view", "report.financial", "executive.view", "client.manage",
      "document.manage", "cost.view", "cost.view_all", "cost.manage", "procurement.approve", "savings.manage", "savings.verify", "automation.manage",
    ],
  },
  { key: "CLIENT", name: "Client", description: "Client portal access to shared projects only", permissions: [], isClient: true },
  { key: "VIEWER", name: "Viewer", description: "Read-only access to projects", permissions: ["project.view", "project.view_all", "report.view"] },
  // ── CostIQ roles ──
  {
    key: "CFO",
    name: "Chief Financial Officer",
    description: "Owns company spend, approves savings and procurement",
    permissions: [
      "project.view", "project.view_all", "finance.view", "finance.manage", "expense.approve", "report.view", "report.financial",
      "executive.view", "audit.view", "cost.view", "cost.view_all", "cost.manage", "procurement.approve", "savings.manage", "savings.approve", "savings.verify", "automation.manage",
    ],
  },
  {
    key: "PROCUREMENT_MANAGER",
    name: "Procurement Manager",
    description: "Manages suppliers, purchase orders, receipts and supplier invoices",
    permissions: ["cost.view", "cost.view_all", "cost.manage", "procurement.manage", "procurement.approve", "savings.manage", "report.view", "expense.submit"],
  },
  {
    key: "IT_ADMIN",
    name: "IT Administrator",
    description: "Manages software subscriptions, licenses and cloud spend",
    permissions: ["cost.view", "cost.view_all", "cost.manage", "savings.manage", "procurement.manage", "report.view", "expense.submit", "integration.manage"],
  },
  {
    key: "HR_MANAGER",
    name: "HR Manager",
    description: "Maintains the workforce register and workforce costs",
    permissions: ["cost.view", "cost.view_all", "cost.manage", "savings.manage", "report.view", "expense.submit"],
  },
  {
    key: "AUDITOR",
    name: "Auditor",
    description: "Read-only access to financial data, findings and the audit trail",
    permissions: ["project.view", "project.view_all", "finance.view", "report.view", "report.financial", "audit.view", "cost.view", "cost.view_all"],
  },
  {
    key: "DEPARTMENT_MANAGER",
    name: "Department Manager",
    description: "Sees and manages spend and savings for their own department",
    permissions: ["project.view", "report.view", "expense.submit", "expense.approve", "cost.view", "procurement.manage", "savings.manage"],
  },
  { key: "EMPLOYEE", name: "Employee", description: "Submits expenses and works on assigned tasks", permissions: ["project.view", "task.create", "task.edit", "expense.submit"] },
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

