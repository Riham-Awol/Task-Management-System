import Link from "next/link";
import { pageCtx, str, projectOptions } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm, projectScope } from "@/lib/context";
import { PageHeader } from "@/components/ui/misc";
import { FilterBar } from "@/components/app/filters";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { fmtDate } from "@/lib/utils";

export const metadata = { title: "Documents" };

export default async function DocumentsPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const sp = await searchParams;
  const scope = projectScope(ctx);
  const or = [{ project: scope }, { task: { project: scope } }, { bug: { project: scope } }, { deliverable: { project: scope } }];
  if (hasPerm(ctx, "finance.view")) or.push({ expenseId: { not: null } }, { paymentId: { not: null } });
  else or.push({ expense: { submittedById: ctx.userId } });
  const where = { orgId: ctx.orgId, OR: or };
  const AND = [];
  if (str(sp.project)) AND.push({ OR: [{ projectId: sp.project }, { task: { projectId: sp.project } }, { bug: { projectId: sp.project } }, { deliverable: { projectId: sp.project } }, { expense: { projectId: sp.project } }] });
  if (str(sp.category)) AND.push({ category: sp.category });
  if (str(sp.q)) AND.push({ filename: { contains: sp.q, mode: "insensitive" } });
  if (AND.length) where.AND = AND;
  const [files, projects] = await Promise.all([
    prisma.attachment.findMany({ where, include: { uploadedBy: { select: { name: true } }, project: { select: { id: true, name: true } }, task: { select: { id: true, title: true, project: { select: { name: true } } } }, bug: { select: { id: true, title: true } }, expense: { select: { title: true } } }, orderBy: { createdAt: "desc" }, take: 500 }),
    projectOptions(ctx),
  ]);
  const size = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const base = `/o/${ctx.org.slug}`;
  return (
    <div>
      <PageHeader title="Documents" description="Every file you have access to across projects, tasks, bugs, deliverables and finance records. Upload project documents from a project’s Documents tab." />
      <FilterBar className="mb-4" filters={[{ name: "q", label: "Search file names…", type: "search" }, { name: "project", label: "Project", options: projects }, { name: "category", label: "Type", options: ["DOCUMENT", "ATTACHMENT", "EVIDENCE", "DELIVERABLE", "RECEIPT"].map((c) => ({ value: c, label: c.charAt(0) + c.slice(1).toLowerCase() })) }]} />
      <div className="overflow-hidden rounded-lg border bg-white">
        {files.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No files found.</p> : (
          <Table>
            <THead><TR><TH>File</TH><TH>Type</TH><TH>Belongs to</TH><TH>Size</TH><TH>Uploaded</TH></TR></THead>
            <TBody>{files.map((f) => (
              <TR key={f.id}>
                <TD><a href={`/api/files/${f.id}`} className="font-medium hover:text-primary">{f.filename}</a>{f.clientVisible && <Badge tone="indigo" className="ml-2">Client visible</Badge>}</TD>
                <TD><Badge tone="slate">{f.category.toLowerCase()}</Badge></TD>
                <TD className="text-sm">{f.task ? <Link className="hover:text-primary" href={`${base}/tasks/${f.task.id}`}>Task: {f.task.title}</Link> : f.bug ? <Link className="hover:text-primary" href={`${base}/qa/bugs/${f.bug.id}`}>Bug: {f.bug.title}</Link> : f.expense ? `Expense: ${f.expense.title}` : f.paymentId ? "Payment receipt" : f.project ? <Link className="hover:text-primary" href={`${base}/projects/${f.project.id}/documents`}>{f.project.name}</Link> : "—"}</TD>
                <TD className="text-sm tabular-nums">{size(f.size)}</TD>
                <TD className="text-xs text-muted-foreground">{f.uploadedBy.name} · {fmtDate(f.createdAt)}</TD>
              </TR>
            ))}</TBody>
          </Table>
        )}
      </div>
    </div>
  );
}
