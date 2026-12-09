import { ShieldOff } from "lucide-react";
import { EmptyState } from "@/components/ui/misc";

export function Forbidden({ message = "Your role does not include access to this page. Ask an organization admin if you need it." }) {
  return <div data-forbidden><EmptyState icon={ShieldOff} title="You don't have access" description={message} className="mt-10" /></div>;
}
