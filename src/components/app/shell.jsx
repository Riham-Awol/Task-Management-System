"use client";
import { useState, useEffect, createContext, useContext } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, Gauge, UserCircle, FolderKanban, ListChecks, Flag, Timer, Bug, Building2, Wallet, FileBarChart,
  Users, TrendingUp, MessagesSquare, FileText, ScrollText, Archive, Settings, PiggyBank, SearchCheck, BadgeDollarSign, ChevronsLeft, Menu, X,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ICONS = { LayoutDashboard, Gauge, UserCircle, FolderKanban, ListChecks, Flag, Timer, Bug, Building2, Wallet, FileBarChart, Users, TrendingUp, MessagesSquare, FileText, ScrollText, Archive, Settings, PiggyBank, SearchCheck, BadgeDollarSign };

export function Sidebar({ nav, org, children }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => { setCollapsed(localStorage.getItem("tf-sidebar") === "1"); }, []);
  useEffect(() => { setMobileOpen(false); }, [pathname]);
  const toggle = () => { const v = !collapsed; setCollapsed(v); localStorage.setItem("tf-sidebar", v ? "1" : "0"); };

  const content = (isMobile) => (
    <div className="flex h-full flex-col">
      <div className={cn("flex h-14 items-center gap-2 border-b border-white/10 px-4", collapsed && !isMobile && "justify-center px-0")}>
        {org.logoUrl ? <img src={org.logoUrl} alt="" className="size-7 rounded-md bg-white object-contain" /> : <span className="grid size-7 shrink-0 place-items-center rounded-md bg-primary text-sm font-bold text-white">{org.name[0]}</span>}
        {(!collapsed || isMobile) && <span className="truncate text-sm font-semibold text-white">{org.name}</span>}
        {isMobile && <button className="ml-auto text-slate-400" onClick={() => setMobileOpen(false)} aria-label="Close menu"><X className="size-5" /></button>}
      </div>
      <nav className="flex-1 overflow-y-auto px-2 py-3 scrollbar-thin">
        {nav.map((group) => (
          <div key={group.label} className="mb-4">
            {(!collapsed || isMobile) && <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{group.label}</div>}
            {group.items.map((item) => {
              const Icon = ICONS[item.icon];
              const active = item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + "/");
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed && !isMobile ? item.label : undefined}
                  className={cn(
                    "group mb-0.5 flex items-center gap-3 rounded-md px-2.5 py-2 text-sm text-slate-300 transition-colors hover:bg-sidebar-hover hover:text-white",
                    active && "bg-sidebar-active text-white ring-1 ring-inset ring-indigo-500/30",
                    collapsed && !isMobile && "justify-center px-0",
                  )}
                >
                  <Icon className={cn("size-4 shrink-0", active ? "text-indigo-300" : "text-slate-400 group-hover:text-slate-200")} />
                  {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                  {(!collapsed || isMobile) && item.badge ? <span className="ml-auto rounded-full bg-indigo-500/20 px-1.5 text-[10px] font-semibold text-indigo-200">{item.badge}</span> : null}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      {!isMobile && (
        <button onClick={toggle} className="flex h-10 items-center justify-center gap-2 border-t border-white/10 text-xs text-slate-400 hover:text-white" aria-label="Toggle sidebar">
          <ChevronsLeft className={cn("size-4 transition-transform", collapsed && "rotate-180")} />
          {!collapsed && "Collapse"}
        </button>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <aside className={cn("sticky top-0 hidden h-screen shrink-0 bg-sidebar transition-[width] duration-200 lg:block", collapsed ? "w-16" : "w-60")}>{content(false)}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-sidebar shadow-xl">{content(true)}</aside>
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
    <button onClick={open} className="rounded-md p-1.5 text-slate-600 hover:bg-muted lg:hidden" aria-label="Open menu">
      <Menu className="size-5" />
    </button>
  );
}
