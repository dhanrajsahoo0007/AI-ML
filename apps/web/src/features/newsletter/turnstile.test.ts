import { describe, expect, it, vi } from "vitest";
import { turnstileConfig, turnstileFromEnv, TurnstileNotConfiguredError, TurnstileVerifier } from "./turnstile";
import { TURNSTILE_ACTION } from "./turnstile-config";

const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv;

function fakeFetch(response: unknown, status = 200) {
  const calls: FormData[] = [];
  const impl = (async (_url: string, init: RequestInit) => {
    calls.push(init.body as FormData);
    return new Response(JSON.stringify(response), { status });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

const optional = { appEnv: "preview", newsletterOn: true };

describe("Turnstile verifier", () => {
  it("is off without TURNSTILE_SECRET_KEY where it is optional", () => {
    expect(turnstileFromEnv(env({}), optional)).toBeNull();
    expect(turnstileFromEnv(env({ TURNSTILE_SECRET_KEY: "" }), optional)).toBeNull();
    expect(turnstileFromEnv(env({ TURNSTILE_SECRET_KEY: "0x4AAA" }), optional)).toBeInstanceOf(TurnstileVerifier);
  });

  it("posts secret, token and IP to Siteverify and accepts a success for our action", async () => {
    const { impl, calls } = fakeFetch({ success: true, action: TURNSTILE_ACTION });
    expect(await new TurnstileVerifier("secret", impl).verify("tok", "203.0.113.5")).toEqual({ ok: true });
    expect(calls[0].get("secret")).toBe("secret");
    expect(calls[0].get("response")).toBe("tok");
    expect(calls[0].get("remoteip")).toBe("203.0.113.5");
  });

  it("refuses a missing token without calling Cloudflare", async () => {
    const { impl, calls } = fakeFetch({ success: true });
    expect(await new TurnstileVerifier("secret", impl).verify(undefined, "ip")).toEqual({
      ok: false,
      reason: "missing",
    });
    expect(calls).toHaveLength(0);
  });

  it("refuses a failed check and a token made for another action", async () => {
    const failed = fakeFetch({ success: false, "error-codes": ["invalid-input-response"] });
    expect(await new TurnstileVerifier("s", failed.impl).verify("t", "ip")).toEqual({ ok: false, reason: "rejected" });
    const other = fakeFetch({ success: true, action: "login" });
    expect(await new TurnstileVerifier("s", other.impl).verify("t", "ip")).toEqual({ ok: false, reason: "rejected" });
  });

  it("fails closed as unavailable on HTTP errors, bad JSON and network errors", async () => {
    expect(await new TurnstileVerifier("s", fakeFetch({}, 500).impl).verify("t", "ip")).toMatchObject({
      reason: "unavailable",
    });
    expect(await new TurnstileVerifier("s", fakeFetch({ nope: 1 }).impl).verify("t", "ip")).toMatchObject({
      reason: "unavailable",
    });
    const throwing = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    expect(await new TurnstileVerifier("s", throwing).verify("t", "ip")).toMatchObject({ reason: "unavailable" });
  });
});

// T-062: production with the newsletter on must not silently run without a bot check.
describe("Turnstile config check (production with the newsletter on)", () => {
  const required = { appEnv: "production", newsletterOn: true };

  it("fails the check when the secret is missing or blank", () => {
    const cases: Record<string, string>[] = [{}, { TURNSTILE_SECRET_KEY: "" }, { TURNSTILE_SECRET_KEY: "   " }];
    for (const vars of cases) {
      expect(() => turnstileConfig(env(vars), required)).toThrow(TurnstileNotConfiguredError);
    }
    expect(turnstileConfig(env({ TURNSTILE_SECRET_KEY: "0x4AAA" }), required)).toEqual({ secret: "0x4AAA" });
  });

  it("does not require it elsewhere: other environments, or the newsletter off in production", () => {
    for (const ctx of [
      { appEnv: "staging", newsletterOn: true },
      { appEnv: "preview", newsletterOn: true },
      { appEnv: "local", newsletterOn: true },
      { appEnv: "production", newsletterOn: false },
    ]) {
      expect(turnstileConfig(env({}), ctx), JSON.stringify(ctx)).toBeNull();
    }
  });

  it("refuses every sign-up as unavailable (503) instead of skipping the check", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const verifier = turnstileFromEnv(env({}), required);
    expect(verifier).not.toBeNull();
    expect(await verifier!.verify("any-token", "203.0.113.5")).toEqual({ ok: false, reason: "unavailable" });
    expect(await verifier!.verify(undefined, "203.0.113.5")).toEqual({ ok: false, reason: "unavailable" });
  });

  it("by default reads the build's APP_ENV and section state, and never throws", () => {
    // Unit tests run without APP_ENV, so a missing secret is allowed here.
    expect(turnstileFromEnv(env({}))).toBeNull();
  });
});
