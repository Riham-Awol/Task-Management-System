import { describe, it, expect, vi, afterEach } from "vitest";

async function loadStorage(env) {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  return import("@/lib/storage");
}

describe("storage on Vercel", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("keeps the configured upload limit off Vercel", async () => {
    const s = await loadStorage({ VERCEL: "", MAX_UPLOAD_MB: "10" });
    expect(s.MAX_UPLOAD_BYTES).toBe(10 * 1024 * 1024);
  });

  it("caps uploads at 4 MB on Vercel, below its 4.5 MB body limit", async () => {
    const s = await loadStorage({ VERCEL: "1", MAX_UPLOAD_MB: "10" });
    expect(s.MAX_UPLOAD_BYTES).toBe(4 * 1024 * 1024);
  });

  it("refuses the local disk driver on Vercel", async () => {
    const s = await loadStorage({ VERCEL: "1", STORAGE_DRIVER: "local" });
    await expect(s.putObject("org/x.png", Buffer.from("x"), "image/png")).rejects.toThrow(/STORAGE_DRIVER=supabase/);
  });
});
