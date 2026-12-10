import { prisma } from "@/lib/db";
import { brandedEmail } from "@/lib/email-template";
import { AppError } from "@/lib/errors";
import { hashPassword, verifyPassword, dummyVerify, randomToken, sha256 } from "@/lib/auth/crypto";
import { sendEmail, appUrl } from "@/lib/email";
import { DEFAULT_ROLES } from "@/lib/permissions";
import { DEFAULT_TASK_STATUSES, DEFAULT_EXPENSE_CATEGORIES, DEFAULT_ORG_SETTINGS } from "@/lib/constants";
import { writeAudit } from "@/lib/audit";

const AVATAR_COLORS = ["#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6"];

// ───────── rate limiting (DB-backed fixed window) ─────────
export async function rateLimit(key, limit, windowSec) {
  const now = new Date();
  const row = await prisma.rateLimit.findUnique({ where: { key } });
  if (!row || row.resetAt < now) {
    await prisma.rateLimit.upsert({ where: { key }, create: { key, count: 1, resetAt: new Date(now.getTime() + windowSec * 1000) }, update: { count: 1, resetAt: new Date(now.getTime() + windowSec * 1000) } });
    return true;
  }
  if (row.count >= limit) return false;
  await prisma.rateLimit.update({ where: { key }, data: { count: { increment: 1 } } });
  return true;
}

// ───────── tokens ─────────
async function issueToken(userId, type, hours) {
  const token = randomToken(32);
  await prisma.verificationToken.updateMany({ where: { userId, type, usedAt: null }, data: { usedAt: new Date() } });
  await prisma.verificationToken.create({ data: { userId, type, tokenHash: sha256(token), expiresAt: new Date(Date.now() + hours * 3600000) } });
  return token;
}

async function consumeToken(token, type) {
  const row = await prisma.verificationToken.findUnique({ where: { tokenHash: sha256(String(token || "")) } });
  if (!row || row.type !== type || row.usedAt || row.expiresAt < new Date()) throw new AppError("This link is invalid or has expired.");
  await prisma.verificationToken.update({ where: { id: row.id }, data: { usedAt: new Date() } });
  return row;
}

/** Check a password-reset link without using it up, so the page can say up front whether it still works. */
export async function peekResetToken(token) {
  if (!token) return null;
  const row = await prisma.verificationToken.findUnique({ where: { tokenHash: sha256(String(token)) }, include: { user: { select: { email: true } } } });
  if (!row || row.type !== "PASSWORD_RESET" || row.usedAt || row.expiresAt < new Date()) return null;
  return { email: row.user.email, expiresAt: row.expiresAt };
}

// Password accepted, second factor pending: a 5-minute single-use challenge.
export async function issueMfaChallenge(userId) {
  return issueToken(userId, "MFA_LOGIN", 5 / 60);
}

export async function findMfaChallenge(token) {
  const row = await prisma.verificationToken.findUnique({ where: { tokenHash: sha256(String(token || "")) } });
  if (!row || row.type !== "MFA_LOGIN" || row.usedAt || row.expiresAt < new Date()) return null;
  return row;
}

export async function completeMfaChallenge(id) {
  const r = await prisma.verificationToken.updateMany({ where: { id, usedAt: null }, data: { usedAt: new Date() } });
  if (!r.count) throw new AppError("This sign-in attempt has expired. Sign in again.");
}

export async function sendVerificationEmail(user) {
  const token = await issueToken(user.id, "EMAIL_VERIFY", 48);
  const mail = brandedEmail({
    greeting: `Hi ${user.name},`,
    heading: "Confirm your email address",
    preheader: "One click to verify your TaskFlow account.",
    paragraphs: [`Please confirm that ${user.email} is your email address.`],
    action: { label: "Verify email", url: appUrl(`/verify-email?token=${token}`) },
    footnote: "This link expires in 48 hours. If you didn't create a TaskFlow account, you can ignore this email.",
  });
  await sendEmail({ to: user.email, subject: "Verify your TaskFlow email", ...mail });
  return token;
}

export async function verifyEmail(token) {
  const row = await consumeToken(token, "EMAIL_VERIFY");
  await prisma.user.update({ where: { id: row.userId }, data: { emailVerifiedAt: new Date() } });
  return row.userId;
}

export async function requestPasswordReset(email) {
  const user = await prisma.user.findUnique({ where: { email } });
  // Same response whether or not the account exists (no enumeration).
  if (!user || user.disabledAt) return null;
  const token = await issueToken(user.id, "PASSWORD_RESET", 1);
  const mail = brandedEmail({
    greeting: `Hi ${user.name},`,
    heading: "Reset your password",
    preheader: "Use this link to choose a new TaskFlow password.",
    paragraphs: ["We received a request to reset the password for your TaskFlow account. Choose a new one with the button below."],
    action: { label: "Choose a new password", url: appUrl(`/reset-password?token=${token}`) },
    footnote: "This link works once and expires in 1 hour. Saving a new password signs you out on every device. If you didn't ask for this, ignore this email; your password stays the same.",
  });
  await sendEmail({ to: user.email, subject: "Reset your TaskFlow password", ...mail });
  return token;
}

