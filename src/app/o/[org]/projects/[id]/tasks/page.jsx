import { pageCtx, loadProject } from "@/lib/page";
import { taskPageData } from "@/lib/task-page";
import { FilterBar } from "@/components/app/filters";
import { TaskWorkspace } from "@/components/tasks/workspace";

export default async function ProjectTasksPage({ params, searchParams }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  const p = await loadProject(ctx, id);
  const sp = await searchParams;
  const d = await taskPageData(ctx, sp, { projectId: p.id });
  return (
    <div>
      <FilterBar className="mb-4" filters={d.filters} />
      <TaskWorkspace {...d} orgSlug={ctx.org.slug} projectId={p.id} showProject={false} canCreate={d.canCreate && !p.archivedAt} />
    </div>
  );
}
