import Link from "next/link";
import { portalCtx } from "@/lib/portal-context";
import { prisma } from "@/lib/db";
import { emailEnabled } from "@/lib/email";
import { PageHeader } from "@/components/ui/misc";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { NOTIFICATION_TYPES } from "@/lib/constants";
import { MarkAllRead, PrefsForm } from "@/app/o/[org]/notifications/client";
import { relTime } from "@/lib/utils";

export const metadata = { title: "Notifications" };
const CLIENT_TYPES = ["MILESTONE", "PAYMENT", "COMMENT", "MENTION"];

export default async function PortalNotifications({ params }) {
  const ctx = await portalCtx(params);
  const list = await prisma.notification.findMany({ where: { orgId: ctx.orgId, userId: ctx.userId }, orderBy: { createdAt: "desc" }, take: 200 });
  const unread = list.filter((n) => !n.readAt).length;
  const types = Object.fromEntries(Object.entries(NOTIFICATION_TYPES).filter(([k]) => CLIENT_TYPES.includes(k)));
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2">
        <PageHeader title="Notifications" description={`${unread} unread`} actions={unread > 0 && <MarkAllRead orgSlug={ctx.org.slug} />} />
        <Card><CardContent className="p-0">
          {list.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">You&apos;re all caught up.</p> : (
            <ul className="divide-y">{list.map((n) => (
              <li key={n.id} className={`flex gap-3 px-4 py-3 ${n.readAt ? "" : "bg-indigo-50/40"}`}>
                <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-primary"}`} />
                <div className="min-w-0 flex-1 text-sm">
                  {n.link ? <Link href={n.link} className="font-medium hover:text-primary">{n.title}</Link> : <span className="font-medium">{n.title}</span>}
                  {n.body && <p className="text-slate-600">{n.body}</p>}
                  <div className="text-xs text-muted-foreground">{relTime(n.createdAt)}</div>
                </div>
              </li>
            ))}</ul>
          )}
        </CardContent></Card>
      </div>
      <Card className="h-fit"><CardHeader><CardTitle>Preferences</CardTitle></CardHeader>
        <CardContent><PrefsForm orgSlug={ctx.org.slug} prefs={ctx.membership.notificationPrefs || {}} types={types} emailAvailable={emailEnabled()} /></CardContent></Card>
    </div>
  );
}
