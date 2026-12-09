import "server-only";
import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { AppError } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { headers } from "next/headers";
import { clientIp } from "@/lib/auth/session";

/** Convert any thrown error into a serializable action result. */
export function toActionError(e) {
  if (e instanceof ZodError) {
    const issue = e.issues[0];
    const fieldErrors = {};
    for (const i of e.issues) fieldErrors[i.path.join(".")] ||= i.message;
    return { ok: false, error: issue ? `${issue.path.length ? issue.path.join(".") + ": " : ""}${issue.message}` : "Invalid input", fieldErrors };
  }
  if (e instanceof AppError) return { ok: false, error: e.message, code: e.code };
  // Next.js redirect/notFound control-flow errors must propagate
  if (e && typeof e === "object" && "digest" in e && String(e.digest).startsWith("NEXT_")) throw e;
  if (e?.code === "P2002") return { ok: false, error: "A record with these details already exists." };
  console.error("[action]", e);
  return { ok: false, error: "Something went wrong. Please try again." };
}

/**
 * Define an organization-scoped server action.
 *   export const doThing = orgAction(schema, async (ctx, data) => {...})
 * Call from the client as doThing(orgSlug, input).
 * - resolves + authorizes the org membership on the server
 * - validates input with Zod
 * - revalidates the org's pages on success
 */
export function orgAction(schema, handler, { allowClient = false } = {}) {
  return async function action(orgSlug, input) {
    try {
      const ctx = await getOrgContext(String(orgSlug), { allowClient });
      if (ctx.suspended) throw new AppError("This organization is suspended.");
      const h = await headers();
      ctx.ip = clientIp(h);
      const data = schema ? schema.parse(input ?? {}) : input;
      const result = await handler(ctx, data);
      revalidatePath(allowClient ? `/portal/${orgSlug}` : `/o/${orgSlug}`, "layout");
      if (allowClient) revalidatePath(`/o/${orgSlug}`, "layout");
      return { ok: true, data: result ?? null };
    } catch (e) {
      return toActionError(e);
    }
  };
}
