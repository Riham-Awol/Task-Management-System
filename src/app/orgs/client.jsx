"use client";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { EntityForm } from "@/components/forms/entity-form";
import { Button } from "@/components/ui/button";
import { createOrgAction, logoutAction } from "@/server/actions/auth";
import { orgCreateSchema } from "@/lib/validation";
import { CURRENCIES } from "@/lib/constants";

export function CreateOrgForm() {
  const router = useRouter();
  return (
    <EntityForm
      schema={orgCreateSchema}
      defaultValues={{ name: "", baseCurrency: "USD" }}
      fields={[
        { name: "name", label: "Organization name", placeholder: "Acme Software" },
        { name: "baseCurrency", label: "Base currency", type: "select", placeholder: false, options: CURRENCIES.map((c) => ({ value: c, label: c })), help: "Used for consolidated financial reporting." },
      ]}
      action={createOrgAction}
      submitLabel="Create organization"
      successMessage="Organization created"
      onSuccess={(d) => router.push(d.redirect)}
    />
  );
}

export function SignOut({ className }) {
  return <Button variant="ghost" size="sm" className={className} onClick={() => logoutAction()}><LogOut className="size-4" /> Sign out</Button>;
}
