import { pageCtx } from "@/lib/page";
import { taskPageData } from "@/lib/task-page";
import { PageHeader } from "@/components/ui/misc";
import { FilterBar } from "@/components/app/filters";
import { TaskWorkspace } from "@/components/tasks/workspace";

export const metadata = { title: "Tasks" };

export default async function TasksPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const sp = await searchParams;
  const d = await taskPageData(ctx, sp);
  return (
    <div>
      <PageHeader title={sp.scope === "my" ? "My tasks" : "Tasks"} description={`${d.tasks.length} task${d.tasks.length === 1 ? "" : "s"} across the projects you can access. Use the Team view to see work per person.`} />
      <FilterBar className="mb-4" filters={d.filters} />
      <TaskWorkspace {...d} orgSlug={ctx.org.slug} />
    </div>
  );
}
