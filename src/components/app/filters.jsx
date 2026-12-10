"use client";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useTransition, useEffect, useRef } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * One-row filter bar that writes to URL search params (server pages re-query).
 * filters: [{ name, label, type: "select"|"date"|"search", options: [{value,label}] }]
 */
export function FilterBar({ filters, className }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const set = (name, value) => {
    const p = new URLSearchParams(sp.toString());
    if (value) p.set(name, value);
    else p.delete(name);
    start(() => router.replace(`${pathname}?${p.toString()}`, { scroll: false }));
  };
  const active = filters.some((f) => sp.get(f.name));
  return (
    <div className={cn("flex flex-wrap items-center gap-2", pending && "opacity-70", className)}>
      {filters.map((f) => {
        const v = sp.get(f.name) || "";
        const cls = "h-8 rounded-md border bg-white px-2 text-sm shadow-xs";
        if (f.type === "search") return <input key={f.name} defaultValue={v} placeholder={f.label} className={cn(cls, "w-48")} onKeyDown={(e) => e.key === "Enter" && set(f.name, e.currentTarget.value)} onBlur={(e) => e.currentTarget.value !== v && set(f.name, e.currentTarget.value)} />;
        if (f.type === "date") return <label key={f.name} className="flex items-center gap-1 text-xs text-muted-foreground">{f.label}<input type="date" value={v} onChange={(e) => set(f.name, e.target.value)} className={cls} /></label>;
        return (
          <select key={f.name} value={v} onChange={(e) => set(f.name, e.target.value)} className={cn(cls, v && "border-indigo-300 bg-indigo-50")} aria-label={f.label}>
            <option value="">{f.label}: All</option>
            {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        );
      })}
      {active && (
        <button onClick={() => { const p = new URLSearchParams(sp.toString()); filters.forEach((f) => p.delete(f.name)); start(() => router.replace(`${pathname}?${p.toString()}`)); }} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <X className="size-3" /> Clear
        </button>
      )}
    </div>
  );
}

/** Link-based tabs that preserve nothing but the href. */
export function TabNav({ tabs, variant = "default" }) {
  const dark = variant === "dark";
  const pathname = usePathname();
  const sp = useSearchParams();
  const ref = useRef(null);
  // Keep the active tab visible when the row is wider than the screen.
  useEffect(() => {
    ref.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pathname, sp]);
  // Let a normal (vertical) mouse wheel slide the tabs sideways; at either end
  // the page scrolls as usual.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const atStart = el.scrollLeft <= 0 && e.deltaY < 0;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 && e.deltaY > 0;
      if (atStart || atEnd) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);
  return (
    <div ref={ref} className={cn("no-scrollbar flex gap-1 overflow-x-auto overscroll-x-contain", dark ? "-mx-1 px-1 py-1" : "mb-6 border-b")}>
      {tabs.map((t) => {
        const [path, query] = t.href.split("?");
        // Serializable matching rules (tabs are built in server components):
        //   prefix: active for any sub-path; unlessParam: inactive when that search param is set.
        const pathOk = t.prefix ? pathname === path || pathname.startsWith(`${path}/`) : pathname === path;
        const active = query
          ? pathOk && new URLSearchParams(query).toString() === new URLSearchParams([...sp.entries()].filter(([k]) => new URLSearchParams(query).has(k))).toString()
          : pathOk && !(t.unlessParam && sp.get(t.unlessParam));
        return (
          <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined} className={cn(
              dark
                ? cn("whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition", active ? "bg-linear-to-r from-primary to-[#a33a5e] text-white shadow-[0_8px_20px_-8px_rgba(166,46,88,0.85)]" : "border border-white/10 bg-white/[0.06] text-white/70 hover:bg-white/[0.12] hover:text-white")
                : cn("-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors", active ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"),
            )}>
            {t.label}
            {t.count ? <span className={cn("ml-1.5 rounded-full px-1.5 text-xs", dark ? "bg-white/15 text-white" : "bg-slate-100 text-slate-600")}>{t.count}</span> : null}
          </Link>
        );
      })}
    </div>
  );
}
