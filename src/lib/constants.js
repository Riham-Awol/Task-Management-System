export const CURRENCIES = ["USD", "EUR", "ETB", "GBP", "KES", "AED", "CAD", "INR"];

export const PROJECT_TYPES = {
  WEBSITE: "Website",
  MOBILE_APP: "Mobile application",
  WEB_APP: "Web application",
  SAAS: "SaaS product",
  API: "API development",
  ERP: "ERP implementation",
  MAINTENANCE: "Maintenance",
  CUSTOM: "Custom software",
};

export const PROJECT_STATUSES = {
  PLANNING: "Planning",
  IN_PROGRESS: "In Progress",
  ON_HOLD: "On Hold",
  TESTING: "Testing",
  CLIENT_REVIEW: "Client Review",
  COMPLETED: "Completed",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export const ACTIVE_PROJECT_STATUSES = ["PLANNING", "IN_PROGRESS", "TESTING", "CLIENT_REVIEW"];
export const CLOSED_PROJECT_STATUSES = ["COMPLETED", "DELIVERED", "CANCELLED"];

export const PRIORITIES = { LOW: "Low", MEDIUM: "Medium", HIGH: "High", URGENT: "Urgent" };

export const STATUS_CATEGORIES = {
  TODO: "To do",
  IN_PROGRESS: "In progress",
  REVIEW: "In review",
  DONE: "Done",
  CANCELLED: "Cancelled",
};

export const DEFAULT_TASK_STATUSES = [
  { name: "Backlog", category: "TODO", color: "#94a3b8", order: 0 },
  { name: "To Do", category: "TODO", color: "#64748b", order: 1, isDefault: true },
  { name: "In Progress", category: "IN_PROGRESS", color: "#3b82f6", order: 2 },
  { name: "In Review", category: "REVIEW", color: "#a855f7", order: 3 },
  { name: "Done", category: "DONE", color: "#22c55e", order: 4 },
  { name: "Cancelled", category: "CANCELLED", color: "#ef4444", order: 5 },
];

export const DEFAULT_EXPENSE_CATEGORIES = [
  ["hosting", "Hosting"],
  ["domains", "Domains"],
  ["apis", "APIs"],
  ["subscriptions", "Subscriptions"],
  ["design", "Design"],
  ["development", "Development"],
  ["transportation", "Transportation"],
  ["marketing", "Marketing"],
  ["misc", "Miscellaneous"],
];

export const DELAY_CATEGORIES = {
  DEPENDENCY_BLOCKED: "Blocked by a dependency",
  CLIENT_DECISION: "Waiting on client decision",
  MANAGEMENT_CHANGE: "Management / priority change",
  SCOPE_CHANGE: "Scope change",
  TECHNICAL_ISSUE: "Technical issue",
  RESOURCE_CONSTRAINT: "Resource constraint",
  PERSONAL: "Personal / availability",
  OTHER: "Other",
};

// Delay reasons outside the assignee's control. Tasks finished late for these
// reasons are reported as "late (excused)" rather than counted against the person.
export const EXCUSED_DELAY_CATEGORIES = ["DEPENDENCY_BLOCKED", "CLIENT_DECISION", "MANAGEMENT_CHANGE", "SCOPE_CHANGE"];

export const MILESTONE_STATUSES = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  AWAITING_CLIENT: "Awaiting client",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};

export const INVOICE_STATUSES = {
  DRAFT: "Draft",
  SENT: "Sent",
  PARTIALLY_PAID: "Partially paid",
  PAID: "Paid",
  OVERDUE: "Overdue",
  CANCELLED: "Cancelled",
};

export const SCHEDULE_TYPES = { DEPOSIT: "Deposit", MILESTONE: "Milestone payment", INSTALLMENT: "Installment", FINAL: "Final payment", OTHER: "Other" };
export const SCHEDULE_STATUSES = { PENDING: "Pending", PARTIALLY_PAID: "Partially Paid", PAID: "Paid", OVERDUE: "Overdue", CANCELLED: "Cancelled", REFUNDED: "Refunded" };
export const PAYMENT_STATUSES = { PENDING: "Pending clearance", CONFIRMED: "Confirmed", REFUNDED: "Refunded", CANCELLED: "Cancelled" };
export const PAYMENT_METHODS = {
  BANK_TRANSFER: "Bank transfer",
  CASH: "Cash",
  CHEQUE: "Cheque",
  CARD: "Card",
  MOBILE_MONEY: "Mobile money",
  ONLINE: "Online",
  OTHER: "Other",
};
export const EXPENSE_STATUSES = { PENDING: "Pending", APPROVED: "Approved", REJECTED: "Rejected" };

