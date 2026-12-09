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
    <nav className="flex gap-1 text-sm">
      {items.map((i) => <Link key={i.href} href={i.href} className={cn("rounded-md px-3 py-1.5 text-slate-300 hover:bg-white/10 hover:text-white", i.active && "bg-white/10 text-white")}>{i.label}</Link>)}
    </nav>
  );
}
