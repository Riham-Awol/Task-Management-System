import Link from "next/link";
import { pageCtx } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Palette } from "lucide-react";
import { CardIcon } from "@/components/ui/misc";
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
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
    <Card>
      <CardHeader><CardTitle className="flex items-center gap-3"><CardIcon icon={Palette} />Organization profile & branding</CardTitle><CardDescription>Shown on invoices, reports and in the app. The brand color replaces the accent color throughout the interface.</CardDescription></CardHeader>
      <CardContent><OrgSettingsForm orgSlug={o.slug} org={serialize({ name: o.name, email: o.email, phone: o.phone, address: o.address, website: o.website, taxId: o.taxId, baseCurrency: o.baseCurrency, invoicePrefix: o.invoicePrefix, primaryColor: o.primaryColor, logoUrl: o.logoUrl })} /></CardContent>
    </Card>
    <aside className="space-y-4 lg:sticky lg:top-24">
      <div className="relative overflow-hidden rounded-3xl bg-[#0e1a2b] p-5 text-white shadow-[0_30px_60px_-30px_rgba(14,26,43,0.7)]">
        <div className="pointer-events-none absolute -right-12 -top-12 size-40 rounded-full blur-[50px]" style={{ background: o.primaryColor, opacity: 0.6 }} aria-hidden />
        <div className="relative text-xs font-semibold uppercase tracking-[0.18em] text-[#e58aa4]">Current branding</div>
        <div className="relative mt-4 flex items-center gap-3">
          {o.logoUrl ? <img src={o.logoUrl} alt="" className="size-12 rounded-2xl bg-white object-contain" /> : <span className="grid size-12 place-items-center rounded-2xl text-xl font-bold shadow-lg" style={{ background: o.primaryColor }}>{o.name[0]}</span>}
          <div className="min-w-0"><div className="truncate font-semibold">{o.name}</div><div className="truncate text-xs text-white/60">{o.website || o.email || "No website or email set"}</div></div>
        </div>
        <div className="relative mt-5 flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-3">
          <span className="size-9 shrink-0 rounded-xl ring-2 ring-white/20" style={{ background: o.primaryColor }} />
          <div className="text-sm"><div className="font-medium">Brand color</div><div className="font-mono text-xs uppercase text-white/60">{o.primaryColor}</div></div>
        </div>
        <div className="relative mt-3 grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-3"><div className="text-xs text-white/60">Currency</div><div className="font-semibold">{o.baseCurrency}</div></div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-3"><div className="text-xs text-white/60">Invoice prefix</div><div className="font-semibold">{o.invoicePrefix}</div></div>
        </div>
      </div>
      <Card className="p-5 text-sm">
        <div className="font-semibold text-navy">Where this appears</div>
        <ul className="mt-2 space-y-1.5 text-muted-foreground">
          <li>• Invoices and their PDFs</li>
          <li>• Exported reports</li>
          <li>• Buttons and highlights in the app</li>
          <li>• The client portal</li>
        </ul>
      </Card>
    </aside>
    </div>
  );
}
