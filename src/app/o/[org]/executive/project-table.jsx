"use client";
import { useState, useMemo, Fragment } from "react";
import Link from "next/link";
import { ArrowUpDown, ChevronDown, ChevronRight } from "lucide-react";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { HealthBadge, ProjectStatusBadge } from "@/components/app/badges";
import { Progress, Avatar } from "@/components/ui/misc";
import { money, fmtDate } from "@/lib/utils";

const HEALTH_RANK = { DELAYED: 0, AT_RISK: 1, ON_HOLD: 2, HEALTHY: 3, COMPLETED: 4, CANCELLED: 5 };
const SEV = { critical: "text-red-700", warning: "text-amber-700", info: "text-slate-600" };

export function ProjectTable({ projects, base, showFinance }) {
  const [sort, setSort] = useState({ key: "health", dir: 1 });
  const [open, setOpen] = useState(null);
  const cols = [
    ["name", "Project", (p) => p.name.toLowerCase()],
    ["client", "Client", (p) => p.client?.name || ""],
    ["manager", "Manager", (p) => p.manager?.name || ""],
    ["status", "Status", (p) => p.status],
    ["health", "Health", (p) => HEALTH_RANK[p.health]],
    ["progress", "Progress", (p) => p.progress],
    ["deadline", "Deadline", (p) => (p.deadline ? new Date(p.deadline).getTime() : Infinity)],
    ["overdue", "Overdue", (p) => p.counts.overdue],
    ...(showFinance ? [["budget", "Budget used", (p) => p.budgetUtilization ?? -1], ["payment", "Payment", (p) => p.paymentStatus]] : []),
  ];
  const rows = useMemo(() => {
    const fn = cols.find((c) => c[0] === sort.key)[2];
    return [...projects].sort((a, b) => (fn(a) > fn(b) ? 1 : fn(a) < fn(b) ? -1 : 0) * sort.dir);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects, sort]);
  if (!projects.length) return <p className="px-5 pb-5 text-sm text-muted-foreground">No projects match these filters.</p>;
  return (
    <Table>
      <THead><TR>
        <TH className="w-6" />
        {cols.map(([k, label]) => (
          <TH key={k}><button className="inline-flex items-center gap-1 uppercase" onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? -s.dir : 1 }))}>{label}<ArrowUpDown className="size-3 opacity-50" /></button></TH>
        ))}
      </TR></THead>
      <TBody>
        {rows.map((p) => (
          <Fragment key={p.id}>
            <TR key={p.id}>
              <TD><button aria-label="Show health reasons" onClick={() => setOpen(open === p.id ? null : p.id)} className="text-muted-foreground">{open === p.id ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}</button></TD>
              <TD><Link href={`${base}/projects/${p.id}`} className="font-medium hover:text-primary">{p.name}</Link><div className="text-xs text-muted-foreground">{p.code}</div></TD>
              <TD className="text-sm">{p.client?.name || "Internal"}</TD>
              <TD>{p.manager ? <span className="flex items-center gap-1.5 text-sm"><Avatar name={p.manager.name} color={p.manager.avatarColor} size={20} />{p.manager.name}</span> : <span className="text-xs text-muted-foreground">Unassigned</span>}</TD>
              <TD><ProjectStatusBadge status={p.status} /></TD>
              <TD><HealthBadge health={p.health} title={p.healthReasons.map((r) => r.message).join("\n")} /></TD>
              <TD className="min-w-28"><div className="flex items-center gap-2"><Progress value={p.progress} className="w-16" /><span className="text-xs tabular-nums">{p.progress}%</span></div></TD>
              <TD className="whitespace-nowrap text-sm">{fmtDate(p.deadline)}</TD>
              <TD className={p.counts.overdue ? "font-medium text-red-600" : "text-muted-foreground"}>{p.counts.overdue}</TD>
              {showFinance && <TD className={p.budgetUtilization > 100 ? "font-medium text-red-600" : p.budgetUtilization > 90 ? "text-amber-700" : ""}>{p.budgetUtilization === null ? "—" : `${p.budgetUtilization}%`}</TD>}
              {showFinance && <TD className="whitespace-nowrap text-sm">{p.paymentStatus}{p.fin?.outstanding > 0 && <div className="text-xs text-muted-foreground">{money(p.fin.outstanding, p.currency)} due</div>}</TD>}
            </TR>
            {open === p.id && (
              <TR key={p.id + "-r"} className="bg-slate-50/60 hover:bg-slate-50/60">
                <TD />
                <TD colSpan={cols.length}>
                  <div className="text-xs font-medium text-muted-foreground">Why this health status</div>
                  <ul className="mt-1 space-y-0.5 text-sm">{p.healthReasons.map((r, i) => <li key={i} className={SEV[r.severity] || ""}>• {r.message}</li>)}</ul>
                  <div className="mt-2 text-xs text-muted-foreground">Tasks: {p.counts.done}/{p.counts.total} done · {p.counts.unassigned} unassigned · {p.milestonesPending} milestone approvals pending</div>
                </TD>
              </TR>
            )}
          </Fragment>
        ))}
      </TBody>
    </Table>
  );
}
