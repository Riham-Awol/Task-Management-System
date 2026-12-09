import "server-only";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { loadOrgContext } from "@/lib/context";
import { AppError } from "@/lib/errors";

/** Resolve an org context inside a route handler, or return an error response. */
export async function routeContext(slug, { allowClient = false } = {}) {
  const session = await getSession();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const ctx = slug ? await loadOrgContext(session.userId, String(slug)) : null;
  if (!ctx || (ctx.isClient && !allowClient) || ctx.suspended) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  if (ctx.settings.requireMfa && !session.user.mfaEnabledAt) return { error: NextResponse.json({ error: "This organization requires two-factor authentication. Set it up under Account." }, { status: 403 }) };
  return { ctx };
}

export function errorResponse(e) {
  if (e instanceof AppError) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error("[api]", e);
  return NextResponse.json({ error: "Internal error" }, { status: 500 });
}
