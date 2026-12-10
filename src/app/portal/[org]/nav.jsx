"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function PortalNav({ base }) {
  const path = usePathname();
  const items = [
    { href: base, label: "Projects", active: path === base || path.startsWith(`${base}/projects`) },
    { href: `${base}/invoices`, label: "Invoices & payments", active: path.startsWith(`${base}/invoices`) },
    { href: `${base}/notifications`, label: "Notifications", active: path.startsWith(`${base}/notifications`) },
  ];
  return (
    <nav className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1 text-sm" aria-label="Client portal">
      {items.map((i) => <Link key={i.href} href={i.href} aria-current={i.active ? "page" : undefined} className={cn("whitespace-nowrap rounded-full px-3.5 py-1.5 font-medium text-white/65 transition hover:bg-white/10 hover:text-white", i.active && "bg-linear-to-r from-primary to-[#a33a5e] text-white shadow-[0_8px_20px_-8px_rgba(166,46,88,0.85)] hover:bg-transparent")}>{i.label}</Link>)}
    </nav>
  );
}
