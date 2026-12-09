import QRCode from "qrcode";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { sha256, verifyPassword } from "@/lib/auth/crypto";
import { encryptSecret, decryptSecret } from "@/lib/security/secrets";
import { generateSecret, verifyTotp, otpauthUri, generateRecoveryCodes, normalizeRecoveryCode } from "@/lib/security/totp";

const ISSUER = "TaskFlow";

/** Step 1: create a pending secret. Nothing changes for sign-in until it is confirmed. */
export async function startMfaEnrollment(userId) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (user.mfaEnabledAt) throw new AppError("Two-factor authentication is already on.");
  const secret = generateSecret();
  await prisma.user.update({ where: { id: userId }, data: { mfaPendingSecret: encryptSecret(secret) } });
  const uri = otpauthUri({ secret, account: user.email, issuer: ISSUER });
  const qrSvg = await QRCode.toString(uri, { type: "svg", margin: 1, width: 180 });
  return { secret, uri, qrSvg };
}

/** Step 2: the user proves the authenticator works; returns recovery codes (shown once). */
export async function confirmMfaEnrollment(userId, code) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (user.mfaEnabledAt) throw new AppError("Two-factor authentication is already on.");
  if (!user.mfaPendingSecret) throw new AppError("Start the setup again.");
  const secret = decryptSecret(user.mfaPendingSecret);
  const step = verifyTotp(secret, code);
  if (step === null) throw new AppError("That code is not valid. Check your device's clock and try the newest code.");
  const codes = generateRecoveryCodes();
  await prisma.user.update({
    where: { id: userId },
    data: { mfaSecret: user.mfaPendingSecret, mfaPendingSecret: null, mfaEnabledAt: new Date(), mfaLastStep: step, mfaRecoveryCodes: codes.map((c) => sha256(c)) },
  });
  return { recoveryCodes: codes };
}

/**
 * Check a TOTP or a recovery code for a user with MFA on. TOTP codes cannot be
 * replayed (each time step is accepted once); recovery codes are single use.
 */
export async function verifySecondFactor(userId, code) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user?.mfaEnabledAt || !user.mfaSecret) throw new AppError("Two-factor authentication is not on for this account.");
  const raw = String(code || "").trim();
  if (/^\d{6}$/.test(raw.replace(/\s/g, ""))) {
    const step = verifyTotp(decryptSecret(user.mfaSecret), raw, { afterStep: user.mfaLastStep ?? null });
    if (step === null) return null;
    // Conditional update: a concurrent request with the same code loses.
    const r = await prisma.user.updateMany({ where: { id: userId, OR: [{ mfaLastStep: null }, { mfaLastStep: { lt: step } }] }, data: { mfaLastStep: step } });
    return r.count ? "totp" : null;
  }
  const hash = sha256(normalizeRecoveryCode(raw));
  if (!user.mfaRecoveryCodes.includes(hash)) return null;
  await prisma.user.update({ where: { id: userId }, data: { mfaRecoveryCodes: user.mfaRecoveryCodes.filter((h) => h !== hash) } });
  return "recovery";
}

export async function disableMfa(userId, { password, code }) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user.mfaEnabledAt) throw new AppError("Two-factor authentication is not on.");
  if (!(await verifyPassword(password, user.passwordHash))) throw new AppError("Password is incorrect.");
  // Policy first, so a refused attempt does not use up a one-time code.
  const required = await prisma.membership.findMany({ where: { userId, status: "ACTIVE" }, include: { org: { select: { name: true, settings: true } } } });
  const blocking = required.filter((m) => m.org.settings?.requireMfa).map((m) => m.org.name);
  if (blocking.length) throw new AppError(`${blocking.join(", ")} requires two-factor authentication, so it cannot be turned off.`);
  if (!(await verifySecondFactor(userId, code))) throw new AppError("That code is not valid.");
  await prisma.user.update({ where: { id: userId }, data: { mfaEnabledAt: null, mfaSecret: null, mfaPendingSecret: null, mfaRecoveryCodes: [], mfaLastStep: null } });
}

export async function regenerateRecoveryCodes(userId, code) {
  if (!(await verifySecondFactor(userId, code))) throw new AppError("That code is not valid.");
  const codes = generateRecoveryCodes();
  await prisma.user.update({ where: { id: userId }, data: { mfaRecoveryCodes: codes.map((c) => sha256(c)) } });
  return { recoveryCodes: codes };
}

/** True when an org the context belongs to requires MFA and the user has not set it up. */
export function mfaSetupRequired(ctx) {
  return !!ctx.settings?.requireMfa && !ctx.user.mfaEnabledAt;
}
