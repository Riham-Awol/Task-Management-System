import { pageCtx } from "@/lib/page";
import { Card, CardContent } from "@/components/ui/card";
import { Forbidden } from "@/components/app/forbidden";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { listChecklistTemplates, canManageChecklists } from "@/server/checklist-templates";
import { ChecklistTemplateEditor, DeleteChecklistTemplate } from "@/components/tasks/checklist-templates";
import { serialize, fmtDate } from "@/lib/utils";

export const metadata = { title: "Checklist templates" };

export default async function ChecklistsPage({ params }) {
  const ctx = await pageCtx(params);
  if (!canManageChecklists(ctx)) return <Forbidden />;
  const list = serialize(await listChecklistTemplates(ctx));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">Reusable checklists, such as a release or client hand-off checklist, that anyone can add to a task.</p><ChecklistTemplateEditor orgSlug={ctx.org.slug} /></div>
      <Card><CardContent className="p-0">
        {list.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No checklist templates yet.</p> : (
          <Table><THead><TR><TH>Checklist</TH><TH className="text-right">Items</TH><TH>Updated</TH><TH /></TR></THead>
            <TBody>{list.map((t) => (
              <TR key={t.id}>
                <TD><div className="font-medium">{t.name}</div><div className="line-clamp-1 text-xs text-muted-foreground">{t.items.slice(0, 4).join(" · ")}{t.items.length > 4 ? " …" : ""}</div></TD>
                <TD className="text-right tabular-nums">{t.items.length}</TD>
                <TD className="text-xs text-muted-foreground">{fmtDate(t.updatedAt)}</TD>
                <TD className="whitespace-nowrap text-right"><ChecklistTemplateEditor orgSlug={ctx.org.slug} template={t} /><DeleteChecklistTemplate orgSlug={ctx.org.slug} template={t} /></TD>
              </TR>
            ))}</TBody></Table>
        )}
      </CardContent></Card>
    </div>
  );
}
