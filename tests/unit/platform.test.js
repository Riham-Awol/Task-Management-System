import { describe, it, expect } from "vitest";
import crypto from "node:crypto";
import { base32Encode, hotp, totp, verifyTotp, generateRecoveryCodes, normalizeRecoveryCode, otpauthUri } from "@/lib/security/totp";
import { encryptSecret, decryptSecret, safeEqual } from "@/lib/security/secrets";
import { nextRunAt } from "@/lib/schedule";

describe("TOTP (RFC 6238)", () => {
  const secret = base32Encode(Buffer.from("12345678901234567890"));
  it("matches the RFC test vectors", () => {
    expect(hotp(secret, 1)).toBe("287082");
    expect(totp(secret, 59000)).toBe("287082");
    expect(totp(secret, 1111111109000)).toBe("081804");
    expect(totp(secret, 2000000000000)).toBe("279037");
  });
  it("accepts ±1 step of drift, rejects older steps and malformed codes", () => {
    const now = 1_700_000_000_000;
    const step = Math.floor(now / 30000);
    expect(verifyTotp(secret, totp(secret, now - 30000), { now })).toBe(step - 1);
    expect(verifyTotp(secret, totp(secret, now - 90000), { now })).toBeNull();
    expect(verifyTotp(secret, "12345", { now })).toBeNull();
    // Replay protection: a step at or before the last used one is refused.
    expect(verifyTotp(secret, totp(secret, now), { now, afterStep: step })).toBeNull();
  });
  it("recovery codes are unique and normalize", () => {
    const codes = generateRecoveryCodes();
    expect(new Set(codes).size).toBe(10);
    expect(normalizeRecoveryCode(` ${codes[0].toUpperCase().replace("-", " ")} `)).toBe(codes[0]);
    expect(otpauthUri({ secret: "ABC", account: "a@b.c", issuer: "CostIQ" })).toMatch(/^otpauth:\/\/totp\/CostIQ%3Aa%40b\.c\?secret=ABC/);
  });
});

describe("secret encryption", () => {
  it("round-trips, uses a fresh IV, detects tampering", () => {
    const a = encryptSecret("hello"), b = encryptSecret("hello");
    expect(a).not.toBe(b);
    expect(a).not.toContain("hello");
    expect(decryptSecret(a)).toBe("hello");
    const raw = Buffer.from(a.slice(3), "base64");
    raw[raw.length - 1] ^= 1;
    expect(() => decryptSecret(`v1:${raw.toString("base64")}`)).toThrow();
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
  });
  it("refuses to run in production without a key", () => {
    const env = process.env.NODE_ENV, key = process.env.ENCRYPTION_KEY;
    process.env.NODE_ENV = "production";
    delete process.env.ENCRYPTION_KEY;
    try {
      expect(() => encryptSecret("x")).toThrow(/ENCRYPTION_KEY/);
      process.env.ENCRYPTION_KEY = crypto.randomBytes(32).toString("base64");
      expect(decryptSecret(encryptSecret("x"))).toBe("x");
    } finally {
      process.env.NODE_ENV = env;
      if (key === undefined) delete process.env.ENCRYPTION_KEY;
      else process.env.ENCRYPTION_KEY = key;
    }
  });
});

describe("report schedules", () => {
  const at = (s) => new Date(s);
  it("daily runs at the next hour slot", () => {
    expect(nextRunAt({ frequency: "DAILY", hourUtc: 6 }, at("2026-03-10T05:00:00Z")).toISOString()).toBe("2026-03-10T06:00:00.000Z");
    expect(nextRunAt({ frequency: "DAILY", hourUtc: 6 }, at("2026-03-10T06:00:00Z")).toISOString()).toBe("2026-03-11T06:00:00.000Z");
  });
  it("weekly picks the next matching weekday", () => {
    // 2026-03-10 is a Tuesday
    expect(nextRunAt({ frequency: "WEEKLY", dayOfWeek: 1, hourUtc: 6 }, at("2026-03-10T12:00:00Z")).toISOString()).toBe("2026-03-16T06:00:00.000Z");
    expect(nextRunAt({ frequency: "WEEKLY", dayOfWeek: 2, hourUtc: 13 }, at("2026-03-10T12:00:00Z")).toISOString()).toBe("2026-03-10T13:00:00.000Z");
  });
  it("monthly clamps to the last day of short months and rolls the year", () => {
    expect(nextRunAt({ frequency: "MONTHLY", dayOfMonth: 31, hourUtc: 6 }, at("2026-02-01T00:00:00Z")).toISOString()).toBe("2026-02-28T06:00:00.000Z");
    expect(nextRunAt({ frequency: "MONTHLY", dayOfMonth: 1, hourUtc: 6 }, at("2026-12-05T00:00:00Z")).toISOString()).toBe("2027-01-01T06:00:00.000Z");
  });
});
