import { pageCtx, str, dateParam, memberOptions, projectOptions } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { verifyAuditChain } from "@/lib/audit";
import { PageHeader, Alert } from "@/components/ui/misc";
import { FilterBar } from "@/components/app/filters";
import { Forbidden } from "@/components/app/forbidden";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { AuditDetail } from "./detail";
import { fmtDateTime, serialize } from "@/lib/utils";

export const metadata = { title: "Audit trail" };

export default async function AuditPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "audit.view")) return <Forbidden message="The audit trail is restricted to authorized administrators." />;
  const sp = await searchParams;
  const where = { orgId: ctx.orgId };
  if (str(sp.actor)) where.actorId = sp.actor;
  if (str(sp.project)) where.projectId = sp.project;
  if (str(sp.entity)) where.entityType = sp.entity;
  if (str(sp.q)) where.OR = [{ summary: { contains: sp.q, mode: "insensitive" } }, { action: { contains: sp.q, mode: "insensitive" } }];
  if (sp.from || sp.to) where.createdAt = { ...(dateParam(sp.from) ? { gte: dateParam(sp.from) } : {}), ...(dateParam(sp.to, true) ? { lte: dateParam(sp.to, true) } : {}) };
  const page = Math.max(1, Number(sp.page) || 1);
  const [rows, total, members, projects, entities, chain] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { seq: "desc" }, take: 100, skip: (page - 1) * 100, include: { actor: { select: { name: true } } } }),
    prisma.auditLog.count({ where }),
    memberOptions(ctx, { staffOnly: false }),
    projectOptions(ctx, { includeArchived: true }),
    prisma.auditLog.findMany({ where: { orgId: ctx.orgId }, distinct: ["entityType"], select: { entityType: true } }),
    sp.verify === "1" ? verifyAuditChain(prisma, ctx.orgId) : null,
  ]);
  return (
    <div className="space-y-4">
      <PageHeader title="Audit trail" description="Append-only, hash-chained record of every significant change. Entries cannot be edited or deleted through the application or directly in the database." actions={<a href="?verify=1" className="text-sm text-primary hover:underline">Verify integrity</a>} />
      {chain && (chain.valid ? <Alert tone="green" title="Chain verified">All {chain.checked} entries are intact: sequence is continuous and every hash matches its content and predecessor.</Alert> : <Alert tone="red" title="Integrity problem detected">The chain breaks at entry #{chain.brokenAt}. Investigate database-level access immediately.</Alert>)}
      <FilterBar filters={[{ name: "q", label: "Search…", type: "search" }, { name: "actor", label: "User", options: members }, { name: "project", label: "Project", options: projects }, { name: "entity", label: "Entity", options: entities.map((e) => ({ value: e.entityType, label: e.entityType })) }, { name: "from", label: "From", type: "date" }, { name: "to", label: "To", type: "date" }]} />
      <div className="overflow-hidden rounded-lg border bg-white">
        <Table>
          <THead><TR><TH>#</TH><TH>When</TH><TH>User</TH><TH>Action</TH><TH>Summary</TH><TH>IP</TH><TH /></TR></THead>
          <TBody>{rows.map((r) => (
            <TR key={r.id}>
              <TD className="font-mono text-xs text-muted-foreground">{r.seq}</TD>
              <TD className="whitespace-nowrap text-xs">{fmtDateTime(r.createdAt)}</TD>
              <TD className="text-sm">{r.actor?.name || "System"}</TD>
              <TD><code className="text-xs">{r.action}</code></TD>
              <TD className="max-w-lg text-sm">{r.summary}</TD>
              <TD className="font-mono text-xs text-muted-foreground">{r.ip || "—"}</TD>
              <TD>{(r.before || r.after) && <AuditDetail entry={serialize(r)} />}</TD>
            </TR>
          ))}</TBody>
        </Table>
        {rows.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">No entries match.</p>}
      </div>
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>{total} entries</span>
        <span className="flex gap-3">{page > 1 && <a className="text-primary" href={`?${new URLSearchParams({ ...sp, page: String(page - 1) })}`}>← Newer</a>}{page * 100 < total && <a className="text-primary" href={`?${new URLSearchParams({ ...sp, page: String(page + 1) })}`}>Older →</a>}</span>
      </div>
    </div>
  );
}
