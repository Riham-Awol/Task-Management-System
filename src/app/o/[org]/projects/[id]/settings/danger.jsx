"use client";
import { useRouter } from "next/navigation";
import { Archive, Copy, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/app/confirm";
import { archiveProjectAction, deleteProjectAction, saveAsTemplateAction } from "@/server/actions/projects";

export function DangerZone({ orgSlug, project, canTemplate, canDelete }) {
  const router = useRouter();
  return (
    <div className="flex flex-wrap gap-2">
      {canTemplate && <ConfirmAction trigger={<Button variant="outline"><Copy /> Save as template</Button>} title="Save as project template" description="Milestones and tasks (with relative dates and estimates) are copied into a reusable template." reason="optional" reasonLabel="Template name" action={saveAsTemplateAction} orgSlug={orgSlug} buildInput={(r) => ({ id: project.id, name: r })} success="Template saved" />}
      <ConfirmAction trigger={<Button variant="outline"><Archive /> {project.archived ? "Restore project" : "Archive project"}</Button>} title={project.archived ? "Restore project?" : "Archive project?"} action={archiveProjectAction} orgSlug={orgSlug} buildInput={() => ({ id: project.id, archive: !project.archived })} success={project.archived ? "Project restored" : "Project archived"} />
      {canDelete && <ConfirmAction trigger={<Button variant="destructive"><Trash2 /> Delete project</Button>} title="Delete project permanently?" description="All tasks, milestones, files and discussions will be removed. Projects with invoices, payments or expenses cannot be deleted — archive them instead." destructive typeToConfirm={project.name} confirmLabel="Delete forever" action={deleteProjectAction} orgSlug={orgSlug} buildInput={(_, typed) => ({ id: project.id, confirmName: typed })} success="Project deleted" onSuccess={() => router.push(`/o/${orgSlug}/projects`)} />}
    </div>
  );
}
