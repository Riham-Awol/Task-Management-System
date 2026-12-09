import Link from "next/link";
import { FolderKanban, Plus } from "lucide-react";
import { pageCtx, str, memberOptions } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { projectsOverview } from "@/server/analytics";
import { PROJECT_STATUSES, HEALTH, PROJECT_TYPES } from "@/lib/constants";
import { PageHeader, EmptyState, Progress, AvatarStack } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { FilterBar } from "@/components/app/filters";
import { HealthBadge, ProjectStatusBadge, PriorityBadge } from "@/components/app/badges";
import { money, fmtDate } from "@/lib/utils";

export const metadata = { title: "Projects" };
const SORTS = {
  deadline: (a, b) => (a.deadline ? new Date(a.deadline) : Infinity) - (b.deadline ? new Date(b.deadline) : Infinity),
  name: (a, b) => a.name.localeCompare(b.name),
  progress: (a, b) => b.progress - a.progress,
  recent: (a, b) => new Date(b.lastActivityAt) - new Date(a.lastActivityAt),
  priority: (a, b) => ["URGENT", "HIGH", "MEDIUM", "LOW"].indexOf(a.priority) - ["URGENT", "HIGH", "MEDIUM", "LOW"].indexOf(b.priority),
};

export default async function ProjectsPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const sp = await searchParams;
  const [all, managers, clients] = await Promise.all([
    projectsOverview(ctx, { status: str(sp.status) }),
    memberOptions(ctx),
    prisma.client.findMany({ where: { orgId: ctx.orgId, archivedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const q = str(sp.q)?.toLowerCase();
  let projects = all.filter((p) => (!sp.health || p.health === sp.health) && (!sp.client || p.clientId === sp.client) && (!sp.manager || p.managerId === sp.manager) && (!sp.type || p.type === sp.type) && (!q || `${p.name} ${p.code} ${p.client?.name || ""}`.toLowerCase().includes(q)));
  projects.sort(SORTS[sp.sort] || SORTS.deadline);
  const base = `/o/${ctx.org.slug}`;
  const showFin = hasPerm(ctx, "finance.view");
  return (
    <div>
      <PageHeader title="Projects" description={`${all.length} active project${all.length === 1 ? "" : "s"} you can access`} actions={hasPerm(ctx, "project.create") && <Button asChild><Link href={`${base}/projects/new`}><Plus /> New project</Link></Button>} />
      <FilterBar className="mb-4" filters={[
        { name: "q", label: "Search projects…", type: "search" },
        { name: "status", label: "Status", options: Object.entries(PROJECT_STATUSES).map(([value, label]) => ({ value, label })) },
        { name: "health", label: "Health", options: Object.entries(HEALTH).map(([value, h]) => ({ value, label: h.label })) },
        { name: "type", label: "Type", options: Object.entries(PROJECT_TYPES).map(([value, label]) => ({ value, label })) },
        { name: "client", label: "Client", options: clients.map((c) => ({ value: c.id, label: c.name })) },
        { name: "manager", label: "Manager", options: managers },
        { name: "sort", label: "Sort", options: [{ value: "name", label: "Name" }, { value: "progress", label: "Progress" }, { value: "recent", label: "Recent activity" }, { value: "priority", label: "Priority" }] },
      ]} />
      {projects.length === 0 ? (
        <EmptyState icon={FolderKanban} title={all.length ? "No projects match these filters" : "No projects yet"} description={all.length ? "Try clearing a filter." : "Projects you create or are added to will appear here."} action={!all.length && hasPerm(ctx, "project.create") && <Button asChild><Link href={`${base}/projects/new`}><Plus /> Create your first project</Link></Button>} />
      ) : (
        <div className="overflow-hidden rounded-lg border bg-white">
          <Table>
            <THead><TR><TH>Project</TH><TH>Client</TH><TH>Status</TH><TH>Health</TH><TH>Priority</TH><TH>Progress</TH><TH>Deadline</TH><TH>Team</TH>{showFin && <TH className="text-right">Contract</TH>}</TR></THead>
            <TBody>
              {projects.map((p) => (
                <TR key={p.id}>
                  <TD><Link href={`${base}/projects/${p.id}`} className="font-medium text-slate-900 hover:text-primary">{p.name}</Link><div className="text-xs text-muted-foreground">{p.code} · {PROJECT_TYPES[p.type]}</div></TD>
                  <TD className="text-sm">{p.client?.name || <span className="text-muted-foreground">Internal</span>}</TD>
                  <TD><ProjectStatusBadge status={p.status} /></TD>
                  <TD><HealthBadge health={p.health} title={p.healthReasons.map((r) => r.message).join("\n")} /></TD>
                  <TD><PriorityBadge priority={p.priority} /></TD>
                  <TD className="min-w-32"><div className="flex items-center gap-2"><Progress value={p.progress} className="w-20" /><span className="text-xs tabular-nums text-muted-foreground">{p.progress}%</span></div><div className="mt-0.5 text-[11px] text-muted-foreground">{p.counts.done}/{p.counts.total} tasks{p.counts.overdue ? <span className="text-red-600"> · {p.counts.overdue} overdue</span> : null}</div></TD>
                  <TD className="whitespace-nowrap text-sm">{fmtDate(p.deadline)}</TD>
                  <TD><AvatarStack users={p.members.map((m) => m.user)} /></TD>
                  {showFin && <TD className="whitespace-nowrap text-right text-sm tabular-nums">{money(p.contractValue, p.currency)}</TD>}
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      )}
    </div>
  );
}
