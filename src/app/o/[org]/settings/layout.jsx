import { pageCtx } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import Link from "next/link";
import { UserCircle } from "lucide-react";
import { HeroBanner } from "@/components/ui/misc";
import { TabNav } from "@/components/app/filters";

export const metadata = { title: "Settings" };

export default async function SettingsLayout({ children, params }) {
  const ctx = await pageCtx(params);
  const b = `/o/${ctx.org.slug}/settings`;
  const s = hasPerm(ctx, "settings.manage");
  const tabs = [
    { href: b, label: "General & branding" },
    hasPerm(ctx, "member.manage") && { href: `${b}/members`, label: "Members & invitations" },
    hasPerm(ctx, "role.manage") && { href: `${b}/roles`, label: "Roles & permissions" },
    s && { href: `${b}/structure`, label: "Departments, statuses & fields" },
    s && { href: `${b}/workflows`, label: "Workflows & alerts" },
    (s || hasPerm(ctx, "project.create")) && { href: `${b}/templates`, label: "Project templates" },
    (s || hasPerm(ctx, "task.assign")) && { href: `${b}/checklists`, label: "Checklists" },
  ].filter(Boolean);
  return (
    <div className="space-y-6">
      <HeroBanner
        eyebrow={`Settings · ${ctx.org.name}`}
        title="Organization"
        highlight="settings."
        description="Branding, people, roles and how work flows. Your own profile, password and sessions are under Account."
        actions={<Link href="/account" className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full border border-white/20 bg-white/5 px-4 text-sm font-medium text-white backdrop-blur transition hover:bg-white/10"><UserCircle className="size-4" /> Account</Link>}
      >
        <TabNav tabs={tabs} variant="dark" />
      </HeroBanner>
      {children}
    </div>
  );
}
