import { routeContext, errorResponse } from "@/lib/route-auth";
import { IMPORT_TEMPLATES, templateCSV } from "@/lib/cost/imports";
import { NotFoundError } from "@/lib/errors";
import { requireCostView } from "@/server/cost/common";

/** Download a CSV import template with the expected headers and an example row. */
export async function GET(req, { params }) {
  const { type } = await params;
  const { ctx, error } = await routeContext(new URL(req.url).searchParams.get("org"));
  if (error) return error;
  try {
    requireCostView(ctx);
    const key = String(type).toUpperCase();
    if (!IMPORT_TEMPLATES[key]) throw new NotFoundError("Unknown template.");
    return new Response(templateCSV(key), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="costiq-${key.toLowerCase()}-template.csv"` } });
  } catch (e) {
    return errorResponse(e);
  }
}
