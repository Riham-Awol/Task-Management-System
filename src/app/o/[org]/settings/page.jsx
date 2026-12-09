import Link from "next/link";
import { pageCtx } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { OrgSettingsForm } from "./forms";
import { serialize } from "@/lib/utils";

export default async function GeneralSettingsPage({ params }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "settings.manage")) {
    return (
      <Card><CardContent className="space-y-2 pt-5 text-sm">
        <p>Organization settings are managed by administrators.</p>
        <p><Link className="text-primary hover:underline" href="/account">Account</Link> — your profile, password and active sessions.</p>
        <p><Link className="text-primary hover:underline" href={`/o/${ctx.org.slug}/notifications`}>Notification preferences</Link></p>
        <p><Link className="text-primary hover:underline" href={`/o/${ctx.org.slug}/dashboard`}>Dashboard widgets</Link> — use “Customize” on the dashboard.</p>
      </CardContent></Card>
    );
  }
  const o = ctx.org;
  return (
    <Card className="max-w-3xl">
      <CardHeader><CardTitle>Organization profile & branding</CardTitle><CardDescription>Shown on invoices, reports and in the app. The brand color replaces the accent color throughout the interface.</CardDescription></CardHeader>
      <CardContent><OrgSettingsForm orgSlug={o.slug} org={serialize({ name: o.name, email: o.email, phone: o.phone, address: o.address, website: o.website, taxId: o.taxId, baseCurrency: o.baseCurrency, invoicePrefix: o.invoicePrefix, primaryColor: o.primaryColor, logoUrl: o.logoUrl })} /></CardContent>
    </Card>
  );
}
