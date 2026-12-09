import { pageCtx, loadProject } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { ChangeRequests } from "@/components/qa/risks-changes";
import { serialize } from "@/lib/utils";

export default async function ProjectChangesPage({ params }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  const p = await loadProject(ctx, id);
  const items = await prisma.changeRequest.findMany({ where: { projectId: p.id }, orderBy: { createdAt: "desc" } });
  const names = Object.fromEntries((await prisma.user.findMany({ where: { id: { in: items.map((i) => i.decidedById).filter(Boolean) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const isPM = p.managerId === ctx.userId;
  return <ChangeRequests items={serialize(items.map((i) => ({ ...i, decidedByName: names[i.decidedById] })))} orgSlug={ctx.org.slug} projectId={p.id} currency={p.currency} canCreate={hasPerm(ctx, "project.edit") || isPM || hasPerm(ctx, "qa.manage")} canDecide={hasPerm(ctx, "project.edit") || isPM} canApplyBudget={hasPerm(ctx, "finance.manage")} />;
}
