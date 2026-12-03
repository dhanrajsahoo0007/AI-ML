import { afterEach, describe, expect, it, vi } from "vitest";
import { featureKilled, KILLABLE_FEATURES, parseFeaturesKill } from "./features-kill";
import { assertFeatureOn, createRoute, HttpError } from "./http";

// FEATURES_KILL (governance T-054): parsing, and enforcement in the route() wrapper before any session, body or
// database work. The real routes that declare a feature are tested in tests/unit/features-kill-routes.test.ts.

afterEach(() => vi.unstubAllEnvs());

describe("parseFeaturesKill", () => {
  it("reads a comma list like SECTIONS_KILL: trimmed, lower case, unknown names dropped", () => {
    expect([...parseFeaturesKill(" Checkout, sign-in ,bogus,,API-WRITES")].sort()).toEqual([
      "api-writes",
      "checkout",
      "sign-in",
    ]);
    expect(parseFeaturesKill(undefined).size).toBe(0);
    expect(parseFeaturesKill("").size).toBe(0);
    expect(featureKilled("newsletter-signup", "newsletter-signup")).toBe(true);
    expect(featureKilled("checkout", "newsletter-signup")).toBe(false);
  });

  it("knows exactly the four features of the runbook", () => {
    expect([...KILLABLE_FEATURES]).toEqual(["checkout", "sign-in", "newsletter-signup", "api-writes"]);
  });

  it("assertFeatureOn throws the uniform 503 with Retry-After", () => {
    vi.stubEnv("FEATURES_KILL", "checkout");
    expect(() => assertFeatureOn("sign-in")).not.toThrow();
    try {
      assertFeatureOn("checkout");
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).status).toBe(503);
      expect((err as HttpError).headers?.["Retry-After"]).toBe("300");
    }
  });
});

describe("route() enforces FEATURES_KILL", () => {
  const getSession = vi.fn(async () => ({ info: null }));
  const route = createRoute({ getSession, allowedOrigins: () => ["https://example.com"] });
  const handler = vi.fn(() => ({ ok: true }));
  const call = (h: ReturnType<typeof route>, method = "GET", path = "/api/x") =>
    h(new Request(`https://example.com${path}`, { method, headers: { origin: "https://example.com" } }), {
      params: Promise.resolve({}),
    });
  afterEach(() => {
    getSession.mockClear();
    handler.mockClear();
  });

  it("answers 503 with a plain message and Retry-After, before the session lookup and the handler", async () => {
    vi.stubEnv("FEATURES_KILL", "checkout");
    const res = await call(route({ auth: "user", feature: "checkout", handler }), "POST");
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("300");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { error: { code: string; message: string; details: unknown } };
    expect(body.error).toMatchObject({ code: "feature_unavailable", details: { feature: "checkout" } });
    expect(body.error.message).toMatch(/^Checkout is paused/);
    expect(getSession).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });

  it("leaves routes of other features alone", async () => {
    vi.stubEnv("FEATURES_KILL", "checkout");
    expect((await call(route({ feature: "newsletter-signup", handler }), "POST")).status).toBe(200);
    expect((await call(route({ handler }), "POST")).status).toBe(200);
  });

  it("accepts a list, or a function that picks the feature per request", async () => {
    vi.stubEnv("FEATURES_KILL", "sign-in");
    expect((await call(route({ feature: ["checkout", "sign-in"], handler }))).status).toBe(503);
    const perPath = route({
      feature: (r) => (new URL(r.url).pathname.startsWith("/api/auth/sign-in") ? "sign-in" : null),
      handler,
    });
    expect((await call(perPath, "GET", "/api/auth/sign-in/social")).status).toBe(503);
    expect((await call(perPath, "GET", "/api/auth/get-session")).status).toBe(200);
  });

  it("api-writes stops every state-changing method, but not reads", async () => {
    vi.stubEnv("FEATURES_KILL", "api-writes");
    const r = route({ handler });
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const res = await call(r, method);
      expect(res.status, method).toBe(503);
      expect(await res.json()).toMatchObject({ error: { details: { feature: "api-writes" } } });
    }
    expect((await call(r, "GET")).status).toBe(200);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("api-writes spares routes declared killable: false, or per request", async () => {
    vi.stubEnv("FEATURES_KILL", "api-writes");
    expect((await call(route({ killable: false, handler }), "POST")).status).toBe(200);
    const signOutOnly = route({ killable: (r) => !r.url.endsWith("/sign-out"), handler });
    expect((await call(signOutOnly, "POST", "/api/auth/sign-out")).status).toBe(200);
    expect((await call(signOutOnly, "POST", "/api/auth/update-user")).status).toBe(503);
  });

  it("does nothing while FEATURES_KILL is unset", async () => {
    expect((await call(route({ feature: "checkout", handler }), "POST")).status).toBe(200);
  });
});
