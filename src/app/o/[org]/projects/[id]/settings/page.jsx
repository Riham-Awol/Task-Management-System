import { pageCtx, loadProject, memberOptions } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { canEditProject } from "@/server/projects";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Forbidden } from "@/components/app/forbidden";
import { ProjectForm } from "../../project-form";
import { DangerZone } from "./danger";
import { serialize } from "@/lib/utils";

export default async function ProjectSettingsPage({ params }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  const p = await loadProject(ctx, id);
  if (!canEditProject(ctx, p)) return <Forbidden />;
  const [clients, members, customFields] = await Promise.all([
    prisma.client.findMany({ where: { orgId: ctx.orgId }, orderBy: { name: "asc" } }),
    memberOptions(ctx),
    prisma.customFieldDefinition.findMany({ where: { orgId: ctx.orgId, entity: "PROJECT" }, orderBy: { order: "asc" } }),
  ]);
  return (
    <div className="max-w-3xl space-y-6">
      <Card><CardHeader><CardTitle>Project details</CardTitle></CardHeader><CardContent><ProjectForm orgSlug={ctx.org.slug} project={serialize(p)} clients={clients.map((c) => ({ value: c.id, label: c.name }))} members={members} customFields={serialize(customFields)} canFinance={hasPerm(ctx, "finance.manage")} baseCurrency={ctx.org.baseCurrency} /></CardContent></Card>
      <Card>
        <CardHeader><CardTitle>Templates, archive & deletion</CardTitle><CardDescription>Archived projects are read-only and hidden from active lists. Deletion is only possible for projects without financial records.</CardDescription></CardHeader>
        <CardContent><DangerZone orgSlug={ctx.org.slug} project={{ id: p.id, name: p.name, archived: !!p.archivedAt }} canTemplate={hasPerm(ctx, "project.create")} canDelete={hasPerm(ctx, "project.delete")} /></CardContent>
      </Card>
    </div>
  );
}
