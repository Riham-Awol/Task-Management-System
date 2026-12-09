import { NextResponse } from "next/server";
import { routeContext, errorResponse } from "@/lib/route-auth";
import { globalSearch } from "@/server/search";

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const { ctx, error } = await routeContext(searchParams.get("org"));
  if (error) return error;
  try {
    return NextResponse.json(await globalSearch(ctx, searchParams.get("q")));
  } catch (e) {
    return errorResponse(e);
  }
}
