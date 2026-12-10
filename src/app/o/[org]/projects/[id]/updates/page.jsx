import { pageCtx, loadProject } from "@/lib/page";
import { listStatusUpdates, canPostStatusUpdate, daysSinceUpdate } from "@/server/status-updates";
import { StatusUpdates } from "@/components/projects/status-updates";
import { serialize } from "@/lib/utils";

export const metadata = { title: "Status updates" };

export default async function ProjectUpdatesPage({ params }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  const p = await loadProject(ctx, id);
  const updates = await listStatusUpdates(ctx, p.id);
  const active = !["COMPLETED", "DELIVERED", "CANCELLED"].includes(p.status) && !p.archivedAt;
  return (
    <StatusUpdates
      updates={serialize(updates)}
      orgSlug={ctx.org.slug}
      projectId={p.id}
      canPost={canPostStatusUpdate(ctx, p)}
      portalEnabled={!!(p.clientId && p.clientPortalEnabled)}
      staleDays={active ? daysSinceUpdate(updates[0]) : null}
    />
  );
}
