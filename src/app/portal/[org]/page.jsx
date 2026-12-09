import Link from "next/link";
import { FolderKanban } from "lucide-react";
import { portalCtx } from "@/lib/portal-context";
import { portalProjects } from "@/server/portal";
import { Card, CardContent } from "@/components/ui/card";
import { Progress, PageHeader, EmptyState } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { ProjectStatusBadge } from "@/components/app/badges";
import { fmtDate } from "@/lib/utils";

export default async function PortalHome({ params }) {
  const ctx = await portalCtx(params);
  const projects = await portalProjects(ctx);
  return (
    <div>
      <PageHeader title={`Welcome, ${ctx.user.name.split(" ")[0]}`} description="Projects shared with you. Review progress, approve deliverables and message your project manager." />
      {projects.length === 0 ? (
        <EmptyState icon={FolderKanban} title="No shared projects yet" description="When your project team shares a project with you, it will appear here." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {projects.map((p) => (
            <Link key={p.id} href={`/portal/${ctx.org.slug}/projects/${p.id}`}>
              <Card className="h-full transition hover:border-indigo-300 hover:shadow-md">
                <CardContent className="space-y-3 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div><div className="text-xs text-muted-foreground">{p.code}</div><div className="font-semibold">{p.name}</div></div>
                    <ProjectStatusBadge status={p.status} />
                  </div>
                  <div><div className="mb-1 flex justify-between text-xs"><span>Progress</span><span className="tabular-nums">{p.progress.pct}% · {p.progress.done}/{p.progress.total} tasks</span></div><Progress value={p.progress.pct} /></div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span>Deadline: {fmtDate(p.deadline)}</span>
                    {p.manager && <span>PM: {p.manager.name}</span>}
                    {p.awaiting > 0 && <Badge tone="amber">{p.awaiting} awaiting your review</Badge>}
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
