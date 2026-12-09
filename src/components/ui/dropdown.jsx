"use client";
import { DropdownMenu as M } from "radix-ui";
import { cn } from "@/lib/utils";

export const Dropdown = M.Root;
export const DropdownTrigger = M.Trigger;

export function DropdownContent({ className, align = "end", ...props }) {
  return (
    <M.Portal>
      <M.Content align={align} sideOffset={6} className={cn("z-50 min-w-48 overflow-hidden rounded-lg border bg-white p-1 shadow-lg", className)} {...props} />
    </M.Portal>
  );
}
export function DropdownItem({ className, ...props }) {
  return <M.Item className={cn("flex cursor-pointer select-none items-center gap-2 rounded-md px-2.5 py-1.5 text-sm outline-none data-[highlighted]:bg-muted [&_svg]:size-4 [&_svg]:text-slate-500", className)} {...props} />;
}
export const DropdownLabel = ({ className, ...p }) => <M.Label className={cn("px-2.5 py-1.5 text-xs font-medium text-muted-foreground", className)} {...p} />;
export const DropdownSeparator = ({ className, ...p }) => <M.Separator className={cn("my-1 h-px bg-border", className)} {...p} />;
