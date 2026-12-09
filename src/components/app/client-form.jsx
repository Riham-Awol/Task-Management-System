"use client";
import { useRouter } from "next/navigation";
import { FormDialog } from "@/components/forms/entity-form";
import { clientSchema } from "@/lib/validation";
import { saveClientAction } from "@/server/actions/projects";
import { CURRENCIES } from "@/lib/constants";

export function ClientDialog({ trigger, orgSlug, client, baseCurrency }) {
  const router = useRouter();
  return (
    <FormDialog wide trigger={trigger} title={client ? "Edit client" : "New client"} orgSlug={orgSlug} schema={clientSchema} action={saveClientAction} successMessage={client ? "Client updated" : "Client created"}
      fields={[
        { name: "name", label: "Client name", required: true },
        { name: "companyName", label: "Company / legal name" },
        { name: "email", label: "Billing email", type: "email" },
        { name: "phone", label: "Phone" },
        { name: "taxId", label: "Tax ID / TIN" },
        { name: "currency", label: "Default currency", type: "select", options: CURRENCIES.map((c) => ({ value: c, label: c })), placeholder: false },
        { name: "address", label: "Address", type: "textarea", rows: 2 },
        { name: "notes", label: "Internal notes", type: "textarea", rows: 2 },
      ]}
      defaultValues={client || { currency: baseCurrency }}
      transform={(d) => ({ ...d, id: client?.id })}
      onSuccess={(data) => !client && router.push(`/o/${orgSlug}/clients/${data.id}`)}
    />
  );
}