export async function resetPassword(token, password) {
  const row = await consumeToken(token, "PASSWORD_RESET");
  await prisma.$transaction([
    prisma.user.update({ where: { id: row.userId }, data: { passwordHash: await hashPassword(password), emailVerifiedAt: new Date() } }),
    // Invalidate every existing session after a password reset.
    prisma.session.deleteMany({ where: { userId: row.userId } }),
  ]);
  return row.userId;
}

// ───────── users ─────────
export async function registerUser({ name, email, password }) {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw new AppError("An account with this email already exists. Try signing in.");
  const user = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash: await hashPassword(password),
      avatarColor: AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)],
    },
  });
  return user;
}

export async function authenticate({ email, password }) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    await dummyVerify();
    throw new AppError("Incorrect email or password.");
  }
  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) throw new AppError("Incorrect email or password.");
  if (user.disabledAt) throw new AppError("This account has been disabled. Contact your administrator.");
  return user;
}

export async function changePassword(userId, currentPassword, newPassword, keepSessionTokenHash) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!(await verifyPassword(currentPassword, user.passwordHash))) throw new AppError("Current password is incorrect.");
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(newPassword) } }),
    prisma.session.deleteMany({ where: { userId, NOT: { tokenHash: keepSessionTokenHash || "" } } }),
  ]);
}

// ───────── organizations ─────────
export function slugify(name) {
  return String(name).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "org";
}

async function uniqueSlug(name) {
  const base = slugify(name);
  let slug = base;
  for (let i = 2; await prisma.organization.findUnique({ where: { slug } }); i++) slug = `${base}-${i}`;
  return slug;
}

/** Create an organization with default roles, statuses, categories; the creator becomes Owner. */
export async function createOrganization(userId, { name, baseCurrency = "USD" }) {
  const slug = await uniqueSlug(name);
  return prisma.$transaction(async (tx) => {
    const org = await tx.organization.create({ data: { name, slug, baseCurrency, settings: DEFAULT_ORG_SETTINGS } });
    for (const r of DEFAULT_ROLES) {
      await tx.role.create({ data: { orgId: org.id, key: r.key, name: r.name, description: r.description, permissions: r.permissions, isSystem: true, isClient: !!r.isClient } });
    }
    await tx.taskStatus.createMany({ data: DEFAULT_TASK_STATUSES.map((s) => ({ ...s, orgId: org.id, isDefault: !!s.isDefault })) });
    await tx.expenseCategory.createMany({ data: DEFAULT_EXPENSE_CATEGORIES.map(([key, name]) => ({ orgId: org.id, key, name })) });
    await tx.department.createMany({ data: ["Engineering", "Design", "QA", "Management", "Finance"].map((name) => ({ orgId: org.id, name })) });
    const owner = await tx.role.findUnique({ where: { orgId_key: { orgId: org.id, key: "OWNER" } } });
    await tx.membership.create({ data: { orgId: org.id, userId, roleId: owner.id } });
    await writeAudit(tx, { orgId: org.id, actorId: userId, action: "org.create", entityType: "Organization", entityId: org.id, summary: `Created organization ${name}` });
    return org;
  });
}

// ───────── invitations ─────────
export async function getInvitation(token) {
  const inv = await prisma.invitation.findUnique({ where: { tokenHash: sha256(String(token || "")) }, include: { org: true, role: true } });
  if (!inv || inv.acceptedAt || inv.revokedAt || inv.expiresAt < new Date()) return null;
  return inv;
}

export async function acceptInvitation(token, user) {
  const inv = await getInvitation(token);
  if (!inv) throw new AppError("This invitation is invalid or has expired.");
  if (inv.email.toLowerCase() !== user.email.toLowerCase()) throw new AppError("This invitation was sent to a different email address.");
  return prisma.$transaction(async (tx) => {
    const existing = await tx.membership.findUnique({ where: { orgId_userId: { orgId: inv.orgId, userId: user.id } } });
    if (!existing) {
      await tx.membership.create({ data: { orgId: inv.orgId, userId: user.id, roleId: inv.roleId, clientId: inv.clientId } });
    }
    await tx.invitation.update({ where: { id: inv.id }, data: { acceptedAt: new Date() } });
    // An invitation proves control of the email address.
    if (!user.emailVerifiedAt) await tx.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
    await writeAudit(tx, { orgId: inv.orgId, actorId: user.id, action: "member.join", entityType: "Membership", entityId: user.id, summary: `${user.name} joined as ${inv.role.name}` });
    return inv.org;
  });
}
