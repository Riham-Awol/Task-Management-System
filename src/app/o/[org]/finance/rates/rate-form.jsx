"use client";
import { EntityForm } from "@/components/forms/entity-form";
import { exchangeRateSchema } from "@/lib/validation";
import { addExchangeRateAction } from "@/server/actions/org";
import { CURRENCIES } from "@/lib/constants";

export function RateForm({ orgSlug, base }) {
  return (
    <EntityForm orgSlug={orgSlug} schema={exchangeRateSchema} action={addExchangeRateAction} successMessage="Rate added" submitLabel="Add rate"
      fields={[
        { name: "currency", label: "Currency", type: "select", options: CURRENCIES.filter((c) => c !== base).map((c) => ({ value: c, label: c })), placeholder: false },
        { name: "rateToBase", label: `1 unit = ? ${base}`, placeholder: "0.0175", required: true },
        { name: "effectiveDate", label: "Effective date", type: "date", required: true, col: 2 },
      ]}
      defaultValues={{ currency: CURRENCIES.find((c) => c !== base), effectiveDate: new Date().toISOString().slice(0, 10) }}
      onSuccess={(_, form) => form.reset({ currency: form.getValues("currency"), rateToBase: "", effectiveDate: new Date().toISOString().slice(0, 10) })}
    />
  );
}
