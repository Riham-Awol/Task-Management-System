import { pageCtx } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { PageHeader } from "@/components/ui/misc";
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
    hasPerm(ctx, "integration.manage") && { href: `${b}/integrations`, label: "API keys & webhooks" },
  ].filter(Boolean);
  return (
    <div>
      <PageHeader title="Settings" description={`Organization settings for ${ctx.org.name}. Your personal profile, password and sessions are under Account.`} />
      <TabNav tabs={tabs} />
      {children}
    </div>
  );
}
