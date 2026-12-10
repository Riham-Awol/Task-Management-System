import { z } from "zod";

// ───────── primitives ─────────
export const str = (max = 200, msg = "Required") => z.string({ error: msg }).trim().min(1, msg).max(max);
export const optStr = (max = 5000) =>
  z.preprocess((v) => (v === undefined || v === null ? null : String(v).trim() || null), z.string().max(max).nullable());
export const id = z.string().min(1).max(64);
export const optId = z.preprocess((v) => (v ? String(v) : null), z.string().max(64).nullable());
export const ids = z.preprocess((v) => (Array.isArray(v) ? v.filter(Boolean) : v ? [v] : []), z.array(z.string().max(64)).max(100));

function toDate(v) {
  if (v === undefined || v === null || v === "") return null;
  if (v instanceof Date) return v;
  const s = String(v);
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00.000Z`) : new Date(s);
  return d;
}
export const optDate = z.preprocess(toDate, z.date({ error: "Invalid date" }).nullable());
export const reqDate = z.preprocess(toDate, z.date({ error: "Date is required" }));
export const dateTime = z.preprocess((v) => (v ? new Date(v) : null), z.date({ error: "Invalid date/time" }));

export const money = z.preprocess(
  (v) => (v === undefined || v === null || v === "" ? "0" : String(v).replace(/,/g, "").trim()),
  z.string().regex(/^\d{1,15}(\.\d{1,2})?$/, "Enter a valid non-negative amount (max 2 decimals)"),
);
export const positiveMoney = money.refine((v) => Number(v) > 0, "Amount must be greater than zero");
export const percent = z.preprocess((v) => (v === "" || v === undefined || v === null ? 0 : Number(v)), z.number().min(0).max(100));
export const optNumber = (min = 0, max = 1e6) =>
  z.preprocess((v) => (v === "" || v === undefined || v === null ? null : Number(v)), z.number().min(min).max(max).nullable());
export const int = (min = 0, max = 1e6) => z.preprocess((v) => (v === "" || v === undefined ? undefined : Number(v)), z.number().int().min(min).max(max));
export const bool = z.preprocess((v) => v === true || v === "true" || v === "on" || v === 1 || v === "1", z.boolean());
export const currency = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a 3-letter currency code");
export const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex color like #76243f");
export const email = z.string().trim().toLowerCase().email("Enter a valid email").max(200);
export const tags = z.preprocess(
  (v) => (Array.isArray(v) ? v : String(v || "").split(",")).map((s) => String(s).trim()).filter(Boolean),
  z.array(z.string().max(40)).max(30),
);

const PRIORITY = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);

// ───────── auth ─────────
export const password = z.string().min(8, "Password must be at least 8 characters").max(128).refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), "Password must contain letters and numbers");
export const registerSchema = z.object({ name: str(100), email, password, orgName: optStr(100), inviteToken: optStr(200) });
export const loginSchema = z.object({ email, password: z.string().min(1, "Password is required").max(128) });
export const mfaCodeSchema = z.object({ code: z.string().trim().min(6, "Enter the 6-digit code or a recovery code").max(20) });
export const mfaDisableSchema = z.object({ password: z.string().min(1).max(128), code: z.string().trim().min(6).max(20) });
export const forgotSchema = z.object({ email });
export const resetSchema = z.object({ token: str(200), password });
export const profileSchema = z.object({ name: str(100), title: optStr(100), phone: optStr(40), timezone: str(60) });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(128), newPassword: password });
export const orgCreateSchema = z.object({ name: str(100), baseCurrency: currency.default("USD") });

// ───────── organization ─────────
export const orgSettingsSchema = z.object({
  name: str(100),
  email: optStr(200),
  phone: optStr(40),
  address: optStr(500),
  website: optStr(200),
  taxId: optStr(60),
  baseCurrency: currency,
  invoicePrefix: str(10).regex(/^[A-Za-z0-9-]+$/, "Letters, numbers and dashes only"),
  primaryColor: color,
  logoUrl: optStr(500).refine((v) => !v || /^https:\/\//.test(v) || v.startsWith("/api/files/"), "Logo must be an https URL"),
});
export const workflowSettingsSchema = z.object({
  budgetThresholds: z.preprocess(
    (v) => (Array.isArray(v) ? v : String(v || "").split(",")).map((x) => Number(String(x).trim())).filter((x) => !Number.isNaN(x)),
    z.array(z.number().int().min(1).max(500)).min(1).max(10),
  ),
  deadlineWarningDays: int(1, 365),
  lowRemainingBudgetPct: int(0, 100),
  inactivityDays: int(1, 365),
  dueSoonDays: int(0, 30),
  notifyManagerOnOverdue: bool,
  requireTaskReview: bool,
  expenseAutoApproveBelow: z.preprocess((v) => Number(v || 0), z.number().min(0).max(1e9)),
  requireClientMilestoneApproval: bool,
  healthAtRiskOverduePct: int(1, 100),
  healthDelayedOverduePct: int(1, 100),
  requireMfa: bool,
});
export const inviteSchema = z.object({ email, roleId: id, clientId: optId });
export const memberUpdateSchema = z.object({ membershipId: id, roleId: id, departmentId: optId, clientId: optId, jobTitle: optStr(100), weeklyCapacityHours: int(0, 168), status: z.enum(["ACTIVE", "SUSPENDED"]) });
export const roleSchema = z.object({ id: optId, name: str(60), description: optStr(300), permissions: z.array(z.string().max(60)).max(100) });
export const departmentSchema = z.object({ id: optId, name: str(60) });
export const taskStatusSchema = z.object({ id: optId, name: str(40), color, category: z.enum(["TODO", "IN_PROGRESS", "REVIEW", "DONE", "CANCELLED"]), order: int(0, 100) });
export const customFieldSchema = z.object({
  id: optId,
  entity: z.enum(["PROJECT", "TASK"]),
  label: str(60),
  type: z.enum(["TEXT", "NUMBER", "DATE", "SELECT", "CHECKBOX"]),
  options: tags,
  required: bool,
});
export const expenseCategorySchema = z.object({ id: optId, name: str(60) });
export const exchangeRateSchema = z.object({ currency, rateToBase: z.preprocess((v) => String(v).trim(), z.string().regex(/^\d{1,10}(\.\d{1,8})?$/, "Enter a positive rate").refine((v) => Number(v) > 0, "Rate must be positive")), effectiveDate: reqDate });

// ───────── clients ─────────
export const clientSchema = z.object({
  id: optId,
  name: str(120),
  companyName: optStr(120),
  email: z.preprocess((v) => (v ? String(v).trim().toLowerCase() : null), z.string().email("Enter a valid email").nullable()),
  phone: optStr(40),
  address: optStr(500),
  taxId: optStr(60),
  currency,
  notes: optStr(5000),
});

// ───────── projects ─────────
export const projectSchema = z
  .object({
    id: optId,
    name: str(150),
    code: optStr(20),
    description: optStr(10000),
    type: z.enum(["WEBSITE", "MOBILE_APP", "WEB_APP", "SAAS", "API", "ERP", "MAINTENANCE", "CUSTOM"]),
    status: z.enum(["PLANNING", "IN_PROGRESS", "ON_HOLD", "TESTING", "CLIENT_REVIEW", "COMPLETED", "DELIVERED", "CANCELLED"]).default("PLANNING"),
    priority: PRIORITY.default("MEDIUM"),
    clientId: optId,
    managerId: optId,
    memberIds: ids.default([]),
    startDate: optDate,
    deadline: optDate,
    techStack: tags.default([]),
    currency,
    contractValue: money,
    budget: money,
    estimatedCost: money,
    documentation: optStr(50000),
    clientPortalEnabled: bool.default(false),
    clientApprovalRequired: bool.default(false),
    templateId: optId,
    budgetChangeReason: optStr(500),
    customFields: z.record(z.string(), z.any()).default({}),
  })
  .refine((d) => !d.startDate || !d.deadline || d.deadline >= d.startDate, { message: "Deadline must be after the start date", path: ["deadline"] });

export const projectMemberSchema = z.object({ projectId: id, userId: id, role: optStr(60) });
export const templateSchema = z.object({ id: optId, name: str(100), description: optStr(1000), type: z.enum(["WEBSITE", "MOBILE_APP", "WEB_APP", "SAAS", "API", "ERP", "MAINTENANCE", "CUSTOM"]), data: z.string().max(100000) });

// ───────── tasks ─────────
export const recurrenceSchema = z
  .object({ frequency: z.enum(["DAILY", "WEEKLY", "MONTHLY"]), interval: int(1, 52).default(1), until: optDate })
  .nullable()
  .optional();
export const taskSchema = z
  .object({
    id: optId,
    projectId: id,
    parentId: optId,
    milestoneId: optId,
    title: str(250),
    description: optStr(20000),
    departmentId: optId,
    priority: PRIORITY.default("MEDIUM"),
    statusId: optId,
    startDate: optDate,
    dueDate: optDate,
    estimatedHours: optNumber(0, 10000),
    labels: tags.default([]),
    assigneeIds: ids.default([]),
    recurrence: z.preprocess((v) => (v && v.frequency ? v : null), recurrenceSchema),
    reason: optStr(1000),
    customFields: z.record(z.string(), z.any()).default({}),
  })
  .refine((d) => !d.startDate || !d.dueDate || d.dueDate >= d.startDate, { message: "Due date must be after the start date", path: ["dueDate"] });
export const reassignSchema = z.object({ taskId: id, assigneeIds: ids, reason: optStr(1000), dueDate: optDate.optional() });
export const statusChangeSchema = z.object({ taskId: id, statusId: id, position: optNumber(-1e9, 1e9).optional() });
export const completeTaskSchema = z.object({ taskId: id, completionNotes: optStr(5000), actualMinutes: optNumber(0, 100000) });
export const reviewTaskSchema = z.object({ taskId: id, decision: z.enum(["APPROVED", "REJECTED"]), feedback: optStr(5000) });
export const reopenTaskSchema = z.object({ taskId: id, reason: str(1000, "A reason is required to reopen a task") });
export const delaySchema = z.object({
  taskId: id,
  category: z.enum(["DEPENDENCY_BLOCKED", "CLIENT_DECISION", "MANAGEMENT_CHANGE", "SCOPE_CHANGE", "TECHNICAL_ISSUE", "RESOURCE_CONSTRAINT", "PERSONAL", "OTHER"]),
  explanation: str(2000),
  requestedDueDate: optDate,
});
export const dueDateChangeSchema = z.object({ taskId: id, dueDate: reqDate, reason: str(1000, "A reason is required when changing a deadline") });
export const dependencySchema = z.object({ taskId: id, dependsOnId: id });
export const checklistSchema = z.object({ taskId: id, text: str(300) });
export const commentSchema = z.object({ taskId: optId, projectId: optId, bugId: optId, body: str(10000), isInternal: bool.default(true) });

// ───────── milestones ─────────
export const milestoneSchema = z
  .object({
    id: optId,
    projectId: id,
    title: str(200),
    description: optStr(10000),
    responsibleId: optId,
    startDate: optDate,
    deadline: optDate,
    progressMode: z.enum(["AUTO", "MANUAL"]).default("AUTO"),
    paymentAmount: money,
    clientApprovalRequired: bool.default(false),
    taskIds: ids.default([]),
  })
  .refine((d) => !d.startDate || !d.deadline || d.deadline >= d.startDate, { message: "Deadline must be after the start date", path: ["deadline"] });
export const milestoneProgressSchema = z.object({ milestoneId: id, progress: int(0, 100), reason: str(1000, "Explain the manual progress update") });
export const milestoneDecisionSchema = z.object({ milestoneId: id, decision: z.enum(["APPROVED", "REJECTED"]), comment: optStr(2000) });
export const deliverableSchema = z.object({ id: optId, projectId: id, milestoneId: optId, title: str(200), description: optStr(5000), clientVisible: bool.default(true) });
export const deliverableDecisionSchema = z.object({ deliverableId: id, decision: z.enum(["APPROVED", "REJECTED"]), feedback: optStr(2000) });

// ───────── finance ─────────
export const invoiceItemSchema = z.object({
  description: str(500),
  quantity: z.preprocess((v) => String(v ?? "").trim(), z.string().regex(/^\d{1,8}(\.\d{1,2})?$/, "Invalid quantity").refine((v) => Number(v) > 0, "Quantity must be > 0")),
  unitPrice: money,
  discountPct: percent,
  taxPct: percent,
});
export const invoiceSchema = z
  .object({
    id: optId,
    clientId: id,
    projectId: optId,
    milestoneId: optId,
    currency,
    issueDate: reqDate,
    dueDate: reqDate,
    notes: optStr(5000),
    terms: optStr(5000),
    items: z.array(invoiceItemSchema).min(1, "Add at least one line item").max(200),
  })
  .refine((d) => d.dueDate >= d.issueDate, { message: "Due date must be on or after the issue date", path: ["dueDate"] });
export const paymentSchema = z.object({
  clientId: optId,
  projectId: optId,
  invoiceId: optId,
  scheduleId: optId,
  amount: positiveMoney,
  currency,
  receivedAt: reqDate,
  method: z.enum(["BANK_TRANSFER", "CASH", "CHEQUE", "CARD", "MOBILE_MONEY", "ONLINE", "OTHER"]),
  reference: optStr(120),
  notes: optStr(2000),
  status: z.enum(["PENDING", "CONFIRMED"]).default("CONFIRMED"),
});
export const paymentStatusSchema = z.object({ paymentId: id, status: z.enum(["PENDING", "CONFIRMED", "REFUNDED", "CANCELLED"]), reason: str(500, "A reason is required") });
export const scheduleSchema = z.object({
  id: optId,
  projectId: id,
  milestoneId: optId,
  invoiceId: optId,
  title: str(200),
  type: z.enum(["DEPOSIT", "MILESTONE", "INSTALLMENT", "FINAL", "OTHER"]),
  amount: positiveMoney,
  currency,
  dueDate: reqDate,
});
export const expenseSchema = z.object({
  id: optId,
  projectId: optId,
  categoryId: id,
  title: str(200),
  description: optStr(5000),
  amount: positiveMoney,
  currency,
  date: reqDate,
  vendor: optStr(200),
  paidById: optId,
});
export const expenseDecisionSchema = z.object({ expenseId: id, decision: z.enum(["APPROVED", "REJECTED"]), note: optStr(1000) });

// ───────── time ─────────
export const timeEntrySchema = z
  .object({ id: optId, projectId: id, taskId: optId, startedAt: dateTime, minutes: int(1, 24 * 60), description: optStr(1000), billable: bool.default(true) });
export const timerStartSchema = z.object({ taskId: id, description: optStr(500) });

// ───────── QA / SDLC ─────────
export const bugSchema = z.object({
  id: optId,
  projectId: id,
  taskId: optId,
  releaseId: optId,
  title: str(250),
  description: optStr(10000),
  severity: z.enum(["TRIVIAL", "MINOR", "MAJOR", "CRITICAL", "BLOCKER"]),
  priority: PRIORITY,
  stepsToReproduce: optStr(10000),
  expectedResult: optStr(5000),
  actualResult: optStr(5000),
  environment: optStr(200),
  assigneeId: optId,
});
export const bugStatusSchema = z.object({ bugId: id, status: z.enum(["OPEN", "ASSIGNED", "IN_PROGRESS", "FIXED", "RETESTING", "CLOSED", "REOPENED"]), note: optStr(2000) });
export const testCaseSchema = z.object({ id: optId, projectId: id, title: str(250), description: optStr(5000), preconditions: optStr(5000), steps: optStr(10000), expectedResult: optStr(5000), priority: PRIORITY });
export const testExecutionSchema = z.object({ testCaseId: id, releaseId: optId, result: z.enum(["PASSED", "FAILED", "BLOCKED", "SKIPPED"]), notes: optStr(5000), bugId: optId });
export const backlogSchema = z.object({ id: optId, projectId: id, type: z.enum(["FEATURE_REQUEST", "TECH_DEBT"]), title: str(250), description: optStr(5000), priority: PRIORITY, status: z.enum(["OPEN", "PLANNED", "IN_PROGRESS", "DONE", "DECLINED"]).default("OPEN"), effort: optStr(40), requestedBy: optStr(120) });
export const changeRequestSchema = z.object({ id: optId, projectId: id, title: str(250), description: optStr(5000), reason: optStr(2000), requestedBy: optStr(120), costImpact: money, scheduleImpactDays: int(-3650, 3650) });
export const changeRequestDecisionSchema = z.object({ changeRequestId: id, status: z.enum(["UNDER_REVIEW", "APPROVED", "REJECTED", "IMPLEMENTED"]), note: optStr(2000), applyToBudget: bool.default(false) });
export const releaseSchema = z.object({ id: optId, projectId: id, version: str(40), name: optStr(120), notes: optStr(10000), status: z.enum(["PLANNED", "IN_PROGRESS", "RELEASED", "CANCELLED"]), releaseDate: optDate });
export const deploymentSchema = z.object({ projectId: id, releaseId: optId, environment: z.enum(["DEVELOPMENT", "STAGING", "PRODUCTION"]), version: str(40), status: z.enum(["SUCCESS", "FAILED", "ROLLED_BACK"]), commitRef: optStr(80), notes: optStr(5000), deployedAt: dateTime });
export const riskSchema = z.object({ id: optId, projectId: id, title: str(250), description: optStr(5000), probability: int(1, 5), impact: int(1, 5), status: z.enum(["OPEN", "MITIGATING", "OCCURRED", "CLOSED"]), ownerId: optId, mitigation: optStr(5000) });

export const statusUpdateSchema = z.object({ id: optId, projectId: id, state: z.enum(["ON_TRACK", "AT_RISK", "OFF_TRACK"]), summary: str(3000), highlights: optStr(3000), blockers: optStr(3000), nextSteps: optStr(3000), sharedWithClient: bool.default(false) });

export const timeOffSchema = z.object({ id: optId, userId: optId, kind: z.enum(["VACATION", "SICK", "PERSONAL", "TRAINING", "HOLIDAY", "OTHER"]), startDate: reqDate, endDate: reqDate, note: optStr(300) });

// ───────── communication ─────────
export const announcementSchema = z.object({ projectId: optId, title: str(200), body: str(10000), pinned: bool.default(false) });
export const meetingSchema = z.object({ id: optId, projectId: optId, title: str(200), date: dateTime, attendeeIds: ids.default([]), notes: optStr(50000) });
export const actionItemSchema = z.object({ meetingId: id, text: str(500), assigneeId: optId, dueDate: optDate, createTask: bool.default(false) });
export const decisionSchema = z.object({ projectId: optId, meetingId: optId, title: str(250), description: optStr(5000), rationale: optStr(5000), decidedAt: optDate });

export const reportFilterSchema = z.object({ from: optDate, to: optDate, projectId: optId, userId: optId, departmentId: optId, priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional().nullable(), category: z.string().regex(/^[A-Z_]{2,30}$/).optional(), supplierId: optId, q: z.string().max(100).optional() });

// ───────── saved views, handover, client feedback ─────────
export const savedViewSchema = z.object({ id: optId, name: str(60), query: z.string().max(2000).default(""), shared: bool.default(false) });
export const handoverSchema = z.object({ timeOffId: id, toUserId: id, taskIds: ids.refine((a) => a.length > 0, "Choose at least one task"), note: optStr(1000) });
export const clientFeedbackSchema = z.object({ projectId: id, rating: z.coerce.number().int().min(1, "Choose a rating").max(5), comment: optStr(2000) });
export const clientRequestSchema = z.object({ projectId: id, kind: z.enum(["CHANGE", "QUESTION", "ISSUE"]), title: str(200), description: optStr(5000) });
export const clientRequestReplySchema = z.object({ requestId: id, status: z.enum(["OPEN", "IN_PROGRESS", "DONE", "DECLINED"]), reply: optStr(5000) });
export const checklistTemplateSchema = z.object({
  id: optId,
  name: str(100),
  // One item per line in the form; blank lines are ignored.
  items: z.preprocess((v) => (typeof v === "string" ? v.split("\n") : v), z.array(z.string().trim().max(300, "Each item can be at most 300 characters")).transform((a) => a.filter(Boolean))).refine((a) => a.length > 0 && a.length <= 50, "Add between 1 and 50 items"),
});
export const applyChecklistSchema = z.object({ taskId: id, templateId: id });
export const retroItemSchema = z.object({ projectId: id, column: z.enum(["WENT_WELL", "IMPROVE", "IDEA"]), text: str(500) });
