import { pageCtx } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { PageHeader } from "@/components/ui/misc";
import { TabNav } from "@/components/app/filters";
import { Forbidden } from "@/components/app/forbidden";

export const metadata = { title: "Finance" };

export default async function FinanceLayout({ children, params }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "finance.view") && !hasPerm(ctx, "expense.submit")) return <Forbidden />;
  const b = `/o/${ctx.org.slug}/finance`;
  const fin = hasPerm(ctx, "finance.view");
  const tabs = [
    fin && { href: b, label: "Overview" },
    fin && { href: `${b}/invoices`, label: "Invoices", match: (p) => p.startsWith(`${b}/invoices`) },
    fin && { href: `${b}/payments`, label: "Payments" },
    fin && { href: `${b}/schedules`, label: "Payment schedules" },
    { href: `${b}/expenses`, label: fin || hasPerm(ctx, "expense.approve") ? "Expenses" : "My expenses" },
    fin && { href: `${b}/rates`, label: "Exchange rates" },
  ].filter(Boolean);
  return (
    <div>
      <PageHeader title="Finance" description={`Amounts are kept in their original currency; consolidated figures use manual exchange rates into ${ctx.org.baseCurrency}.`} />
      <TabNav tabs={tabs} />
      {children}
    </div>
  );
}
