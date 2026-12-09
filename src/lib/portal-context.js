import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { loadOrgContext } from "@/lib/context";

/** Request-scoped context for client-portal pages. Staff are sent to the main app. */
export const getPortalContext = cache(async (slug) => {
  const user = await requireUser();
  const ctx = await loadOrgContext(user.id, slug);
  if (!ctx) notFound();
  if (ctx.suspended) redirect("/orgs?suspended=1");
  if (!ctx.isClient) redirect(`/o/${slug}/dashboard`);
  if (ctx.settings.requireMfa && !user.mfaEnabledAt) redirect(`/account?mfa=required`);
  return ctx;
});

export async function portalCtx(params) {
  const { org } = await params;
  return getPortalContext(org);
}
