import "server-only";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { loadOrgContext } from "@/lib/context";
import { AppError } from "@/lib/errors";
import { headers } from "next/headers";
import { contextFromApiKey } from "@/server/platform/api-keys";
import { rateLimit } from "@/server/auth";

/**
 * Resolve an org context inside a route handler, or return an error response.
 * With allowApiKey, a read-only "Authorization: Bearer ciq_…" key is accepted
 * (GET requests only, rate limited per key).
 */
export async function routeContext(slug, { allowClient = false, allowApiKey = false, method = "GET" } = {}) {
  const authz = (await headers()).get("authorization") || "";
  if (authz.toLowerCase().startsWith("bearer ")) {
    if (!allowApiKey || method !== "GET") return { error: NextResponse.json({ error: "API keys are read-only and only accepted on GET endpoints" }, { status: 403 }) };
    const ctx = await contextFromApiKey(authz.slice(7).trim(), slug ? String(slug) : null);
    if (!ctx) return { error: NextResponse.json({ error: "Invalid, expired or revoked API key" }, { status: 401 }) };
    if (!(await rateLimit(`apikey:${ctx.apiKey.id}`, 1000, 3600))) return { error: NextResponse.json({ error: "Rate limit exceeded (1000 requests per hour)" }, { status: 429 }) };
    return { ctx };
  }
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
