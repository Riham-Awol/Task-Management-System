import { workloadBand } from "@/lib/calc/performance";
import { Badge } from "@/components/ui/badge";

const BAND = { over: ["red", "Over capacity"], high: ["amber", "High load"], balanced: ["green", "Balanced"], light: ["slate", "Light load"], unknown: ["slate", "No capacity set"] };

export function WorkloadBadge({ pct }) {
  const [tone, label] = BAND[workloadBand(pct)];
  return <Badge tone={tone}>{label}{pct !== null && pct !== undefined ? ` · ${pct}%` : ""}</Badge>;
}

/** Factual per-person metrics grid. No score, no ranking. */
export function MetricsGrid({ m }) {
  const items = [
    ["Assigned", m.assigned],
    ["Completed", m.completed],
    ["Completed on time", m.completedOnTime],
    ["Completed late", m.completedLate, m.completedLate ? "text-amber-700" : ""],
    ["Late — excused", m.completedLateExcused, "", "Dependency, client, management or scope delays — not attributed to the person"],
    ["Overdue now", m.overdue, m.overdue ? "text-red-600" : ""],
    ["Overdue — excused", m.overdueExcused, "", "Blocked by dependencies or external decisions"],
    ["Open", m.open],
    ["Awaiting review", m.awaitingReview],
    ["Reopened", m.reopened],
    ["On-time rate", m.onTimeRate === null ? "—" : `${m.onTimeRate}%`, "", "On time ÷ (on time + unexcused late)"],
    ["Avg. days to complete", m.avgCompletionDays ?? "—"],
    ["Hours logged", m.hoursLogged],
    ["Open estimated hours", m.openEstimatedHours],
  ];
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-4 lg:grid-cols-7">
      {items.map(([label, value, cls, title]) => (
        <div key={label} className="bg-white px-3 py-2.5" title={title}>
          <dt className="text-[11px] font-medium text-muted-foreground">{label}</dt>
          <dd className={`mt-0.5 text-lg font-semibold tabular-nums ${cls || ""}`}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
