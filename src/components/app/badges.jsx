import { Badge } from "@/components/ui/badge";
import { HEALTH, PROJECT_STATUSES, PRIORITIES, MILESTONE_STATUSES, INVOICE_STATUSES, SCHEDULE_STATUSES, EXPENSE_STATUSES, BUG_STATUSES, BUG_SEVERITIES, PAYMENT_STATUSES } from "@/lib/constants";
import { CheckCircle2, AlertTriangle, Clock, PauseCircle, Flag, XCircle } from "lucide-react";

const HEALTH_ICON = { HEALTHY: CheckCircle2, AT_RISK: AlertTriangle, DELAYED: Clock, ON_HOLD: PauseCircle, COMPLETED: Flag, CANCELLED: XCircle };

/** Status always carries icon + label, never color alone. */
export function HealthBadge({ health, title }) {
  const h = HEALTH[health] || HEALTH.HEALTHY;
  const Icon = HEALTH_ICON[health] || CheckCircle2;
  return <Badge tone={h.tone} title={title}><Icon className="size-3" />{h.label}</Badge>;
}

const PS_TONE = { PLANNING: "slate", IN_PROGRESS: "blue", ON_HOLD: "amber", TESTING: "purple", CLIENT_REVIEW: "indigo", COMPLETED: "green", DELIVERED: "green", CANCELLED: "red" };
export const ProjectStatusBadge = ({ status }) => <Badge tone={PS_TONE[status]}>{PROJECT_STATUSES[status]}</Badge>;

const PR_TONE = { LOW: "slate", MEDIUM: "blue", HIGH: "amber", URGENT: "red" };
export const PriorityBadge = ({ priority }) => <Badge tone={PR_TONE[priority]}>{PRIORITIES[priority]}</Badge>;

const MS_TONE = { DRAFT: "slate", SUBMITTED: "amber", AWAITING_CLIENT: "indigo", APPROVED: "green", REJECTED: "red" };
export const MilestoneBadge = ({ status }) => <Badge tone={MS_TONE[status]}>{MILESTONE_STATUSES[status]}</Badge>;

const INV_TONE = { DRAFT: "slate", SENT: "blue", PARTIALLY_PAID: "amber", PAID: "green", OVERDUE: "red", CANCELLED: "slate" };
export const InvoiceBadge = ({ status }) => <Badge tone={INV_TONE[status]}>{INVOICE_STATUSES[status]}</Badge>;

const SCH_TONE = { PENDING: "slate", PARTIALLY_PAID: "amber", PAID: "green", OVERDUE: "red", CANCELLED: "slate", REFUNDED: "purple" };
export const ScheduleBadge = ({ status }) => <Badge tone={SCH_TONE[status]}>{SCHEDULE_STATUSES[status]}</Badge>;

const EXP_TONE = { PENDING: "amber", APPROVED: "green", REJECTED: "red" };
export const ExpenseBadge = ({ status }) => <Badge tone={EXP_TONE[status]}>{EXPENSE_STATUSES[status]}</Badge>;

const PAY_TONE = { PENDING: "amber", CONFIRMED: "green", REFUNDED: "purple", CANCELLED: "slate" };
export const PaymentBadge = ({ status }) => <Badge tone={PAY_TONE[status]}>{PAYMENT_STATUSES[status]}</Badge>;

const BUG_TONE = { OPEN: "red", ASSIGNED: "amber", IN_PROGRESS: "blue", FIXED: "purple", RETESTING: "indigo", CLOSED: "green", REOPENED: "red" };
export const BugStatusBadge = ({ status }) => <Badge tone={BUG_TONE[status]}>{BUG_STATUSES[status]}</Badge>;
const SEV_TONE = { TRIVIAL: "slate", MINOR: "blue", MAJOR: "amber", CRITICAL: "red", BLOCKER: "red" };
export const SeverityBadge = ({ severity }) => <Badge tone={SEV_TONE[severity]}>{BUG_SEVERITIES[severity]}</Badge>;

export function TaskStatusBadge({ status }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-200">
      <span className="size-2 rounded-full" style={{ background: status.color }} />
      {status.name}
    </span>
  );
}
