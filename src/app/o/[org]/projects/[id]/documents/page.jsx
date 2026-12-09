import { pageCtx, loadProject } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { FileList, UploadButton } from "@/components/app/files";
import { serialize } from "@/lib/utils";

export default async function ProjectDocumentsPage({ params }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  const p = await loadProject(ctx, id);
  const files = await prisma.attachment.findMany({ where: { orgId: ctx.orgId, OR: [{ projectId: p.id }, { task: { projectId: p.id } }, { deliverable: { projectId: p.id } }, { bug: { projectId: p.id } }] }, include: { uploadedBy: { select: { name: true } }, task: { select: { title: true } } }, orderBy: { createdAt: "desc" } });
  const canManage = hasPerm(ctx, "document.manage") || p.managerId === ctx.userId;
  const docs = files.filter((f) => f.projectId && !f.taskId && !f.bugId && !f.expenseId && !f.paymentId);
  const other = files.filter((f) => !docs.includes(f));
  const folders = {};
  for (const f of docs) (folders[f.folder || "General"] ||= []).push(f);
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2"><CardTitle>Project documents</CardTitle>{canManage && <UploadButton orgSlug={ctx.org.slug} target={{ projectId: p.id }} category="DOCUMENT" label="Upload documents" clientVisibleOption={p.clientPortalEnabled} />}</CardHeader>
        <CardContent className="space-y-5">
          {docs.length === 0 && <p className="text-sm text-muted-foreground">No project documents yet. Upload specs, contracts, designs or handover documents (PDF, Office, images, ZIP; max 10 MB).</p>}
          {Object.entries(folders).map(([folder, list]) => (
            <div key={folder}><h4 className="mb-2 text-xs font-semibold uppercase text-muted-foreground">{folder}</h4><FileList files={serialize(list)} orgSlug={ctx.org.slug} canManage={canManage} showVisibility={p.clientPortalEnabled} /></div>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Files attached to tasks, bugs and deliverables</CardTitle></CardHeader>
        <CardContent><FileList files={serialize(other)} orgSlug={ctx.org.slug} canManage={false} empty="No other files." /></CardContent>
      </Card>
    </div>
  );
}
