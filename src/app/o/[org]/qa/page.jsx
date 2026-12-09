import { pageCtx, str } from "@/lib/page";
import { loadQa } from "@/lib/qa-page";
import { PageHeader } from "@/components/ui/misc";
import { FilterBar } from "@/components/app/filters";
import { QaWorkspace } from "@/components/qa/qa-workspace";
import { BUG_STATUSES, BUG_SEVERITIES } from "@/lib/constants";

export const metadata = { title: "QA & releases" };

export default async function QaPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const sp = await searchParams;
  const data = await loadQa(ctx, { projectId: str(sp.project), bugStatus: str(sp.status), severity: str(sp.severity) });
  return (
    <div>
      <PageHeader title="QA & releases" description="Bugs, test cases, releases, deployments, feature requests and technical debt across your projects." />
      <FilterBar className="mb-4" filters={[{ name: "project", label: "Project", options: data.projects }, { name: "status", label: "Bug status", options: Object.entries(BUG_STATUSES).map(([value, label]) => ({ value, label })) }, { name: "severity", label: "Severity", options: Object.entries(BUG_SEVERITIES).map(([value, label]) => ({ value, label })) }]} />
      <QaWorkspace data={data} orgSlug={ctx.org.slug} projectId={str(sp.project)} />
    </div>
  );
}
