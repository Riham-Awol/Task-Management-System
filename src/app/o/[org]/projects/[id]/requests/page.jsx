import { notFound } from "next/navigation";
import { pageCtx, loadProject } from "@/lib/page";
import { listClientRequests, canHandleRequests } from "@/server/client-requests";
import { ClientRequestInbox } from "@/components/projects/client-requests";
import { serialize } from "@/lib/utils";

export const metadata = { title: "Client requests" };

export default async function ProjectRequestsPage({ params }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  const p = await loadProject(ctx, id);
  if (!p.clientId) notFound();
  const requests = await listClientRequests(ctx, p.id);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Changes, questions and problems the client raised in the portal. Replies and status changes are visible to the client; linked tasks and change requests are not.</p>
      <ClientRequestInbox requests={serialize(requests)} orgSlug={ctx.org.slug} canHandle={canHandleRequests(ctx, p)} portalEnabled={p.clientPortalEnabled} />
    </div>
  );
}