export const BUG_SEVERITIES = { TRIVIAL: "Trivial", MINOR: "Minor", MAJOR: "Major", CRITICAL: "Critical", BLOCKER: "Blocker" };
export const BUG_STATUSES = { OPEN: "Open", ASSIGNED: "Assigned", IN_PROGRESS: "In Progress", FIXED: "Fixed", RETESTING: "Retesting", CLOSED: "Closed", REOPENED: "Reopened" };
export const TEST_RESULTS = { PASSED: "Passed", FAILED: "Failed", BLOCKED: "Blocked", SKIPPED: "Skipped" };
export const BACKLOG_TYPES = { FEATURE_REQUEST: "Feature request", TECH_DEBT: "Technical debt" };
export const BACKLOG_STATUSES = { OPEN: "Open", PLANNED: "Planned", IN_PROGRESS: "In progress", DONE: "Done", DECLINED: "Declined" };
export const CHANGE_REQUEST_STATUSES = { PROPOSED: "Proposed", UNDER_REVIEW: "Under review", APPROVED: "Approved", REJECTED: "Rejected", IMPLEMENTED: "Implemented" };
export const RELEASE_STATUSES = { PLANNED: "Planned", IN_PROGRESS: "In progress", RELEASED: "Released", CANCELLED: "Cancelled" };
export const DEPLOY_ENVIRONMENTS = { DEVELOPMENT: "Development", STAGING: "Staging", PRODUCTION: "Production" };
export const DEPLOY_STATUSES = { SUCCESS: "Success", FAILED: "Failed", ROLLED_BACK: "Rolled back" };
export const STATUS_UPDATE_STATES = { ON_TRACK: "On track", AT_RISK: "At risk", OFF_TRACK: "Off track" };
export const TIME_OFF_KINDS = { VACATION: "Vacation", SICK: "Sick leave", PERSONAL: "Personal", TRAINING: "Training", HOLIDAY: "Public holiday", OTHER: "Other" };
export const RISK_STATUSES = { OPEN: "Open", MITIGATING: "Mitigating", OCCURRED: "Occurred", CLOSED: "Closed" };

export const HEALTH = {
  HEALTHY: { label: "Healthy", tone: "green" },
  AT_RISK: { label: "At Risk", tone: "amber" },
  DELAYED: { label: "Delayed", tone: "red" },
  ON_HOLD: { label: "On Hold", tone: "slate" },
  COMPLETED: { label: "Completed", tone: "indigo" },
  CANCELLED: { label: "Cancelled", tone: "slate" },
};

export const DEFAULT_ORG_SETTINGS = {
  budgetThresholds: [50, 75, 90, 100],
  deadlineWarningDays: 14,
  lowRemainingBudgetPct: 15,
  inactivityDays: 14,
  dueSoonDays: 2,
  notifyManagerOnOverdue: true,
  requireTaskReview: false,
  expenseAutoApproveBelow: 0,
  requireClientMilestoneApproval: false,
  healthAtRiskOverduePct: 10,
  healthDelayedOverduePct: 25,
  requireMfa: false,
};

export const NOTIFICATION_TYPES = {
  TASK_ASSIGNED: "Task assigned to me",
  TASK_DUE_SOON: "Upcoming task deadline",
  TASK_OVERDUE: "Overdue tasks",
  TASK_REVIEW: "Task reviews",
  MENTION: "Mentions",
  REPORT: "Scheduled reports",
  COMMENT: "Comments on my tasks",
  MILESTONE: "Milestone submissions and approvals",
  PAYMENT: "Payment deadlines and receipts",
  EXPENSE: "Expense approvals",
  PROJECT: "Project updates",
  BUDGET: "Budget alerts",
  ANNOUNCEMENT: "Announcements",
};

export const DASHBOARD_WIDGETS = {
  kpis: "Key metrics",
  projectProgress: "Project progress",
  incomeExpense: "Monthly income vs expenses",
  taskTrend: "Task completion trend",
  statusDistribution: "Project status distribution",
  workload: "Team workload",
  expenseBreakdown: "Expense breakdown",
  paymentCollection: "Payment collection",
  upcomingMilestones: "Upcoming milestones",
  myTasks: "My tasks",
};

export const CLIENT_REQUEST_KINDS = { CHANGE: "Change or new feature", QUESTION: "Question", ISSUE: "Something isn't working" };
export const CLIENT_REQUEST_STATUSES = { OPEN: "Received", IN_PROGRESS: "In progress", DONE: "Done", DECLINED: "Declined" };
export const RETRO_COLUMNS = { WENT_WELL: "Went well", IMPROVE: "To improve", IDEA: "Ideas to try" };
