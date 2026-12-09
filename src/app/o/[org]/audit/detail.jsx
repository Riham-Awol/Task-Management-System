"use client";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";

export function AuditDetail({ entry }) {
  return (
    <Popover>
      <PopoverTrigger asChild><Button size="sm" variant="ghost">Changes</Button></PopoverTrigger>
      <PopoverContent className="w-[28rem] max-w-[90vw] p-3 text-xs">
        <div className="grid grid-cols-2 gap-3">
          <div><div className="mb-1 font-semibold text-muted-foreground">Before</div><pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-2">{JSON.stringify(entry.before, null, 2) || "—"}</pre></div>
          <div><div className="mb-1 font-semibold text-muted-foreground">After</div><pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-2">{JSON.stringify(entry.after, null, 2) || "—"}</pre></div>
        </div>
        <div className="mt-2 break-all font-mono text-[10px] text-muted-foreground">hash {entry.hash}<br />prev {entry.prevHash}</div>
      </PopoverContent>
    </Popover>
  );
}
