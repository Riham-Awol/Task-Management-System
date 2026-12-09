import Link from "next/link";
import { pageCtx } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm, projectScope, taskScope } from "@/lib/context";
import { PageHeader } from "@/components/ui/misc";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Forbidden } from "@/components/app/forbidden";
import { RestoreButton } from "./restore";
import { fmtDate } from "@/lib/utils";

export const metadata = { title: "Archive" };

export default async function ArchivePage({ params }) {
  const ctx = await pageCtx(params);
  const canProjects = hasPerm(ctx, "project.delete") || hasPerm(ctx, "project.edit");
  const canClients = hasPerm(ctx, "client.manage");
  if (!canProjects && !canClients) return <Forbidden />;
  const [projects, tasks, clients] = await Promise.all([
    canProjects ? prisma.project.findMany({ where: projectScope(ctx, { archivedAt: { not: null } }), orderBy: { archivedAt: "desc" } }) : [],
    canProjects ? prisma.task.findMany({ where: taskScope(ctx, { archivedAt: { not: null } }), include: { project: { select: { code: true, name: true } } }, orderBy: { archivedAt: "desc" }, take: 200 }) : [],
    canClients ? prisma.client.findMany({ where: { orgId: ctx.orgId, archivedAt: { not: null } }, orderBy: { archivedAt: "desc" } }) : [],
  ]);
  const base = `/o/${ctx.org.slug}`;
  const Section = ({ title, items, render }) => (
    <Card>
      <CardHeader><CardTitle>{title} ({items.length})</CardTitle></CardHeader>
      <CardContent>{items.length === 0 ? <p className="text-sm text-muted-foreground">Nothing archived.</p> : <ul className="divide-y">{items.map(render)}</ul>}</CardContent>
    </Card>
  );
  return (
    <div className="space-y-6">
      <PageHeader title="Archive" description="Archived records keep their full history and financial data. Restore them at any time." />
      {canProjects && <Section title="Projects" items={projects} render={(p) => <li key={p.id} className="flex items-center justify-between gap-2 py-2 text-sm"><span><Link className="font-medium hover:text-primary" href={`${base}/projects/${p.id}`}>{p.name}</Link> <span className="text-xs text-muted-foreground">archived {fmtDate(p.archivedAt)}</span></span><RestoreButton orgSlug={ctx.org.slug} kind="project" id={p.id} /></li>} />}
      {canProjects && <Section title="Tasks" items={tasks} render={(t) => <li key={t.id} className="flex items-center justify-between gap-2 py-2 text-sm"><span><Link className="font-medium hover:text-primary" href={`${base}/tasks/${t.id}`}>{t.project.code}-{t.number} {t.title}</Link> <span className="text-xs text-muted-foreground">{t.project.name} · archived {fmtDate(t.archivedAt)}</span></span><RestoreButton orgSlug={ctx.org.slug} kind="task" id={t.id} /></li>} />}
      {canClients && <Section title="Clients" items={clients} render={(c) => <li key={c.id} className="flex items-center justify-between gap-2 py-2 text-sm"><span><Link className="font-medium hover:text-primary" href={`${base}/clients/${c.id}`}>{c.name}</Link> <span className="text-xs text-muted-foreground">archived {fmtDate(c.archivedAt)}</span></span><RestoreButton orgSlug={ctx.org.slug} kind="client" id={c.id} /></li>} />}
    </div>
  );
}
