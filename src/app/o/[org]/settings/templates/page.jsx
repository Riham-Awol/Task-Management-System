import { pageCtx } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { Card, CardContent } from "@/components/ui/card";
import { Forbidden } from "@/components/app/forbidden";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { TemplateEditor, DeleteTemplate } from "../forms";
import { PROJECT_TYPES } from "@/lib/constants";
import { serialize, fmtDate } from "@/lib/utils";

export default async function TemplatesPage({ params }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "project.create")) return <Forbidden />;
  const list = await prisma.projectTemplate.findMany({ where: { orgId: ctx.orgId }, orderBy: { name: "asc" } });
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><p className="text-sm text-muted-foreground">Templates pre-create milestones and tasks when a project is created.</p><TemplateEditor orgSlug={ctx.org.slug} /></div>
      <Card><CardContent className="p-0">
        {list.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No templates yet.</p> : (
          <Table><THead><TR><TH>Template</TH><TH>Type</TH><TH className="text-right">Milestones</TH><TH className="text-right">Tasks</TH><TH>Created</TH><TH /></TR></THead>
            <TBody>{list.map((t) => {
              const ms = t.data?.milestones || [];
              const tasks = (t.data?.tasks || []).length + ms.reduce((s, m) => s + (m.tasks || []).length, 0);
              return <TR key={t.id}><TD><div className="font-medium">{t.name}</div><div className="text-xs text-muted-foreground">{t.description}</div></TD><TD className="text-sm">{PROJECT_TYPES[t.type]}</TD><TD className="text-right">{ms.length}</TD><TD className="text-right">{tasks}</TD><TD className="text-xs text-muted-foreground">{fmtDate(t.createdAt)}</TD><TD className="whitespace-nowrap text-right"><TemplateEditor orgSlug={ctx.org.slug} template={serialize(t)} /><DeleteTemplate orgSlug={ctx.org.slug} id={t.id} /></TD></TR>;
            })}</TBody></Table>
        )}
      </CardContent></Card>
    </div>
  );
}
