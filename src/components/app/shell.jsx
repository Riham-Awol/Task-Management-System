"use client";
import { useState, useEffect, createContext, useContext } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, Gauge, UserCircle, FolderKanban, ListChecks, Flag, Timer, Bug, Building2, Wallet, FileBarChart,
  Users, TrendingUp, MessagesSquare, FileText, ScrollText, Archive, Settings, ChevronsLeft, Menu, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandLogo, BrandMark } from "@/components/ui/brand";

const ICONS = { LayoutDashboard, Gauge, UserCircle, FolderKanban, ListChecks, Flag, Timer, Bug, Building2, Wallet, FileBarChart, Users, TrendingUp, MessagesSquare, FileText, ScrollText, Archive, Settings };

export function Sidebar({ nav, org, children }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => { setCollapsed(localStorage.getItem("tf-sidebar") === "1"); }, []);
  useEffect(() => { setMobileOpen(false); }, [pathname]);
  const toggle = () => { const v = !collapsed; setCollapsed(v); localStorage.setItem("tf-sidebar", v ? "1" : "0"); };

  const content = (isMobile) => (
    <div className="relative flex h-full flex-col">
      <div className={cn("flex items-center px-5 pb-3 pt-6", collapsed && !isMobile && "justify-center px-0")}>
        <Link href="/orgs" className="inline-flex rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40" aria-label="TaskFlow: your workspaces" title="Your workspaces">
          {collapsed && !isMobile ? <BrandMark tone="dark" className="h-6" /> : <BrandLogo tone="dark" size="sm" />}
        </Link>
        {isMobile && <button className="ml-auto text-white/60 hover:text-white" onClick={() => setMobileOpen(false)} aria-label="Close menu"><X className="size-5" /></button>}
      </div>
      <div className={cn("relative mx-3 mb-2 flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.06] p-2.5", collapsed && !isMobile && "justify-center border-transparent bg-transparent p-0")} title={collapsed && !isMobile ? org.name : undefined}>
        {org.logoUrl ? <img src={org.logoUrl} alt="" className="size-9 shrink-0 rounded-xl bg-white object-contain" /> : <span className="grid size-9 shrink-0 place-items-center rounded-xl text-base font-bold text-white shadow-lg shadow-black/30" style={{ background: org.primaryColor || undefined }}>{org.name[0]}</span>}
        {(!collapsed || isMobile) && (
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/45">Workspace</div>
            <div className="truncate text-sm font-semibold text-white">{org.name}</div>
          </div>
        )}
      </div>
      <nav className="no-scrollbar relative flex-1 overflow-y-auto px-3 pb-3 pt-2">
        {nav.map((group) => (
          <div key={group.label} className="mb-5">
            {(!collapsed || isMobile) && <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#e58aa4]/80">{group.label}</div>}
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
                    "group relative mb-1 flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-white/65 transition-all hover:bg-white/[0.07] hover:text-white",
                    active && "bg-linear-to-r from-primary to-[#a33a5e] font-semibold text-white shadow-[0_10px_24px_-10px_rgba(166,46,88,0.8)] hover:bg-transparent",
                    collapsed && !isMobile && "justify-center px-0",
                  )}
                >
                                    <Icon className={cn("size-4 shrink-0", active ? "text-white" : "text-white/50 group-hover:text-white")} />
                  {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                  {(!collapsed || isMobile) && item.badge ? <span className={cn("ml-auto rounded-full px-1.5 py-px text-[10px] font-semibold", active ? "bg-white text-primary" : "bg-primary text-white")}>{item.badge}</span> : null}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      {!isMobile && (
        <button onClick={toggle} className="relative m-3 flex h-10 items-center justify-center gap-2 rounded-xl bg-white/[0.06] text-xs font-medium text-white/60 hover:bg-white/10 hover:text-white" aria-label="Toggle sidebar">
          <ChevronsLeft className={cn("size-4 transition-transform", collapsed && "rotate-180")} />
          {!collapsed && "Collapse"}
        </button>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <aside className={cn("sticky top-0 hidden h-screen shrink-0 p-3 pr-0 transition-[width] duration-200 lg:block", collapsed ? "w-[88px]" : "w-64")}>
        <div className="relative h-full overflow-hidden rounded-3xl bg-[#0e1a2b] shadow-[0_20px_50px_-24px_rgba(14,26,43,0.8)]"><SidebarGlow />{content(false)}</div>
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-navy/40" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 overflow-hidden rounded-r-3xl bg-[#0e1a2b] shadow-xl"><SidebarGlow />{content(true)}</aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileMenuContext.Provider value={() => setMobileOpen(true)}>{children}</MobileMenuContext.Provider>
      </div>
    </div>
  );
}

/** Burgundy and navy glows, as on the landing page hero. */
function SidebarGlow() {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      <div className="absolute -left-20 -top-16 size-56 rounded-full bg-primary/45 blur-[70px]" />
      <div className="absolute -bottom-24 -right-16 size-56 rounded-full bg-[#2b4466]/70 blur-[70px]" />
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
