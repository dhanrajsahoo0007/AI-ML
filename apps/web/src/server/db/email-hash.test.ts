import { describe, expect, it } from "vitest";
import { emailHash, privacyHashSecret, PrivacyHashNotConfiguredError } from "./email-hash";

describe("emailHash (T-045)", () => {
  const secret = "unit-test-privacy-hash-secret-0123456789";

  it("is stable for the same address however it is written, and keyed", async () => {
    const a = await emailHash("Reader@Example.com ", secret);
    expect(a).toMatch(/^h1:[0-9a-f]{64}$/);
    expect(await emailHash("reader@example.com", secret)).toBe(a);
    expect(await emailHash("reader@example.com", `${secret}-other`)).not.toBe(a);
    expect(a).not.toContain("reader");
  });

  it("needs the real secret in staging and production, and accepts a dev one elsewhere", () => {
    expect(privacyHashSecret({ PRIVACY_HASH_SECRET: secret }, "production")).toBe(secret);
    expect(() => privacyHashSecret({}, "production")).toThrow(PrivacyHashNotConfiguredError);
    expect(() => privacyHashSecret({}, "staging")).toThrow(PrivacyHashNotConfiguredError);
    for (const env of ["local", "test", "preview"] as const) expect(privacyHashSecret({}, env)).toMatch(/dev-only/);
    expect(() => privacyHashSecret({ PRIVACY_HASH_SECRET: "short" }, "production")).toThrow();
  });
});
