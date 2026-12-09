import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { loadOrgContext } from "@/lib/context";

/** Request-scoped org context for pages and server actions (staff area). */
export const getOrgContext = cache(async (slug, { allowClient = false } = {}) => {
  const user = await requireUser();
  const ctx = await loadOrgContext(user.id, slug);
  if (!ctx) notFound();
  if (ctx.suspended && !user.isSuperAdmin) redirect("/orgs?suspended=1");
  if (ctx.isClient && !allowClient) redirect(`/portal/${slug}`);
  return ctx;
});
