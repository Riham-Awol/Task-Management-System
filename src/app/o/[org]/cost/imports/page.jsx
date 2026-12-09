import Link from "next/link";
import { pageCtx } from "@/lib/page";
import { importHistory } from "@/server/cost/imports";
import { costPerms } from "@/lib/cost-page";
import { IMPORT_TYPES } from "@/lib/cost/labels";
import { Forbidden } from "@/components/app/forbidden";
import { Badge } from "@/components/ui/badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { ImportUpload } from "@/components/cost/forms";
import { fmtDateTime } from "@/lib/utils";

const TONE = { PREVIEW: "amber", COMMITTED: "green", CANCELLED: "slate" };

export default async function ImportsPage({ params }) {
  const ctx = await pageCtx(params);
  const perms = costPerms(ctx);
  if (!perms.manage || !perms.all) return <Forbidden />;
  const jobs = await importHistory(ctx);
  return (
    <div className="space-y-4">
      <ImportUpload orgSlug={ctx.org.slug} />
      <p className="text-sm text-muted-foreground">Files are validated first: you see every row, its errors and possible duplicates before anything is saved. Rows with errors are never imported. Dates may be YYYY-MM-DD or DD/MM/YYYY.</p>
      <div className="overflow-x-auto rounded-lg border bg-white">
        <Table>
          <THead><TR><TH>File</TH><TH>Type</TH><TH>Uploaded</TH><TH className="text-right">Rows</TH><TH className="text-right">Valid</TH><TH className="text-right">Errors</TH><TH className="text-right">Duplicates</TH><TH>Status</TH></TR></THead>
          <TBody>
            {jobs.length === 0 && <TR><TD colSpan={8} className="py-8 text-center text-muted-foreground">No imports yet.</TD></TR>}
            {jobs.map((j) => (
              <TR key={j.id}>
                <TD><Link className="font-medium hover:underline" href={`/o/${ctx.org.slug}/cost/imports/${j.id}`}>{j.filename}</Link></TD>
                <TD>{IMPORT_TYPES[j.type]}</TD>
                <TD className="whitespace-nowrap text-sm">{fmtDateTime(j.createdAt)}</TD>
                <TD className="text-right">{j.totalRows}</TD><TD className="text-right">{j.validRows}</TD>
                <TD className={`text-right ${j.errorRows ? "text-red-600" : ""}`}>{j.errorRows}</TD><TD className="text-right">{j.duplicateRows}</TD>
                <TD><Badge tone={TONE[j.status]}>{j.status.toLowerCase()}</Badge></TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
    </div>
  );
}
