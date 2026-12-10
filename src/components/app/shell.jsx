"use client";
import { useState, useEffect, createContext, useContext } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, Gauge, UserCircle, FolderKanban, ListChecks, Flag, Timer, Bug, Building2, Wallet, FileBarChart,
  Users, TrendingUp, MessagesSquare, FileText, ScrollText, Archive, Settings, ChevronsLeft, Menu, X,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ICONS = { LayoutDashboard, Gauge, UserCircle, FolderKanban, ListChecks, Flag, Timer, Bug, Building2, Wallet, FileBarChart, Users, TrendingUp, MessagesSquare, FileText, ScrollText, Archive, Settings };

export function Sidebar({ nav, org, children }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => { setCollapsed(localStorage.getItem("tf-sidebar") === "1"); }, []);
  useEffect(() => { setMobileOpen(false); }, [pathname]);
  const toggle = () => { const v = !collapsed; setCollapsed(v); localStorage.setItem("tf-sidebar", v ? "1" : "0"); };

  const content = (isMobile) => (
    <div className="flex h-full flex-col">
      <div className={cn("flex items-center gap-2.5 px-5 pb-4 pt-6", collapsed && !isMobile && "justify-center px-0")}>
        {org.logoUrl ? <img src={org.logoUrl} alt="" className="size-9 rounded-xl bg-white object-contain" /> : <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-linear-to-br from-primary to-navy text-base font-bold text-white">{org.name[0]}</span>}
        {(!collapsed || isMobile) && <span className="truncate text-base font-bold tracking-tight text-navy">{org.name}</span>}
        {isMobile && <button className="ml-auto text-muted-foreground" onClick={() => setMobileOpen(false)} aria-label="Close menu"><X className="size-5" /></button>}
      </div>
      <nav className="no-scrollbar flex-1 overflow-y-auto px-3 pb-3 pt-2">
        {nav.map((group) => (
          <div key={group.label} className="mb-5">
            {(!collapsed || isMobile) && <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">{group.label}</div>}
            {group.items.map((item) => {
              const Icon = ICONS[item.icon];
              const active = item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + "/");
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed && !isMobile ? item.label : undefined}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group relative mb-1 flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-navy",
                    active && "bg-primary/10 font-semibold text-navy",
                    collapsed && !isMobile && "justify-center px-0",
                  )}
                >
                  {active && <span className="absolute -left-3 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-primary" aria-hidden />}
                  <Icon className={cn("size-4 shrink-0", active ? "text-primary" : "text-muted-foreground group-hover:text-navy")} />
                  {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                  {(!collapsed || isMobile) && item.badge ? <span className="ml-auto rounded-full bg-primary px-1.5 py-px text-[10px] font-semibold text-white">{item.badge}</span> : null}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      {!isMobile && (
        <button onClick={toggle} className="m-3 flex h-10 items-center justify-center gap-2 rounded-xl bg-muted text-xs font-medium text-muted-foreground hover:text-navy" aria-label="Toggle sidebar">
          <ChevronsLeft className={cn("size-4 transition-transform", collapsed && "rotate-180")} />
          {!collapsed && "Collapse"}
        </button>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <aside className={cn("sticky top-0 hidden h-screen shrink-0 p-3 pr-0 transition-[width] duration-200 lg:block", collapsed ? "w-[88px]" : "w-64")}>
        <div className="h-full overflow-hidden rounded-3xl bg-sidebar shadow-[0_1px_3px_rgba(23,43,69,0.06)]">{content(false)}</div>
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-navy/40" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 rounded-r-3xl bg-sidebar shadow-xl">{content(true)}</aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileMenuContext.Provider value={() => setMobileOpen(true)}>{children}</MobileMenuContext.Provider>
      </div>
    </div>
  );
}

export const MobileMenuContext = createContext(() => {});
export function MobileMenuButton() {
  const open = useContext(MobileMenuContext);
  return (
    <button onClick={open} className="rounded-full p-2 text-navy hover:bg-muted lg:hidden" aria-label="Open menu">
      <Menu className="size-5" />
    </button>
  );
}
