import { describe, it, expect } from "vitest";
import crypto from "node:crypto";
import { base32Encode, hotp, totp, verifyTotp, generateRecoveryCodes, normalizeRecoveryCode, otpauthUri } from "@/lib/security/totp";
import { encryptSecret, decryptSecret, safeEqual } from "@/lib/security/secrets";
import { isPrivateAddress } from "@/lib/security/net";
import { nextRunAt } from "@/lib/schedule";
import { matchesRule, automationRuleSchema, describeRule } from "@/lib/cost/automation";
import { classify, detectPeriod } from "@/lib/cost/assistant-intents";
import { signPayload } from "@/server/platform/webhooks";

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

describe("webhook safety", () => {
  it("classifies private and public addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });
  it("signs timestamp.body with HMAC-SHA256", () => {
    const expected = crypto.createHmac("sha256", "whsec_x").update("1700000000.{}").digest("hex");
    expect(signPayload("whsec_x", 1700000000, "{}")).toBe(expected);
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

describe("automation rule matching", () => {
  const f = { type: "UNASSIGNED_SEATS", confidence: "MEDIUM", impactAmount: "5000", departmentId: "d1" };
  it("applies type, confidence, impact and department conditions", () => {
    expect(matchesRule({}, f)).toBe(true);
    expect(matchesRule({ findingTypes: ["DUPLICATE_INVOICE"] }, f)).toBe(false);
    expect(matchesRule({ minConfidence: "HIGH" }, f)).toBe(false);
    expect(matchesRule({ minImpact: 4000 }, f)).toBe(true);
    expect(matchesRule({ minImpact: 6000 }, f)).toBe(false);
    expect(matchesRule({ minImpact: 1 }, { ...f, impactAmount: null })).toBe(false);
    expect(matchesRule({ departmentId: "d2" }, f)).toBe(false);
  });
  it("requires at least one action and describes the rule", () => {
    const base = { name: "r", conditions: {}, actions: {} };
    expect(automationRuleSchema.safeParse(base).success).toBe(false);
    const ok = automationRuleSchema.parse({ ...base, actions: { notifyRoleKeys: ["CFO"] } });
    expect(describeRule(ok.conditions, ok.actions)).toMatch(/notify CFO/);
  });
});

describe("assistant intent detection", () => {
  const now = new Date("2026-12-09T12:00:00Z");
  const c = (q) => classify(q, { supplierNames: ["Acme Supplies PLC", "Zoom"], now });
  it("routes questions to fixed lookups", () => {
    expect(c("How much did we spend last month?").intent).toBe("SPEND_TOTAL");
    expect(c("top suppliers this year").intent).toBe("TOP_SUPPLIERS");
    expect(c("spend by department").intent).toBe("SPEND_BY_DEPARTMENT");
    expect(c("how much did we pay zoom in march").params).toMatchObject({ supplier: "Zoom" });
    expect(c("do we have duplicate invoices?").params.types).toContain("DUPLICATE_INVOICE");
    expect(c("which licenses are unused").intent).toBe("LICENSES");
    expect(c("how much have we actually saved").intent).toBe("SAVINGS");
    expect(c("which budgets are over").intent).toBe("BUDGETS");
    expect(c("what's the weather").intent).toBe("UNKNOWN");
  });
  it("refuses actions and workforce judgements", () => {
    expect(c("who should we lay off?").intent).toBe("ACTION_REFUSED");
    expect(c("fire the least productive employee").intent).toBe("ACTION_REFUSED");
    expect(c("approve the Acme invoice").intent).toBe("ACTION_REFUSED");
    expect(c("pay supplier Zoom now").intent).toBe("ACTION_REFUSED");
  });
  it("parses periods", () => {
    expect(detectPeriod("last month", now)).toMatchObject({ label: "last month" });
    expect(detectPeriod("last month", now).from.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(detectPeriod("in march", now).from.toISOString()).toBe("2026-03-01T00:00:00.000Z");
    expect(detectPeriod("in december 2025", now).to.toISOString()).toBe("2025-12-31T23:59:59.999Z");
  });
});
