"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Bookmark, BookmarkPlus, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/forms/entity-form";
import { ConfirmAction } from "@/components/app/confirm";
import * as W from "@/server/actions/work";
import * as v from "@/lib/validation";
import { cleanViewQuery, sameView } from "@/lib/view-query";
import { cn } from "@/lib/utils";

/** Saved filter sets above the task workspace: one click to apply, owner can remove. */
export function SavedViews({ views, orgSlug, canShare }) {
  const pathname = usePathname();
  const sp = useSearchParams();
  const current = sp.toString();
  const hasFilters = !!cleanViewQuery(current);
  const matching = views.find((x) => sameView(x.query, current));
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2" aria-label="Saved views">
      <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground"><Bookmark className="size-3.5" /> Views</span>
      {views.length === 0 && <span className="text-xs text-muted-foreground">Set some filters, then save them as a view.</span>}
      {views.map((x) => {
        const active = matching?.id === x.id;
        return (
          <span key={x.id} className={cn("inline-flex items-center rounded-full border text-xs", active ? "border-primary bg-primary/10 text-primary" : "bg-white text-slate-700 hover:bg-muted")}>
            <Link href={`${pathname}?${x.query}`} aria-current={active ? "true" : undefined} className="flex items-center gap-1 py-1 pl-2.5 pr-2 font-medium" title={x.shared ? `Shared by ${x.owner.name}` : "Only you see this view"}>
              {x.shared && <Users className="size-3" aria-label="Shared" />}{x.name}
            </Link>
            {x.canEdit && (
              <ConfirmAction
                trigger={<button type="button" className="-ml-1 mr-1 grid size-5 place-items-center rounded-full text-muted-foreground hover:bg-slate-200 hover:text-foreground" aria-label={`Delete view ${x.name}`}><X className="size-3" /></button>}
                title={`Delete the view "${x.name}"?`}
                description={x.shared ? "It is shared, so it disappears for everyone." : "Only the shortcut is removed; no tasks change."}
                destructive confirmLabel="Delete" action={W.deleteViewAction} orgSlug={orgSlug} input={x.id} success="View deleted"
              />
            )}
          </span>
        );
      })}
      {hasFilters && !matching && (
        <FormDialog
          trigger={<Button size="sm" variant="ghost" className="h-7 text-xs"><BookmarkPlus /> Save view</Button>}
          title="Save these filters as a view"
          description="The current filters and layout become a one-click view above your tasks."
          orgSlug={orgSlug}
          schema={v.savedViewSchema}
          action={W.saveViewAction}
          successMessage="View saved"
          fields={[
            { name: "name", label: "Name", required: true, placeholder: "e.g. My urgent work", col: 2 },
            canShare && { name: "shared", label: "Share with everyone in the organization", type: "checkbox", col: 2 },
          ].filter(Boolean)}
          defaultValues={{ name: "", shared: false, query: current }}
          transform={(d) => ({ ...d, query: current })}
        />
      )}
    </div>
  );
}
