import Link from "next/link";
import { prisma } from "@/lib/db";
import { getPortalContext } from "@/lib/portal-context";
import { Topbar } from "@/components/app/topbar";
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
    <div className="min-h-screen bg-slate-50" style={{ "--brand": ctx.org.primaryColor }}>
      <div className="bg-[#0f172a] text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
          <Link href={base} className="flex items-center gap-2 font-semibold">
            {ctx.org.logoUrl ? <img src={ctx.org.logoUrl} alt="" className="size-7 rounded object-contain" /> : <span className="grid size-7 place-items-center rounded bg-indigo-500 text-sm">{ctx.org.name[0]}</span>}
            {ctx.org.name}<span className="text-xs font-normal text-slate-400">Client portal</span>
          </Link>
          <PortalNav base={base} />
        </div>
      </div>
      <Topbar org={org} basePath={base} isClient unread={unread}
        user={{ name: ctx.user.name, email: ctx.user.email, avatarColor: ctx.user.avatarColor, isSuperAdmin: ctx.user.isSuperAdmin }}
        orgs={orgs.map((m) => ({ name: m.org.name, slug: m.org.slug, isClient: m.role.isClient }))} />
      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
