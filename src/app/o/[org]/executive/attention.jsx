"use client";
import { useState } from "react";
import Link from "next/link";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DELAY_CATEGORIES } from "@/lib/constants";
import { money, fmtDate } from "@/lib/utils";
import { cn } from "@/lib/utils";

export function AttentionCenter({ items }) {
  const sections = [
    { key: "overdueTasks", label: "Overdue tasks", render: (t) => <Row href={t.href} title={`${t.code} ${t.title}`} sub={`${t.project} · ${t.assignees.join(", ") || "Unassigned"}`} right={<><Badge tone="red">{t.daysOverdue}d overdue</Badge>{t.delay && <Badge tone="slate">{DELAY_CATEGORIES[t.delay]}</Badge>}</>} /> },
    { key: "missedMilestones", label: "Missed milestones", render: (m) => <Row href={m.href} title={m.title} sub={m.project} right={<Badge tone="red">Due {fmtDate(m.deadline)}</Badge>} /> },
    { key: "overBudget", label: "Over budget", render: (p) => <Row href={p.href} title={p.name} sub={`${money(p.actualCost, p.currency)} spent of ${money(p.budget, p.currency)}`} right={<Badge tone="red">{p.utilization}%</Badge>} /> },
    { key: "unpaidInvoices", label: "Unpaid invoices", render: (i) => <Row href={i.href} title={i.number} sub={`${i.client} · due ${fmtDate(i.dueDate)}`} right={<Badge tone={i.status === "OVERDUE" ? "red" : "amber"}>{money(i.balance, i.currency)}</Badge>} /> },
    { key: "pendingExpenses", label: "Pending expenses", render: (e) => <Row href={e.href} title={e.title} sub={`${e.project} · ${e.category}`} right={<Badge tone="amber">{money(e.amount, e.currency)}</Badge>} /> },
    { key: "unassignedTasks", label: "Unassigned tasks", render: (t) => <Row href={t.href} title={t.title} sub={`${t.project}${t.dueDate ? ` · due ${fmtDate(t.dueDate)}` : ""}`} /> },
    { key: "idleProjects", label: "Inactive projects", render: (p) => <Row href={p.href} title={p.name} right={<Badge tone="amber">No activity for {p.days}d</Badge>} /> },
    { key: "clientApprovals", label: "Pending client approvals", render: (a) => <Row href={a.href} title={a.title} sub={`${a.kind} · ${a.project}`} /> },
  ];
  const first = sections.find((s) => items[s.key].length)?.key || "overdueTasks";
  const [tab, setTab] = useState(first);
  const cur = sections.find((s) => s.key === tab);
  const list = items[tab];
  return (
    <Card>
      <CardHeader><CardTitle>Attention center</CardTitle></CardHeader>
      <CardContent>
        <div className="mb-4 flex flex-wrap gap-2">
          {sections.map((s) => (
            <button key={s.key} onClick={() => setTab(s.key)} className={cn("rounded-full border px-3 py-1 text-xs font-medium", tab === s.key ? "border-primary bg-primary text-white" : "bg-white text-slate-700 hover:bg-muted")}>
              {s.label} <span className={cn("ml-1 tabular-nums", tab !== s.key && items[s.key].length && "text-red-600")}>{items[s.key].length}</span>
            </button>
          ))}
        </div>
        {list.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">Nothing in “{cur.label}”.</p> : <ul className="divide-y rounded-md border">{list.slice(0, 50).map((x) => <li key={x.id}>{cur.render(x)}</li>)}</ul>}
        {list.length > 50 && <p className="mt-2 text-xs text-muted-foreground">Showing 50 of {list.length}.</p>}
      </CardContent>
    </Card>
  );
}

function Row({ href, title, sub, right }) {
  return (
    <Link href={href} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm hover:bg-muted/60">
      <div className="min-w-0"><div className="truncate font-medium">{title}</div>{sub && <div className="truncate text-xs text-muted-foreground">{sub}</div>}</div>
      {right && <div className="flex shrink-0 gap-1.5">{right}</div>}
    </Link>
  );
}
