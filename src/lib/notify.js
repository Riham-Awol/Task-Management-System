import { prisma } from "@/lib/db";
import { sendEmail, appUrl, emailEnabled } from "@/lib/email";

/**
 * Create in-app notifications (and optional emails) honoring each member's
 * notification preferences: prefs[type] = { inApp: bool, email: bool }.
 * In-app defaults to on, email defaults to off.
 */
export async function notify(db, { orgId, userIds, type, title, body = null, link = null, excludeUserId = null }) {
  const ids = [...new Set((userIds || []).filter(Boolean))].filter((id) => id !== excludeUserId);
  if (!ids.length) return 0;
  const members = await db.membership.findMany({
    where: { orgId, userId: { in: ids }, status: "ACTIVE" },
    select: { userId: true, notificationPrefs: true, user: { select: { email: true } } },
  });
  const inApp = [];
  const emails = [];
  for (const m of members) {
    const pref = (m.notificationPrefs || {})[type] || {};
    if (pref.inApp !== false) inApp.push({ orgId, userId: m.userId, type, title, body, link });
    if (pref.email === true) emails.push(m.user.email);
  }
  if (inApp.length) await db.notification.createMany({ data: inApp });
  if (emails.length && emailEnabled()) {
    // fire and forget: never block the business transaction on email
    Promise.all(emails.map((to) => sendEmail({ to, subject: `[TaskFlow] ${title}`, text: `${title}\n\n${body || ""}\n\n${link ? appUrl(link) : ""}` }))).catch(() => {});
  }
  return inApp.length;
}

/** Users holding a permission in the org (e.g. approvers to notify). */
export async function usersWithPermission(orgId, perm) {
  const members = await prisma.membership.findMany({
    where: { orgId, status: "ACTIVE", role: { permissions: { has: perm } } },
    select: { userId: true },
  });
  return members.map((m) => m.userId);
}
