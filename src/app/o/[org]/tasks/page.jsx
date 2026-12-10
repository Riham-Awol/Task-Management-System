import { pageCtx } from "@/lib/page";
import { taskPageData } from "@/lib/task-page";
import { PageHeader } from "@/components/ui/misc";
import { FilterBar } from "@/components/app/filters";
import { TaskWorkspace } from "@/components/tasks/workspace";
import { SavedViews } from "@/components/tasks/saved-views";
import { listSavedViews, canShareViews } from "@/server/saved-views";
import { serialize } from "@/lib/utils";

export const metadata = { title: "Tasks" };

export default async function TasksPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const sp = await searchParams;
  const [d, views] = await Promise.all([taskPageData(ctx, sp), ctx.isClient ? [] : listSavedViews(ctx)]);
  return (
    <div>
      <PageHeader title={sp.scope === "my" ? "My tasks" : "Tasks"} description={`${d.tasks.length} task${d.tasks.length === 1 ? "" : "s"} across the projects you can access. Use the Team view to see work per person.`} />
      <SavedViews views={serialize(views)} orgSlug={ctx.org.slug} canShare={canShareViews(ctx)} />
      <FilterBar className="mb-4" filters={d.filters} />
      <TaskWorkspace {...d} orgSlug={ctx.org.slug} />
    </div>
  );
}
