import { afterEach, describe, expect, it, vi } from "vitest";
import { deepHealthHandler } from "./deep-health";
import { wantsDeepHealth } from "./edge/health";

const KEY = "k".repeat(40);
const request = (url: string, key?: string) =>
  new Request(url, { headers: key === undefined ? {} : { "x-smoke-key": key } });

afterEach(() => vi.unstubAllEnvs());

describe("wantsDeepHealth (the smoke key gates the database ping)", () => {
  const env = { APP_ENV: "production" as const, SMOKE_KEY: KEY };

  it("needs ?deep=1 and the exact key", () => {
    expect(wantsDeepHealth(request("https://x.dev/api/health?deep=1", KEY), env)).toBe(true);
    expect(wantsDeepHealth(request("https://x.dev/api/health", KEY), env)).toBe(false);
    expect(wantsDeepHealth(request("https://x.dev/api/health?deep=true", KEY), env)).toBe(false);
    expect(wantsDeepHealth(request("https://x.dev/api/health?deep=1"), env)).toBe(false);
    expect(wantsDeepHealth(request("https://x.dev/api/health?deep=1", `${KEY}x`), env)).toBe(false);
    expect(wantsDeepHealth(request("https://x.dev/api/health?deep=1", "k".repeat(39) + "j"), env)).toBe(false);
  });

  it("is off while SMOKE_KEY is unset or shorter than 32 characters", () => {
    expect(wantsDeepHealth(request("https://x.dev/api/health?deep=1", ""), { APP_ENV: "production" })).toBe(false);
    const short = "s".repeat(31);
    expect(wantsDeepHealth(request("https://x.dev/api/health?deep=1", short), { ...env, SMOKE_KEY: short })).toBe(
      false
    );
  });
});

describe("deepHealthHandler", () => {
  it("reports the database and the applied migration", async () => {
    vi.stubEnv("NEXT_PUBLIC_GIT_SHA", "abc1234");
    const probe = async () => ({ latencyMs: 12, migrations: { lastApplied: 1794598439096, count: 3 } });
    const res = await deepHealthHandler(request("https://x.dev/api/health?deep=1"), probe);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toMatchObject({
      status: "ok",
      version: "abc1234",
      db: { status: "ok", latencyMs: 12 },
      migrations: { lastApplied: 1794598439096, count: 3 },
    });
  });

  it("answers 503 within the time limit when the database hangs", async () => {
    const started = Date.now();
    const res = await deepHealthHandler(request("https://x.dev/api/health?deep=1"), () => new Promise(() => {}), 50);
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("30");
    expect(await res.json()).toMatchObject({ status: "degraded", db: { status: "timeout" } });
  });

  it("answers 503 without the driver's message when the database fails", async () => {
    const probe = async () => {
      throw new Error('connect ECONNREFUSED for user "app_rw" at db.internal');
    };
    const res = await deepHealthHandler(request("https://x.dev/api/health?deep=1"), probe);
    expect(res.status).toBe(503);
    const text = await res.text();
    expect(JSON.parse(text)).toMatchObject({ db: { status: "error" } });
    expect(text).not.toContain("app_rw");
  });
});

describe("GET /api/health", () => {
  it("never loads the database module without the key", async () => {
    vi.resetModules();
    const deep = vi.fn();
    vi.doMock("@/server/deep-health", () => ({ deepHealthHandler: deep }));
    vi.stubEnv("SMOKE_KEY", KEY);
    const { GET } = await import("@/app/api/health/route");
    const res = await GET(request("https://x.dev/api/health?deep=1", "wrong"));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok" });
    expect(deep).not.toHaveBeenCalled();

    deep.mockResolvedValue(new Response("deep"));
    const deepRes = await GET(request("https://x.dev/api/health?deep=1", KEY));
    expect(await deepRes.text()).toBe("deep");
    vi.doUnmock("@/server/deep-health");
  });
});
