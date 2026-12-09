import { prisma } from "@/lib/db";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { getAccessibleProject, getAccessibleTask, hasPerm, projectScope } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { validateUpload, sanitizeFilename, newStorageKey, putObject, deleteObject } from "@/lib/storage";

/** Resolve the upload target and check the uploader's rights. Returns the FK data + projectId. */
async function resolveTarget(ctx, target) {
  if (ctx.isClient) throw new ForbiddenError();
  if (target.taskId) {
    const t = await getAccessibleTask(ctx, target.taskId);
    return { data: { taskId: t.id, projectId: t.projectId }, projectId: t.projectId };
  }
  if (target.bugId) {
    const b = await prisma.bug.findFirst({ where: { id: target.bugId, orgId: ctx.orgId, project: projectScope(ctx) } });
    if (!b) throw new NotFoundError();
    return { data: { bugId: b.id, projectId: b.projectId }, projectId: b.projectId };
  }
  if (target.expenseId) {
    const e = await prisma.expense.findFirst({ where: { id: target.expenseId, orgId: ctx.orgId } });
    if (!e) throw new NotFoundError();
    if (e.submittedById !== ctx.userId && !hasPerm(ctx, "finance.manage")) throw new ForbiddenError();
    return { data: { expenseId: e.id }, projectId: e.projectId, category: "RECEIPT" };
  }
  if (target.paymentId) {
    if (!hasPerm(ctx, "finance.manage")) throw new ForbiddenError();
    const p = await prisma.payment.findFirst({ where: { id: target.paymentId, orgId: ctx.orgId } });
    if (!p) throw new NotFoundError();
    return { data: { paymentId: p.id }, projectId: p.projectId, category: "RECEIPT" };
  }
  if (target.deliverableId) {
    const d = await prisma.deliverable.findFirst({ where: { id: target.deliverableId, project: { orgId: ctx.orgId } } });
    if (!d) throw new NotFoundError();
    const p = await getAccessibleProject(ctx, d.projectId);
    if (!hasPerm(ctx, "milestone.manage") && p.managerId !== ctx.userId && !hasPerm(ctx, "document.manage")) throw new ForbiddenError();
    return { data: { deliverableId: d.id, projectId: d.projectId }, projectId: d.projectId, category: "DELIVERABLE" };
  }
  if (target.projectId) {
    const p = await getAccessibleProject(ctx, target.projectId);
    if (!hasPerm(ctx, "document.manage") && p.managerId !== ctx.userId) throw new ForbiddenError();
    return { data: { projectId: p.id }, projectId: p.id, category: "DOCUMENT" };
  }
  if (!hasPerm(ctx, "document.manage") && !hasPerm(ctx, "settings.manage")) throw new ForbiddenError();
  return { data: {}, projectId: null, category: "DOCUMENT" };
}

export async function uploadAttachment(ctx, { file, target = {}, category, folder, description, clientVisible }) {
  const filename = sanitizeFilename(file.name);
  const buffer = file.buffer;
  const mimeType = validateUpload({ filename, mimeType: file.type, buffer });
  const resolved = await resolveTarget(ctx, target);
  const key = newStorageKey(ctx.orgId, filename);
  await putObject(key, buffer, mimeType);
  try {
    const att = await prisma.attachment.create({
      data: {
        orgId: ctx.orgId, storageKey: key, filename, mimeType, size: buffer.length,
        category: category || resolved.category || "ATTACHMENT", folder: folder || null, description: description || null,
        clientVisible: !!clientVisible && !!(resolved.data.projectId || resolved.data.deliverableId),
        uploadedById: ctx.userId, ...resolved.data,
      },
    });
    await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "file.upload", entityType: "Attachment", entityId: att.id, projectId: resolved.projectId, summary: `Uploaded ${att.category.toLowerCase()} "${filename}" (${Math.round(buffer.length / 1024)} KB)`, ip: ctx.ip });
    return att;
  } catch (e) {
    await deleteObject(key);
    throw e;
  }
}

/** Can ctx download this attachment? Mirrors upload rules; clients see only shared, client-visible files. */
export async function authorizeAttachment(ctx, attachmentId) {
  const att = await prisma.attachment.findFirst({ where: { id: attachmentId, orgId: ctx.orgId }, include: { expense: true, deliverable: true } });
  if (!att) throw new NotFoundError();
  if (ctx.isClient) {
    if (!att.clientVisible) throw new NotFoundError();
    const pid = att.projectId || att.deliverable?.projectId;
    if (!pid) throw new NotFoundError();
    await getAccessibleProject(ctx, pid);
    if (att.deliverable && !att.deliverable.clientVisible) throw new NotFoundError();
    return att;
  }
  if (att.paymentId && !hasPerm(ctx, "finance.view")) throw new NotFoundError();
  if (att.expenseId && att.expense.submittedById !== ctx.userId && !hasPerm(ctx, "finance.view") && !hasPerm(ctx, "expense.approve")) throw new NotFoundError();
  if (att.taskId) await getAccessibleTask(ctx, att.taskId);
  else if (att.projectId) await getAccessibleProject(ctx, att.projectId);
  return att;
}

export async function deleteAttachment(ctx, attachmentId) {
  const att = await authorizeAttachment(ctx, attachmentId);
  if (att.uploadedById !== ctx.userId && !hasPerm(ctx, "document.manage")) throw new ForbiddenError();
  if ((att.paymentId || att.expenseId) && att.expense?.status && att.expense.status !== "PENDING") throw new AppError("Receipts of decided expenses are retained for accountability.");
  if (att.paymentId) throw new AppError("Payment receipts are retained for accountability.");
  await prisma.attachment.delete({ where: { id: att.id } });
  await deleteObject(att.storageKey);
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "file.delete", entityType: "Attachment", entityId: att.id, projectId: att.projectId, summary: `Deleted file "${att.filename}"`, ip: ctx.ip });
}

export async function toggleClientVisibility(ctx, attachmentId) {
  const att = await authorizeAttachment(ctx, attachmentId);
  if (!hasPerm(ctx, "document.manage")) throw new ForbiddenError();
  if (!att.projectId && !att.deliverableId) throw new AppError("Only project documents can be shared with clients.");
  await prisma.attachment.update({ where: { id: att.id }, data: { clientVisible: !att.clientVisible } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "file.share", entityType: "Attachment", entityId: att.id, projectId: att.projectId, summary: `${att.clientVisible ? "Unshared" : "Shared"} "${att.filename}" ${att.clientVisible ? "from" : "with"} client`, ip: ctx.ip });
}
