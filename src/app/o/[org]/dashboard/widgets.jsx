"use client";
import { useState } from "react";
import { SlidersHorizontal, Loader2 } from "lucide-react";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/input";
import { useAction } from "@/components/app/use-action";
import { updateDashboardWidgetsAction } from "@/server/actions/org";

export function WidgetPicker({ orgSlug, enabled, widgets }) {
  const [sel, setSel] = useState(enabled);
  const { run, pending } = useAction();
  return (
    <Popover>
      <PopoverTrigger asChild><Button variant="outline" size="sm"><SlidersHorizontal /> Customize</Button></PopoverTrigger>
      <PopoverContent className="w-64 p-3">
        <p className="mb-2 text-xs font-medium text-muted-foreground">Dashboard widgets</p>
        <div className="space-y-1">
          {Object.entries(widgets).map(([k, label]) => (
            <label key={k} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm hover:bg-muted">
              <Checkbox checked={sel.includes(k)} onChange={() => setSel(sel.includes(k) ? sel.filter((x) => x !== k) : [...sel, k])} />{label}
            </label>
          ))}
        </div>
        <Button size="sm" className="mt-3 w-full" disabled={pending || sel.length === 0} onClick={() => run(updateDashboardWidgetsAction, orgSlug, sel, { success: "Dashboard updated" })}>
          {pending && <Loader2 className="animate-spin" />} Save layout
        </Button>
        <p className="mt-2 text-[11px] text-muted-foreground">Financial widgets appear only if your role can view finance.</p>
      </PopoverContent>
    </Popover>
  );
}
