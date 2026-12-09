import { pageCtx, loadProject } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { Card, CardContent } from "@/components/ui/card";
import { AuditList } from "@/components/app/audit-list";

const FINANCIAL = ["invoice.", "payment.", "expense.", "schedule.", "project.budget_change"];

export default async function ProjectActivityPage({ params, searchParams }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  const p = await loadProject(ctx, id);
  const sp = await searchParams;
  const take = Math.min(Number(sp.limit) || 100, 1000);
  const where = { orgId: ctx.orgId, projectId: p.id };
  if (!hasPerm(ctx, "finance.view")) where.NOT = FINANCIAL.map((f) => ({ action: { startsWith: f } }));
  const entries = await prisma.auditLog.findMany({ where, orderBy: { seq: "desc" }, take, include: { actor: { select: { name: true, avatarColor: true } } } });
  return (
    <Card>
      <CardContent className="pt-5">
        <AuditList entries={entries} />
        {entries.length === take && <a href={`?limit=${take + 200}`} className="mt-4 inline-block text-sm text-primary hover:underline">Load more</a>}
        {!hasPerm(ctx, "finance.view") && <p className="mt-4 text-xs text-muted-foreground">Financial activity is hidden for your role.</p>}
      </CardContent>
    </Card>
  );
}
