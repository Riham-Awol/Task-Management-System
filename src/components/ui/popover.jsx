"use client";
import { Popover as P } from "radix-ui";
import { cn } from "@/lib/utils";

export const Popover = P.Root;
export const PopoverTrigger = P.Trigger;
export function PopoverContent({ className, align = "end", ...props }) {
  return (
    <P.Portal>
      <P.Content align={align} sideOffset={8} className={cn("z-50 rounded-lg border bg-white shadow-lg outline-none", className)} {...props} />
    </P.Portal>
  );
}
