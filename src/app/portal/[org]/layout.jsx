import Link from "next/link";
import { prisma } from "@/lib/db";
import { getPortalContext } from "@/lib/portal-context";
import { TopbarControls } from "@/components/app/topbar";
import { PortalNav } from "./nav";

export const metadata = { title: { default: "Client portal", template: "%s · Client portal" } };

export default async function PortalLayout({ children, params }) {
  const { org: slug } = await params;
  const ctx = await getPortalContext(slug);
  const [orgs, unread] = await Promise.all([
    prisma.membership.findMany({ where: { userId: ctx.userId, status: "ACTIVE", org: { suspendedAt: null } }, include: { org: true, role: true } }),
    prisma.notification.count({ where: { userId: ctx.userId, orgId: ctx.orgId, readAt: null } }),
  ]);
  const org = { name: ctx.org.name, slug: ctx.org.slug, logoUrl: ctx.org.logoUrl, isClientView: true };
  const base = `/portal/${slug}`;
  return (
    <div className="min-h-screen bg-background" style={{ "--brand": ctx.org.primaryColor }}>
      <header className="sticky top-0 z-30 px-3 pt-3 sm:px-4 lg:px-5">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-[#0e1a2b] text-white shadow-[0_20px_50px_-24px_rgba(14,26,43,0.8)]">
          <div className="pointer-events-none absolute inset-0" aria-hidden>
            <div className="absolute -left-16 -top-20 size-56 rounded-full bg-primary/45 blur-[70px]" />
            <div className="absolute -right-10 -top-16 size-48 rounded-full bg-[#2b4466]/70 blur-[70px]" />
          </div>
          <div className="relative flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-5">
            <Link href={base} className="flex min-w-0 items-center gap-2.5 font-bold">
              {ctx.org.logoUrl ? <img src={ctx.org.logoUrl} alt="" className="size-9 rounded-xl bg-white object-contain" /> : <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-linear-to-br from-primary to-[#a33a5e] text-base shadow-lg shadow-primary/40">{ctx.org.name[0]}</span>}
              <span className="truncate">{ctx.org.name}</span>
              <span className="hidden rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#e58aa4] sm:inline">Client portal</span>
            </Link>
            <div className="order-3 w-full sm:order-none sm:w-auto"><PortalNav base={base} /></div>
            <div className="ml-auto">
              <TopbarControls org={org} basePath={base} unread={unread}
                user={{ name: ctx.user.name, email: ctx.user.email, avatarColor: ctx.user.avatarColor, isSuperAdmin: ctx.user.isSuperAdmin }}
                orgs={orgs.map((m) => ({ name: m.org.name, slug: m.org.slug, isClient: m.role.isClient }))} />
            </div>
          </div>
        </div>
      </header>
      <main className="w-full px-3 py-6 sm:px-4 lg:px-5"><div className="app-enter mx-auto max-w-6xl">{children}</div></main>
    </div>
  );
}
