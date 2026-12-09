import crypto from "node:crypto";
import bcrypt from "bcryptjs";

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export async function hashPassword(password) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password, hash) {
  if (!hash) return false;
  return bcrypt.compare(password, hash);
}

// Constant-time-ish dummy compare to reduce user-enumeration timing differences.
const DUMMY_HASH = "$2b$12$C6UzMDM.H6dfI/f/IKcEeO1PBF7EyFZ6tqM4h5vAaN3CNpZ5bQjXe";
export async function dummyVerify() {
  await bcrypt.compare("not-the-password", DUMMY_HASH);
  return false;
}
