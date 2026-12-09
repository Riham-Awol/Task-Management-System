import { notFound } from "next/navigation";
import Link from "next/link";
import { pageCtx, str } from "@/lib/page";
import { prisma } from "@/lib/db";
import { costPerms } from "@/lib/cost-page";
import { IMPORT_TYPES } from "@/lib/cost/labels";
import { IMPORT_TEMPLATES } from "@/lib/cost/imports";
import { Forbidden } from "@/components/app/forbidden";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, Stat } from "@/components/ui/misc";
import { ActionButton } from "@/components/app/confirm";
import { FilterBar } from "@/components/app/filters";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { CommitImport } from "@/components/cost/forms";
import { cancelImportAction } from "@/server/actions/cost";

export default async function ImportPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const perms = costPerms(ctx);
  if (!perms.manage || !perms.all) return <Forbidden />;
  const { id } = await params;
  const sp = await searchParams;
  const job = await prisma.importJob.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!job) notFound();
  const show = str(sp.show);
  const all = job.rows.rows || [];
  const rows = all.filter((r) => (show === "errors" ? r.errors.length : show === "duplicates" ? r.duplicateOf : show === "valid" ? !r.errors.length && !r.duplicateOf : true)).slice(0, 500);
  const cols = IMPORT_TEMPLATES[job.type].map((c) => c.key);
  return (
    <div className="space-y-4">
      <div>
        <Link href={`/o/${ctx.org.slug}/cost/imports`} className="text-sm text-muted-foreground hover:underline">← Imports</Link>
        <h2 className="mt-1 text-lg font-semibold">{job.filename} <Badge>{IMPORT_TYPES[job.type]}</Badge> <Badge tone={job.status === "COMMITTED" ? "green" : job.status === "PREVIEW" ? "amber" : "slate"}>{job.status.toLowerCase()}</Badge></h2>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Rows" value={job.totalRows} />
        <Stat label={job.status === "COMMITTED" ? "Imported" : "Ready to import"} value={job.validRows} tone="green" />
        <Stat label="Errors (skipped)" value={job.errorRows} tone={job.errorRows ? "red" : undefined} href="?show=errors" />
        <Stat label="Possible duplicates" value={job.duplicateRows} tone={job.duplicateRows ? "amber" : undefined} href="?show=duplicates" />
      </div>
      {job.rows.unknownColumns?.length > 0 && <Alert tone="blue">Ignored columns: {job.rows.unknownColumns.join(", ")}</Alert>}
      {job.rows.warnings?.length > 0 && <Alert>{job.rows.warnings.join(" ")}</Alert>}
      {job.status === "PREVIEW" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white p-4">
          <CommitImport orgSlug={ctx.org.slug} id={job.id} duplicates={job.duplicateRows} />
          <ActionButton variant="ghost" size="sm" action={cancelImportAction} orgSlug={ctx.org.slug} input={job.id} success="Import cancelled">Cancel import</ActionButton>
        </div>
      )}
      <FilterBar filters={[{ name: "show", label: "Rows", options: [{ value: "valid", label: "Valid" }, { value: "errors", label: "With errors" }, { value: "duplicates", label: "Duplicates" }] }]} />
      <div className="overflow-x-auto rounded-lg border bg-white">
        <Table>
          <THead><TR><TH>Line</TH><TH>Result</TH>{cols.map((c) => <TH key={c}>{c}</TH>)}</TR></THead>
          <TBody>
            {rows.map((r) => (
              <TR key={r.line} className={r.errors.length ? "bg-red-50/50" : r.duplicateOf ? "bg-amber-50/50" : ""}>
                <TD className="tabular-nums text-muted-foreground">{r.line}</TD>
                <TD className="min-w-48 text-xs">{r.errors.length ? <span className="text-red-700">{r.errors.join("; ")}</span> : r.duplicateOf ? <span className="text-amber-800">Duplicate of {r.duplicateOf}</span> : <span className="text-emerald-700">OK</span>}</TD>
                {cols.map((c) => <TD key={c} className="whitespace-nowrap text-sm">{r.data[c] === null || r.data[c] === undefined ? "" : String(r.data[c])}</TD>)}
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
      {all.length > 500 && <p className="text-xs text-muted-foreground">Showing the first 500 matching rows.</p>}
    </div>
  );
}
