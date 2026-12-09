import Link from "next/link";
import { FileDown } from "lucide-react";
import { pageCtx, str, dateParam, projectOptions, memberOptions } from "@/lib/page";
import { availableReports, generateReport } from "@/server/reports";
import { PageHeader, Stat } from "@/components/ui/misc";
import { Forbidden } from "@/components/app/forbidden";
import { FilterBar } from "@/components/app/filters";
import { Button } from "@/components/ui/button";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export const metadata = { title: "Reports" };

export default async function ReportsPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const reports = availableReports(ctx);
  if (!reports.length) return <Forbidden />;
  const sp = await searchParams;
  const key = reports.find((r) => r.key === sp.report)?.key || reports[0].key;
  const filters = { from: dateParam(sp.from), to: dateParam(sp.to, true), projectId: str(sp.projectId), userId: str(sp.userId) };
  const [data, projects, members] = await Promise.all([generateReport(ctx, key, filters), projectOptions(ctx, { includeArchived: true }), memberOptions(ctx)]);
  const qs = new URLSearchParams({ org: ctx.org.slug, ...Object.fromEntries(["from", "to", "projectId", "userId"].filter((k) => str(sp[k])).map((k) => [k, sp[k]])) });
  const keep = new URLSearchParams(Object.fromEntries(["from", "to", "projectId", "userId"].filter((k) => str(sp[k])).map((k) => [k, sp[k]])));
  return (
    <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
      <nav className="space-y-1">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Management reports</h2>
        {reports.map((r) => <Link key={r.key} href={`?report=${r.key}&${keep}`} className={cn("block rounded-md px-3 py-2 text-sm", r.key === key ? "bg-primary text-white" : "text-slate-700 hover:bg-muted")}>{r.title}</Link>)}
      </nav>
      <div className="min-w-0 space-y-4">
        <PageHeader title={data.title} description={data.subtitle} actions={[...["pdf", "xlsx", "csv"].map((f) => <Button key={f} asChild size="sm" variant="outline"><a href={`/api/export/${key}?${qs}&format=${f}`}><FileDown /> {f.toUpperCase()}</a></Button>), <Button key="sched" asChild size="sm" variant="ghost"><Link href={`/o/${ctx.org.slug}/reports/scheduled`}>Scheduled reports</Link></Button>]} />
        <FilterBar filters={[{ name: "projectId", label: "Project", options: projects }, { name: "userId", label: "Employee", options: members }, { name: "from", label: "From", type: "date" }, { name: "to", label: "To", type: "date" }]} />
        {data.summary?.length > 0 && <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{data.summary.map((s) => <Stat key={s.label} label={s.label} value={s.value} />)}</div>}
        <div className="overflow-x-auto rounded-lg border bg-white">
          {data.rows.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No data for these filters.</p> : (
            <Table>
              <THead><TR>{data.columns.map((c) => <TH key={c.key} className={c.type === "number" || c.type === "money" ? "text-right" : ""}>{c.label}</TH>)}</TR></THead>
              <TBody>{data.rows.map((r, i) => <TR key={i}>{data.columns.map((c) => <TD key={c.key} className={cn("text-sm", (c.type === "number" || c.type === "money") && "text-right tabular-nums")}>{r[c.key] ?? "—"}</TD>)}</TR>)}</TBody>
            </Table>
          )}
        </div>
        <p className="text-xs text-muted-foreground">Generated live from the database at {new Date().toLocaleString("en-US")}. Exports are recorded in the audit trail.</p>
      </div>
    </div>
  );
}
