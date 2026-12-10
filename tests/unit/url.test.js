import { describe, it, expect, vi, afterEach } from "vitest";
import { baseUrl, appUrl } from "@/lib/url";

const clear = { APP_URL: "", VERCEL_ENV: "", VERCEL_URL: "", VERCEL_BRANCH_URL: "", VERCEL_PROJECT_PRODUCTION_URL: "" };
const set = (env) => { for (const [k, v] of Object.entries({ ...clear, ...env })) vi.stubEnv(k, v); };

describe("public base URL for invitation and email links", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses APP_URL when set, without a trailing slash", () => {
    set({ APP_URL: "https://tasks.example.com/", VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "other.vercel.app" });
    expect(appUrl("/invite/abc")).toBe("https://tasks.example.com/invite/abc");
  });

  it("falls back to the Vercel production domain in production", () => {
    set({ VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "taskflow.vercel.app", VERCEL_URL: "taskflow-abc123.vercel.app" });
    expect(appUrl("/invite/abc")).toBe("https://taskflow.vercel.app/invite/abc");
  });

  it("uses the branch URL on preview deployments", () => {
    set({ VERCEL_ENV: "preview", VERCEL_BRANCH_URL: "taskflow-git-dev.vercel.app", VERCEL_URL: "taskflow-xyz.vercel.app" });
    expect(baseUrl()).toBe("https://taskflow-git-dev.vercel.app");
  });

  it("defaults to localhost outside Vercel", () => {
    set({});
    expect(baseUrl()).toBe("http://localhost:3000");
  });
});
