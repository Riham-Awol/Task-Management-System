import { pageCtx, memberOptions } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { PageHeader } from "@/components/ui/misc";
import { Card, CardContent } from "@/components/ui/card";
import { Forbidden } from "@/components/app/forbidden";
import { ProjectForm } from "../project-form";
import { serialize } from "@/lib/utils";

export const metadata = { title: "New project" };

export default async function NewProjectPage({ params }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "project.create")) return <Forbidden />;
  const [clients, members, templates, customFields] = await Promise.all([
    prisma.client.findMany({ where: { orgId: ctx.orgId, archivedAt: null }, orderBy: { name: "asc" } }),
    memberOptions(ctx),
    prisma.projectTemplate.findMany({ where: { orgId: ctx.orgId }, orderBy: { name: "asc" } }),
    prisma.customFieldDefinition.findMany({ where: { orgId: ctx.orgId, entity: "PROJECT" }, orderBy: { order: "asc" } }),
  ]);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="New project" description="Set up the project, its team and financial baseline. All fields can be changed later." />
      <Card><CardContent className="pt-6">
        <ProjectForm orgSlug={ctx.org.slug} clients={clients.map((c) => ({ value: c.id, label: c.name }))} members={members} templates={serialize(templates)} customFields={serialize(customFields)} canFinance={hasPerm(ctx, "finance.manage")} baseCurrency={ctx.org.baseCurrency} />
      </CardContent></Card>
    </div>
  );
}
