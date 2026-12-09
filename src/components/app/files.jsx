"use client";
import { useRef, useState } from "react";
import { Upload, Loader2, FileText, Download, Trash2, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmAction } from "@/components/app/confirm";
import { ActionButton } from "@/components/app/confirm";
import { uploadFileAction, deleteFileAction, toggleFileVisibilityAction } from "@/server/actions/org";
import { fmtDate } from "@/lib/utils";

const MAX = 10 * 1024 * 1024;

/** Upload button: posts multipart FormData to the server action (validated server-side). */
export function UploadButton({ orgSlug, target, category, label = "Upload file", clientVisibleOption, size = "sm", variant = "outline", folder }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const [shared, setShared] = useState(false);
  const router = useRouter();
  const onPick = async (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = "";
    if (!files.length) return;
    setBusy(true);
    for (const file of files) {
      if (file.size > MAX) { toast.error(`${file.name} is larger than 10 MB.`); continue; }
      const fd = new FormData();
      fd.set("file", file);
      for (const [k, v] of Object.entries(target)) if (v) fd.set(k, v);
      if (category) fd.set("category", category);
      if (folder) fd.set("folder", folder);
      if (shared) fd.set("clientVisible", "true");
      const res = await uploadFileAction(orgSlug, fd);
      if (res?.ok) toast.success(`Uploaded ${file.name}`);
      else toast.error(res?.error || `Could not upload ${file.name}`);
    }
    setBusy(false);
    router.refresh();
  };
  return (
    <div className="flex items-center gap-3">
      <input ref={ref} type="file" multiple className="hidden" onChange={onPick} />
      <Button type="button" size={size} variant={variant} disabled={busy} onClick={() => ref.current?.click()}>
        {busy ? <Loader2 className="animate-spin" /> : <Upload />} {label}
      </Button>
      {clientVisibleOption && <label className="flex items-center gap-1.5 text-xs text-muted-foreground"><input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} /> Share with client</label>}
    </div>
  );
}

function size(n) {
  return n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

export function FileList({ files, orgSlug, canManage, showVisibility, empty = "No files yet." }) {
  if (!files.length) return <p className="py-4 text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y rounded-md border bg-white">
      {files.map((f) => (
        <li key={f.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
          <FileText className="size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <a href={`/api/files/${f.id}?inline=1`} className="font-medium hover:text-primary" target="_blank" rel="noopener">{f.filename}</a>
            <div className="text-xs text-muted-foreground">{size(f.size)} · {f.uploadedBy?.name || "—"} · {fmtDate(f.createdAt)}{f.description ? ` · ${f.description}` : ""}</div>
          </div>
          {f.category !== "ATTACHMENT" && <Badge tone="slate">{f.category.toLowerCase()}</Badge>}
          {showVisibility && f.clientVisible && <Badge tone="indigo">Client visible</Badge>}
          <a href={`/api/files/${f.id}`} className="text-muted-foreground hover:text-foreground" aria-label="Download"><Download className="size-4" /></a>
          {canManage && showVisibility && (f.projectId || f.deliverableId) && (
            <ActionButton variant="ghost" size="icon" action={toggleFileVisibilityAction} orgSlug={orgSlug} input={f.id} success="Visibility updated" aria-label="Toggle client visibility">
              {f.clientVisible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </ActionButton>
          )}
          {canManage && (
            <ConfirmAction trigger={<button className="text-muted-foreground hover:text-red-600" aria-label="Delete file"><Trash2 className="size-4" /></button>} title="Delete file?" description={`"${f.filename}" will be permanently removed.`} destructive confirmLabel="Delete" action={deleteFileAction} orgSlug={orgSlug} buildInput={() => f.id} success="File deleted" />
          )}
        </li>
      ))}
    </ul>
  );
}
