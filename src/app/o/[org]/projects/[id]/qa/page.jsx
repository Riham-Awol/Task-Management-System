import { pageCtx, loadProject } from "@/lib/page";
import { loadQa } from "@/lib/qa-page";
import { QaWorkspace } from "@/components/qa/qa-workspace";

export default async function ProjectQaPage({ params }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  const p = await loadProject(ctx, id);
  const data = await loadQa(ctx, { projectId: p.id });
  return <QaWorkspace data={data} orgSlug={ctx.org.slug} projectId={p.id} />;
}
