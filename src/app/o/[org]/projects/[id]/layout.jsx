import Link from "next/link";
import { ChevronLeft, Archive } from "lucide-react";
import { pageCtx, loadProject } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { canEditProject } from "@/server/projects";
import { ProjectStatusBadge, PriorityBadge } from "@/components/app/badges";
import { Badge } from "@/components/ui/badge";
import { TabNav } from "@/components/app/filters";
import { PROJECT_TYPES } from "@/lib/constants";
import { openRequestCount } from "@/server/client-requests";

export async function generateMetadata({ params }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  const p = await loadProject(ctx, id);
  return { title: p.name };
}

export default async function ProjectLayout({ children, params }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  const p = await loadProject(ctx, id);
  const base = `/o/${ctx.org.slug}/projects/${p.id}`;
  const openRequests = p.clientId ? await openRequestCount(ctx, p.id) : 0;
  const tabs = [
    { href: base, label: "Overview" },
    { href: `${base}/updates`, label: "Updates" },
    { href: `${base}/tasks`, label: "Tasks" },
    { href: `${base}/milestones`, label: "Milestones" },
    { href: `${base}/team`, label: "Team" },
    hasPerm(ctx, "finance.view") && { href: `${base}/finance`, label: "Finance" },
    { href: `${base}/documents`, label: "Documents" },
    { href: `${base}/discussion`, label: "Discussion" },
    { href: `${base}/qa`, label: "QA" },
    { href: `${base}/risks`, label: "Risks" },
    { href: `${base}/changes`, label: "Change requests" },
    p.clientId && { href: `${base}/requests`, label: "Client requests", count: openRequests },
    { href: `${base}/retro`, label: "Retro" },
    { href: `${base}/activity`, label: "Activity" },
    canEditProject(ctx, p) && { href: `${base}/settings`, label: "Settings" },
  ].filter(Boolean);
  return (
    <div>
      <Link href={`/o/${ctx.org.slug}/projects`} className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ChevronLeft className="size-3" /> Projects</Link>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-xl font-semibold tracking-tight">{p.name}</h1>
        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-600">{p.code}</span>
        <ProjectStatusBadge status={p.status} />
        <PriorityBadge priority={p.priority} />
        <span className="text-sm text-muted-foreground">{PROJECT_TYPES[p.type]}{p.client ? ` · ${p.client.name}` : " · Internal"}</span>
        {p.archivedAt && <Badge tone="slate"><Archive className="size-3" />Archived</Badge>}
        {p.clientPortalEnabled && <Badge tone="indigo">Shared with client</Badge>}
      </div>
      <TabNav tabs={tabs} />
      {children}
    </div>
  );
}
