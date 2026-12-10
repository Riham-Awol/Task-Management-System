import { cn } from "@/lib/utils";

export function Table({ className, ...props }) {
  return (
    <div className="w-full overflow-x-auto scrollbar-thin rounded-3xl border border-white bg-white shadow-[0_2px_4px_rgba(23,43,69,0.04),0_20px_40px_-30px_rgba(23,43,69,0.35)]">
      <table className={cn("w-full caption-bottom text-sm", className)} {...props} />
    </div>
  );
}
export const THead = ({ className, ...p }) => <thead className={cn("bg-slate-50 text-xs uppercase tracking-wide text-slate-500", className)} {...p} />;
export const TBody = ({ className, ...p }) => <tbody className={cn("divide-y", className)} {...p} />;
export const TR = ({ className, ...p }) => <tr className={cn("transition-colors hover:bg-slate-50/70", className)} {...p} />;
export const TH = ({ className, ...p }) => <th className={cn("h-10 px-3 text-left align-middle font-medium whitespace-nowrap", className)} {...p} />;
export const TD = ({ className, ...p }) => <td className={cn("px-3 py-2.5 align-middle", className)} {...p} />;
