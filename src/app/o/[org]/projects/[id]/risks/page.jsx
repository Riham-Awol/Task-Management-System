import { pageCtx, loadProject } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { RiskRegister } from "@/components/qa/risks-changes";
import { serialize } from "@/lib/utils";

export default async function ProjectRisksPage({ params }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  const p = await loadProject(ctx, id);
  const risks = await prisma.risk.findMany({ where: { projectId: p.id }, orderBy: [{ status: "asc" }, { createdAt: "desc" }] });
  const names = Object.fromEntries(p.members.map((m) => [m.userId, m.user.name]));
  const canManage = hasPerm(ctx, "project.edit") || hasPerm(ctx, "milestone.manage") || p.managerId === ctx.userId;
  return <RiskRegister risks={serialize(risks.map((r) => ({ ...r, ownerName: names[r.ownerId] })))} orgSlug={ctx.org.slug} projectId={p.id} members={p.members.map((m) => ({ value: m.userId, label: m.user.name }))} canManage={canManage} />;
}
