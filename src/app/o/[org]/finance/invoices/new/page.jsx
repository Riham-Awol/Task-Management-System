import { pageCtx, str } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { invoiceFormOptions } from "@/lib/finance-page";
import { Forbidden } from "@/components/app/forbidden";
import { Card, CardContent } from "@/components/ui/card";
import { InvoiceForm } from "@/components/finance/invoice-form";
import { serialize } from "@/lib/utils";

export const metadata = { title: "New invoice" };

export default async function NewInvoicePage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "finance.manage")) return <Forbidden />;
  const sp = await searchParams;
  const opts = await invoiceFormOptions(ctx);
  const p = opts.projects.find((x) => x.value === str(sp.project));
  return (
    <Card><CardContent className="pt-6">
      <h2 className="mb-4 text-base font-semibold">New invoice</h2>
      <InvoiceForm orgSlug={ctx.org.slug} {...serialize(opts)} baseCurrency={ctx.org.baseCurrency} defaultTerms={ctx.settings.invoiceTerms} defaults={p ? { projectId: p.value, clientId: p.clientId || "", currency: p.currency } : {}} />
    </CardContent></Card>
  );
}
