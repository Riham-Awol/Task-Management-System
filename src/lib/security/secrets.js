import crypto from "node:crypto";

/**
 * Encryption at rest for secrets the app must read back (TOTP secrets, webhook
 * signing secrets, integration credentials). AES-256-GCM with a key from
 * ENCRYPTION_KEY (32 bytes, base64 or 64 hex characters). Never logged.
 *
 * Production refuses to run without ENCRYPTION_KEY. Development and tests fall
 * back to a fixed, publicly known key so the app works out of the box; data
 * encrypted with it must never be used in production.
 */
const DEV_KEY = crypto.createHash("sha256").update("costiq-development-only-key").digest();
let warned = false;

export function encryptionKey() {
  const raw = (process.env.ENCRYPTION_KEY || "").trim();
  if (!raw) {
    if (process.env.NODE_ENV === "production") throw new Error("ENCRYPTION_KEY is not set. Generate one with: openssl rand -base64 32");
    if (!warned && process.env.NODE_ENV !== "test") console.warn("[security] ENCRYPTION_KEY is not set; using the development key. Never do this in production.");
    warned = true;
    return DEV_KEY;
  }
  const key = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("ENCRYPTION_KEY must be 32 bytes (base64 or 64 hex characters).");
  return key;
}

export function encryptSecret(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
  return `v1:${Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64")}`;
}

export function decryptSecret(token) {
  if (!token || !String(token).startsWith("v1:")) throw new Error("Unsupported secret format");
  const buf = Buffer.from(String(token).slice(3), "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), buf.subarray(0, 12));
  decipher.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString("utf8");
}

/** Constant-time string comparison. */
export function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
