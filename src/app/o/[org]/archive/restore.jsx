"use client";
import { RotateCcw } from "lucide-react";
import { ActionButton } from "@/components/app/confirm";
import { archiveProjectAction, archiveClientAction } from "@/server/actions/projects";
import { archiveTaskAction } from "@/server/actions/tasks";

const ACTIONS = { project: archiveProjectAction, client: archiveClientAction, task: archiveTaskAction };

export function RestoreButton({ orgSlug, kind, id }) {
  return <ActionButton size="sm" variant="outline" action={ACTIONS[kind]} orgSlug={orgSlug} input={{ id, archive: false }} success="Restored"><RotateCcw /> Restore</ActionButton>;
}
