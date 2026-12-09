"use server";
import { z } from "zod";
import { orgAction } from "@/lib/action";
import * as v from "@/lib/validation";
import * as org from "@/server/org";
import * as files from "@/server/files";
import { markNotificationsRead } from "@/server/comms";
import { DASHBOARD_WIDGETS } from "@/lib/constants";

export const updateOrgSettingsAction = orgAction(v.orgSettingsSchema, (ctx, d) => org.updateOrgSettings(ctx, d));
export const updateWorkflowSettingsAction = orgAction(v.workflowSettingsSchema, (ctx, d) => org.updateWorkflowSettings(ctx, d));
export const inviteMemberAction = orgAction(v.inviteSchema, (ctx, d) => org.inviteMember(ctx, d));
export const revokeInvitationAction = orgAction(v.id, (ctx, id) => org.revokeInvitation(ctx, id));
export const updateMemberAction = orgAction(v.memberUpdateSchema, (ctx, d) => org.updateMember(ctx, d));
export const removeMemberAction = orgAction(v.id, (ctx, id) => org.removeMember(ctx, id));
export const saveRoleAction = orgAction(v.roleSchema, (ctx, d) => org.saveRole(ctx, d));
export const deleteRoleAction = orgAction(v.id, (ctx, id) => org.deleteRole(ctx, id));
export const saveDepartmentAction = orgAction(v.departmentSchema, (ctx, d) => org.saveDepartment(ctx, d));
export const deleteDepartmentAction = orgAction(v.id, (ctx, id) => org.deleteDepartment(ctx, id));
export const saveTaskStatusAction = orgAction(v.taskStatusSchema, (ctx, d) => org.saveTaskStatus(ctx, d));
export const deleteTaskStatusAction = orgAction(v.id, (ctx, id) => org.deleteTaskStatus(ctx, id));
export const setDefaultTaskStatusAction = orgAction(v.id, (ctx, id) => org.setDefaultTaskStatus(ctx, id));
export const saveCustomFieldAction = orgAction(v.customFieldSchema, (ctx, d) => org.saveCustomField(ctx, d));
export const deleteCustomFieldAction = orgAction(v.id, (ctx, id) => org.deleteCustomField(ctx, id));
export const saveExpenseCategoryAction = orgAction(v.expenseCategorySchema, (ctx, d) => org.saveExpenseCategory(ctx, d));
export const toggleExpenseCategoryAction = orgAction(v.id, (ctx, id) => org.toggleExpenseCategory(ctx, id));
export const addExchangeRateAction = orgAction(v.exchangeRateSchema, (ctx, d) => org.addExchangeRate(ctx, d));
export const saveTemplateAction = orgAction(v.templateSchema, (ctx, d) => org.saveTemplate(ctx, d));
export const deleteTemplateAction = orgAction(v.id, (ctx, id) => org.deleteTemplate(ctx, id));
export const updateNotificationPrefsAction = orgAction(z.record(z.string(), z.object({ inApp: z.boolean().optional(), email: z.boolean().optional() })), (ctx, d) => org.updateNotificationPrefs(ctx, d), { allowClient: true });
export const updateDashboardWidgetsAction = orgAction(z.array(z.enum(Object.keys(DASHBOARD_WIDGETS))).max(20), (ctx, d) => org.updateDashboardWidgets(ctx, d));
export const markNotificationsReadAction = orgAction(z.array(z.string().max(64)).max(500).optional(), (ctx, ids) => markNotificationsRead(ctx, ids), { allowClient: true });

/** File upload (multipart FormData). */
export const uploadFileAction = orgAction(null, async (ctx, fd) => {
  if (!(fd instanceof FormData)) throw new Error("Invalid upload");
  const file = fd.get("file");
  if (!file || typeof file === "string") throw new Error("No file provided");
  const target = {};
  for (const k of ["projectId", "taskId", "bugId", "expenseId", "paymentId", "deliverableId"]) if (fd.get(k)) target[k] = String(fd.get(k));
  const att = await files.uploadAttachment(ctx, {
    file: { name: file.name, type: file.type, buffer: Buffer.from(await file.arrayBuffer()) },
    target,
    category: ["ATTACHMENT", "DOCUMENT", "RECEIPT", "EVIDENCE", "DELIVERABLE"].includes(fd.get("category")) ? fd.get("category") : undefined,
    folder: fd.get("folder") ? String(fd.get("folder")).slice(0, 80) : null,
    description: fd.get("description") ? String(fd.get("description")).slice(0, 500) : null,
    clientVisible: fd.get("clientVisible") === "true",
  });
  return { id: att.id };
});
export const deleteFileAction = orgAction(v.id, (ctx, id) => files.deleteAttachment(ctx, id));
export const toggleFileVisibilityAction = orgAction(v.id, (ctx, id) => files.toggleClientVisibility(ctx, id));
