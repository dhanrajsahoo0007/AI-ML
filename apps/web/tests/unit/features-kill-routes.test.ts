import { afterEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/server/db/client";
import type { NextRouteHandler } from "@/server/http";

// FEATURES_KILL (governance T-054) on the real routes: each feature's routes answer 503 with Retry-After before
// any session, body or database work (no database here: a route that got past the switch would fail differently).

const ORIGIN = "http://localhost:3001";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

function kill(value: string) {
  vi.stubEnv("FEATURES_KILL", value);
  vi.stubEnv("BETTER_AUTH_URL", ORIGIN);
  // The newsletter routes answer 404 unless the build lists the newsletter section (next.config.ts inlines this).
  vi.stubEnv(
    "SECTION_NAV",
    JSON.stringify([
      {
        key: "newsletter",
        kind: "newsletter",
        label: "Newsletter",
        href: "/newsletter",
        icon: "mail",
        navGroup: "more",
      },
    ])
  );
}

async function post(handler: NextRouteHandler, path: string, body: unknown = {}) {
  const request = new Request(new URL(path, ORIGIN), {
    method: "POST",
    headers: { origin: ORIGIN, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return handler(request, { params: Promise.resolve({}) });
}

async function expectKilled(response: Response, feature: string) {
  expect(response.status).toBe(503);
  expect(response.headers.get("retry-after")).toBe("300");
  expect(await response.json()).toMatchObject({ error: { code: "feature_unavailable", details: { feature } } });
}

describe("checkout", () => {
  it("POST /api/billing/checkout", async () => {
    kill("checkout");
    const { POST } = await import("@/app/api/billing/checkout/route");
    await expectKilled(await post(POST, "/api/billing/checkout", { plan: "pro_monthly" }), "checkout");
  });
});

describe("sign-in", () => {
  it("the sign-in and callback paths of /api/auth/*, not the rest", async () => {
    const { authKillFeature, authWritesKillable } = await import("@/features/auth/route");
    const at = (p: string) => new Request(new URL(p, ORIGIN));
    expect(authKillFeature(at("/api/auth/sign-in/social"))).toBe("sign-in");
    expect(authKillFeature(at("/api/auth/callback/google"))).toBe("sign-in");
    expect(authKillFeature(at("/api/auth/get-session"))).toBeNull();
    expect(authKillFeature(at("/api/auth/sign-out"))).toBeNull();
    // Signing out stays possible while api-writes is killed.
    expect(authWritesKillable(at("/api/auth/sign-out"))).toBe(false);
    expect(authWritesKillable(at("/api/auth/update-user"))).toBe(true);
  });

  it("POST /api/auth/sign-in/social through the route", async () => {
    kill("sign-in");
    const { POST } = await import("@/app/api/auth/[...all]/route");
    await expectKilled(await post(POST, "/api/auth/sign-in/social", { provider: "google" }), "sign-in");
  });

  it("Better Auth's own hook refuses a sign-in that bypasses the wrapper", async () => {
    kill("sign-in");
    vi.stubEnv("APP_ENV", "test");
    vi.stubEnv("BETTER_AUTH_SECRET", "vitest-secret-0123456789abcdef0123456789abcdef");
    vi.stubEnv("GOOGLE_CLIENT_ID", "id");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret");
    const { createAuth } = await import("@/features/auth/server");
    // The hook throws before any database work, so a stub handle is enough.
    const auth = createAuth({} as Db);
    const response = await auth.handler(
      new Request(`${ORIGIN}/api/auth/sign-in/social`, {
        method: "POST",
        headers: { origin: ORIGIN, "content-type": "application/json" },
        body: JSON.stringify({ provider: "google" }),
      })
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "FEATURE_UNAVAILABLE" });
  });
});

describe("newsletter-signup", () => {
  it("POST /api/newsletter/subscribe and /confirm", async () => {
    kill("newsletter-signup");
    const subscribe = await import("@/app/api/newsletter/subscribe/route");
    const confirm = await import("@/app/api/newsletter/confirm/route");
    await expectKilled(
      await post(subscribe.POST, "/api/newsletter/subscribe", { email: "a@b.co" }),
      "newsletter-signup"
    );
    await expectKilled(await post(confirm.POST, "/api/newsletter/confirm", { token: "t" }), "newsletter-signup");
  });
});

describe("api-writes", () => {
  it("stops writes such as progress, but never the one-click unsubscribe", async () => {
    kill("api-writes");
    const progress = await import("@/app/api/progress/route");
    await expectKilled(await post(progress.POST, "/api/progress", {}), "api-writes");
    const unsubscribe = await import("@/app/api/newsletter/unsubscribe/route");
    const res = await post(unsubscribe.POST, "/api/newsletter/unsubscribe", { token: "not-a-token" });
    // Past the switch, into the handler (which then needs its own settings, absent here).
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).not.toBe("feature_unavailable");
    expect(body.error.code).toMatch(/^(invalid_token|invalid_request|not_configured)$/);
  });
});
