"use server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { toActionError } from "@/lib/action";
import { revalidatePath } from "next/cache";
import * as admin from "@/server/admin";

const input = z.object({ id: z.string().min(1).max(64), value: z.boolean() });

function wrap(fn) {
  return async (_slug, raw) => {
    try {
      const user = await getCurrentUser();
      const d = input.parse(raw);
      await fn(user, d);
      revalidatePath("/admin");
      return { ok: true, data: null };
    } catch (e) {
      return toActionError(e);
    }
  };
}

export const setOrgSuspendedAction = wrap((u, d) => admin.setOrgSuspended(u, d.id, d.value));
export const setUserDisabledAction = wrap((u, d) => admin.setUserDisabled(u, d.id, d.value));
export const setSuperAdminAction = wrap((u, d) => admin.setSuperAdmin(u, d.id, d.value));
