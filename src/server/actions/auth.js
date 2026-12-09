"use server";
import { headers, cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { createSession, destroySession, getCurrentUser, clientIp, SESSION_COOKIE } from "@/lib/auth/session";
import { sha256 } from "@/lib/auth/crypto";
import { toActionError } from "@/lib/action";
import { AppError } from "@/lib/errors";
import { registerSchema, loginSchema, forgotSchema, resetSchema, profileSchema, changePasswordSchema, orgCreateSchema } from "@/lib/validation";
import * as auth from "@/server/auth";

async function limited(key, limit, windowSec) {
  const ip = clientIp(await headers()) || "unknown";
  if (!(await auth.rateLimit(`${key}:${ip}`, limit, windowSec))) throw new AppError("Too many attempts. Please wait a few minutes and try again.");
}

async function wrap(fn) {
  try {
    return { ok: true, data: (await fn()) ?? null };
  } catch (e) {
    return toActionError(e);
  }
}

async function postLoginPath(user) {
  const m = await prisma.membership.findMany({ where: { userId: user.id, status: "ACTIVE" }, include: { org: true, role: true } });
  if (m.length === 1) return m[0].role.isClient ? `/portal/${m[0].org.slug}` : `/o/${m[0].org.slug}/dashboard`;
  return "/orgs";
}

export async function registerAction(_slug, input) {
  return wrap(async () => {
    await limited("register", 10, 3600);
    const data = registerSchema.parse(input);
    let invitation = null;
    if (data.inviteToken) {
      invitation = await auth.getInvitation(data.inviteToken);
      if (!invitation) throw new AppError("This invitation is invalid or has expired.");
      if (invitation.email.toLowerCase() !== data.email) throw new AppError("Use the email address the invitation was sent to.");
    }
    const user = await auth.registerUser(data);
    await createSession(user.id);
    if (invitation) {
      const org = await auth.acceptInvitation(data.inviteToken, user);
      return { redirect: invitation.role.isClient ? `/portal/${org.slug}` : `/o/${org.slug}/dashboard` };
    }
    await auth.sendVerificationEmail(user);
    if (data.orgName) {
      const org = await auth.createOrganization(user.id, { name: data.orgName, baseCurrency: "USD" });
      return { redirect: `/o/${org.slug}/dashboard?welcome=1` };
    }
    return { redirect: "/orgs" };
  });
}

export async function loginAction(_slug, input) {
  return wrap(async () => {
    const data = loginSchema.parse(input);
    await limited(`login:${data.email}`, 10, 900);
    const user = await auth.authenticate(data);
    await createSession(user.id);
    if (input?.inviteToken) {
      const org = await auth.acceptInvitation(input.inviteToken, user);
      return { redirect: `/o/${org.slug}/dashboard` };
    }
    const next = typeof input?.next === "string" && input.next.startsWith("/") && !input.next.startsWith("//") ? input.next : null;
    return { redirect: next || (await postLoginPath(user)) };
  });
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}

export async function forgotPasswordAction(_slug, input) {
  return wrap(async () => {
    await limited("forgot", 5, 900);
    const { email } = forgotSchema.parse(input);
    await auth.requestPasswordReset(email);
    return { message: "If an account exists for that email, a reset link has been sent." };
  });
}

export async function resetPasswordAction(_slug, input) {
  return wrap(async () => {
    await limited("reset", 10, 900);
    const { token, password } = resetSchema.parse(input);
    await auth.resetPassword(token, password);
    return { redirect: "/login?reset=1" };
  });
}

export async function resendVerificationAction() {
  return wrap(async () => {
    const user = await getCurrentUser();
    if (!user) throw new AppError("Sign in first.");
    if (user.emailVerifiedAt) return { message: "Your email is already verified." };
    await limited(`verify:${user.id}`, 3, 900);
    await auth.sendVerificationEmail(user);
    return { message: "Verification email sent." };
  });
}

export async function updateProfileAction(_slug, input) {
  return wrap(async () => {
    const user = await getCurrentUser();
    if (!user) throw new AppError("Sign in first.");
    const data = profileSchema.parse(input);
    await prisma.user.update({ where: { id: user.id }, data });
  });
}

export async function changePasswordAction(_slug, input) {
  return wrap(async () => {
    const user = await getCurrentUser();
    if (!user) throw new AppError("Sign in first.");
    const data = changePasswordSchema.parse(input);
    const token = (await cookies()).get(SESSION_COOKIE)?.value;
    await auth.changePassword(user.id, data.currentPassword, data.newPassword, token ? sha256(token) : null);
  });
}

export async function revokeSessionAction(_slug, sessionId) {
  return wrap(async () => {
    const user = await getCurrentUser();
    if (!user) throw new AppError("Sign in first.");
    await prisma.session.deleteMany({ where: { id: String(sessionId), userId: user.id } });
  });
}

export async function createOrgAction(_slug, input) {
  return wrap(async () => {
    const user = await getCurrentUser();
    if (!user) throw new AppError("Sign in first.");
    await limited(`org:${user.id}`, 10, 3600);
    const data = orgCreateSchema.parse(input);
    const org = await auth.createOrganization(user.id, data);
    return { redirect: `/o/${org.slug}/dashboard?welcome=1` };
  });
}

export async function acceptInviteAction(_slug, token) {
  return wrap(async () => {
    const user = await getCurrentUser();
    if (!user) throw new AppError("Sign in first.");
    const inv = await auth.getInvitation(token);
    const org = await auth.acceptInvitation(token, user);
    return { redirect: inv?.role.isClient ? `/portal/${org.slug}` : `/o/${org.slug}/dashboard` };
  });
}
