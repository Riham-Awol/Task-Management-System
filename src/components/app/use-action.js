"use client";
import { useTransition, useCallback } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

/**
 * Run a server action returning { ok, data, error } with toasts + refresh.
 *   const { run, pending } = useAction();
 *   await run(action, slug, input, { success: "Saved" })
 */
export function useAction() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = useCallback(
    (action, slug, input, { success, onSuccess, refresh = true } = {}) =>
      new Promise((resolve) => {
        start(async () => {
          try {
            const res = await action(slug, input);
            if (res?.ok) {
              if (success) toast.success(success);
              if (refresh) router.refresh();
              await onSuccess?.(res.data);
            } else {
              toast.error(res?.error || "Something went wrong.");
            }
            resolve(res);
          } catch (e) {
            toast.error("Network error. Please try again.");
            resolve({ ok: false, error: e.message });
          }
        });
      }),
    [router],
  );
  return { run, pending };
}
