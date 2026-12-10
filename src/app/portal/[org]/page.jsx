import Link from "next/link";
import { FolderKanban } from "lucide-react";
import { portalCtx } from "@/lib/portal-context";
import { portalProjects } from "@/server/portal";
import { Card, CardContent } from "@/components/ui/card";
import { Progress, HeroBanner, HeroStat, EmptyState } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { ProjectStatusBadge } from "@/components/app/badges";
import { fmtDate } from "@/lib/utils";

export default async function PortalHome({ params }) {
  const ctx = await portalCtx(params);
  const projects = await portalProjects(ctx);
  const awaiting = projects.reduce((n, p) => n + (p.awaiting || 0), 0);
  const doneTasks = projects.reduce((n, p) => n + p.progress.done, 0);
  const totalTasks = projects.reduce((n, p) => n + p.progress.total, 0);
  return (
    <div>
      <HeroBanner
        eyebrow={`Client portal · ${ctx.org.name}`}
        title={`Welcome, ${ctx.user.name.split(" ")[0]}.`}
        highlight="Here's your project status."
        description="Review progress, approve deliverables and message your project manager."
      >
        {projects.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
            <HeroStat highlight label="Shared projects" value={projects.length} hint={projects.length === 1 ? "Project you can follow" : "Projects you can follow"} />
            <HeroStat label="Awaiting your review" value={awaiting} hint={awaiting ? "Milestones or deliverables to approve" : "Nothing waiting on you"} />
            <div className="col-span-2 lg:col-span-1"><HeroStat label="Tasks completed" value={`${doneTasks}`} hint={`of ${totalTasks} tasks across your projects`} /></div>
          </div>
        )}
      </HeroBanner>
      <h2 className="mb-4 mt-8 text-lg font-bold text-navy">Your projects</h2>
      {projects.length === 0 ? (
        <EmptyState icon={FolderKanban} title="No shared projects yet" description="When your project team shares a project with you, it will appear here." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {projects.map((p) => (
            <Link key={p.id} href={`/portal/${ctx.org.slug}/projects/${p.id}`} className="block min-w-0">
              <Card className="group h-full transition duration-300 hover:-translate-y-1 hover:shadow-[0_24px_48px_-28px_rgba(118,36,63,0.45)]">
                <CardContent className="space-y-3 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-linear-to-br from-primary to-[#a33a5e] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]"><FolderKanban className="size-5" /></span><div className="min-w-0"><div className="text-xs text-muted-foreground">{p.code}</div><div className="truncate font-semibold text-navy group-hover:text-primary">{p.name}</div></div></div>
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
