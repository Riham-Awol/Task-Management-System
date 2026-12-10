import { routeContext, errorResponse } from "@/lib/route-auth";
import { generateReport } from "@/server/reports";
import { reportToCSV, reportToPDF, reportToXLSX } from "@/lib/export";
import { reportFilterSchema } from "@/lib/validation";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";

export async function GET(req, { params }) {
  const { report } = await params;
  const { searchParams } = new URL(req.url);
  const { ctx, error } = await routeContext(searchParams.get("org"));
  if (error) return error;
  try {
    const raw = Object.fromEntries([...searchParams.entries()].filter(([, v]) => v !== ""));
    const filters = reportFilterSchema.parse(raw);
    if (filters.to) filters.to = new Date(filters.to.getTime() + 86399999);
    const data = await generateReport(ctx, report, filters);
    const format = searchParams.get("format") || "csv";
    const name = `${report}-${new Date().toISOString().slice(0, 10)}`;
    await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "report.export", entityType: "Report", entityId: report, summary: `Exported ${data.title} (${format.toUpperCase()})${ctx.apiKey ? " via API key" : ""}` });
    if (format === "pdf") return new Response(await reportToPDF(data, { color: ctx.org.primaryColor }), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}.pdf"` } });
    if (format === "xlsx") return new Response(await reportToXLSX(data, { color: ctx.org.primaryColor }), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${name}.xlsx"` } });
    return new Response(reportToCSV(data), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"` } });
  } catch (e) {
    return errorResponse(e);
  }
}
