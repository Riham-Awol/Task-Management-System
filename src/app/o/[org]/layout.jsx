import { getOrgContext } from "@/lib/org-context";
import { prisma } from "@/lib/db";
import { buildNav } from "@/lib/nav";
import { hasPerm } from "@/lib/context";
import { Sidebar } from "@/components/app/shell";
import { Topbar } from "@/components/app/topbar";
import { runningTimer } from "@/server/time";
import { serialize } from "@/lib/utils";

export async function generateMetadata({ params }) {
  const { org } = await params;
  const o = await prisma.organization.findUnique({ where: { slug: org }, select: { name: true } });
  return { title: { default: o?.name || "TaskFlow", template: `%s · ${o?.name || "TaskFlow"}` } };
}

export default async function OrgLayout({ children, params }) {
  const { org: slug } = await params;
  const ctx = await getOrgContext(slug);
  const [orgs, unread, timer, myOpen, approvals, pendingExpenses] = await Promise.all([
    prisma.membership.findMany({ where: { userId: ctx.userId, status: "ACTIVE", org: { suspendedAt: null } }, include: { org: true, role: true } }),
    prisma.notification.count({ where: { userId: ctx.userId, orgId: ctx.orgId, readAt: null } }),
    runningTimer(ctx),
    prisma.task.count({ where: { orgId: ctx.orgId, archivedAt: null, assignees: { some: { userId: ctx.userId } }, status: { category: { notIn: ["DONE", "CANCELLED"] } } } }),
    hasPerm(ctx, "milestone.approve") ? prisma.milestone.count({ where: { orgId: ctx.orgId, approvalStatus: "SUBMITTED" } }) : 0,
    hasPerm(ctx, "expense.approve") ? prisma.expense.count({ where: { orgId: ctx.orgId, status: "PENDING" } }) : 0,
  ]);
  const nav = buildNav(ctx, { myOpen: myOpen || null, approvals: approvals || null, pendingExpenses: pendingExpenses || null });
  const org = { name: ctx.org.name, slug: ctx.org.slug, logoUrl: ctx.org.logoUrl, primaryColor: ctx.org.primaryColor };
  return (
    <div style={{ "--brand": ctx.org.primaryColor }}>
      <Sidebar nav={nav} org={org}>
        <Topbar
          org={org}
          user={{ name: ctx.user.name, email: ctx.user.email, avatarColor: ctx.user.avatarColor, isSuperAdmin: ctx.user.isSuperAdmin }}
          orgs={orgs.map((m) => ({ name: m.org.name, slug: m.org.slug, isClient: m.role.isClient }))}
          unread={unread}
          timer={timer ? serialize(timer) : null}
        />
        {ctx.org.isDemo && <div className="mx-3 mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-1.5 text-center text-xs text-amber-900 sm:mx-4 lg:mx-5">Demo workspace — every project, task and figure here is generated sample data.</div>}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-3 py-5 sm:px-4 sm:py-6 lg:px-6"><div className="app-enter min-h-full">{children}</div></main>
      </Sidebar>
    </div>
  );
}
