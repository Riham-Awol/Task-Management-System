"use client";
import { useState } from "react";
import { AlertDialog as A } from "radix-ui";
import { Loader2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea, Input } from "@/components/ui/input";
import { useAction } from "@/components/app/use-action";
import { cn } from "@/lib/utils";

/**
 * Confirmation dialog that runs a server action. Optionally collects a reason
 * (`reason: "required" | "optional"`) or a typed confirmation phrase.
 * `buildInput(reason)` produces the action input.
 */
export function ConfirmAction({ trigger, title, description, confirmLabel = "Confirm", destructive, action, orgSlug, buildInput, input, reasonField, reason, reasonLabel = "Reason", typeToConfirm, success = "Done", onSuccess }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [typed, setTyped] = useState("");
  const { run, pending } = useAction();
  const disabled = pending || (reason === "required" && !text.trim()) || (typeToConfirm && typed !== typeToConfirm);
  return (
    <A.Root open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setText(""); setTyped(""); } }}>
      <A.Trigger asChild>{trigger}</A.Trigger>
      <A.Portal>
        <A.Overlay className="fixed inset-0 z-50 bg-slate-900/40" />
        <A.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-white p-5 shadow-xl">
          <A.Title className="text-base font-semibold">{title}</A.Title>
          <A.Description className="mt-1 text-sm text-muted-foreground">{description || "Please confirm this action."}</A.Description>
          {reason && (
            <div className="mt-4 space-y-1.5">
              <label className="text-sm font-medium">{reasonLabel}{reason === "required" && <span className="text-red-500"> *</span>}</label>
              <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} />
            </div>
          )}
          {typeToConfirm && (
            <div className="mt-4 space-y-1.5">
              <label className="text-sm">Type <span className="font-mono font-semibold">{typeToConfirm}</span> to confirm</label>
              <Input value={typed} onChange={(e) => setTyped(e.target.value)} />
            </div>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <A.Cancel className={buttonVariants({ variant: "outline" })}>Cancel</A.Cancel>
            <Button
              variant={destructive ? "destructive" : "default"}
              disabled={disabled}
              onClick={async () => {
                // buildInput (client callers) or input + reasonField (serializable, for server components)
                const r = text.trim() || null;
                const payload = buildInput ? buildInput(r, typed) : reasonField ? { ...input, [reasonField]: r } : input;
                const res = await run(action, orgSlug, payload, { success });
                if (res?.ok) { setOpen(false); await onSuccess?.(res.data); }
              }}
            >
              {pending && <Loader2 className="animate-spin" />}
              {confirmLabel}
            </Button>
          </div>
        </A.Content>
      </A.Portal>
    </A.Root>
  );
}

/** Simple one-click action button (no confirmation). */
export function ActionButton({ action, orgSlug, input, success, children, onSuccess, ...props }) {
  const { run, pending } = useAction();
  return (
    <Button {...props} disabled={pending || props.disabled} onClick={async (e) => { e.preventDefault(); const r = await run(action, orgSlug, input, { success }); if (r?.ok) onSuccess?.(r.data); }}>
      {pending && <Loader2 className="animate-spin" />}
      {children}
    </Button>
  );
}

export { cn };
