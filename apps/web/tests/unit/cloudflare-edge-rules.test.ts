import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AI_CRAWLERS, SEARCH_CRAWLERS } from "../../src/config/crawlers";
import { RATE_LIMITS, type RateLimitName } from "../../src/server/rate-limit";
// The owner's apply script (cloudflare/apply.mjs). Only its pure functions are called here: nothing is sent.
import {
  buildCalls,
  fitPeriod,
  loadConfig,
  OWN_REF,
  parseArgs,
  redact,
  stripDocs,
} from "../../../../cloudflare/apply.mjs";

// Governance T-062: the zone's WAF, rate-limit and bot rules as code (cloudflare/). These tests keep them in step with
// the code they protect: the crawler list, the Worker rate limits and the API routes.

type Rule = {
  ref: string;
  description: string;
  expression: string;
  action: string;
  enabled: boolean;
  action_parameters?: { ruleset?: string; phases?: string[] };
  ratelimit?: { characteristics: string[]; period: number; requests_per_period: number; mitigation_timeout: number };
  "x-why"?: string;
  "x-worker-limit"?: string;
};
const config = loadConfig() as {
  waf: { phase: string; rules: Rule[] };
  ratelimit: { phase: string; rules: Rule[] };
  bots: { settings: Record<string, unknown>; "x-why": Record<string, string> };
};
const allRules = [...config.waf.rules, ...config.ratelimit.rules];
const apiDir = path.resolve(__dirname, "../../src/app/api");

/** Paths an expression names, e.g. "/api/vitals". */
const pathsIn = (expression: string) => [...expression.matchAll(/"(\/api\/[^"]*)"/g)].map((m) => m[1]!);

/** Whether a site path is served by a route.ts under src/app/api (prefixes match a folder). */
function routeExists(p: string) {
  const dir = path.join(apiDir, p.replace(/^\/api\//, ""));
  if (fs.existsSync(path.join(dir, "route.ts"))) return true;
  // Better Auth's catch-all serves every /api/auth/* path.
  return p.startsWith("/api/auth/") && fs.existsSync(path.join(apiDir, "auth/[...all]/route.ts"));
}

describe("edge rules (cloudflare/*.json)", () => {
  it("every rule has a unique tts- ref, a description, a reason and is enabled", () => {
    const refs = allRules.map((r) => r.ref);
    expect(new Set(refs).size).toBe(refs.length);
    for (const r of allRules) {
      expect(r.ref).toMatch(OWN_REF);
      expect(r.description.length).toBeGreaterThan(10);
      expect(r["x-why"]?.length ?? 0).toBeGreaterThan(20);
      expect(r.enabled).toBe(true);
      expect(["block", "skip", "managed_challenge"]).toContain(r.action);
      expect(r.expression.length).toBeLessThan(4096);
      // Balanced parentheses and quotes.
      const bare = r.expression.replace(/"(?:[^"\\]|\\.)*"/g, '""');
      expect(bare.split("(").length, r.ref).toBe(bare.split(")").length);
      expect(bare).not.toContain('"""');
      // No regex (`matches` needs a Business plan).
      expect(bare).not.toMatch(/\bmatches\b/);
    }
    expect(config.waf.phase).toBe("http_request_firewall_custom");
    expect(config.ratelimit.phase).toBe("http_ratelimit");
  });

  it("blocks exactly the AI crawlers of crawlers.ts, never the search engines, and leaves robots.txt open", () => {
    const rule = config.waf.rules.find((r) => r.ref === "tts-ai-crawlers-block")!;
    const tokens = [...rule.expression.matchAll(/lower\(http\.user_agent\) contains "([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(tokens)).toEqual(new Set(AI_CRAWLERS.map((c) => c.toLowerCase())));
    for (const s of SEARCH_CRAWLERS) expect(rule.expression.toLowerCase()).not.toContain(`"${s.toLowerCase()}"`);
    expect(rule.expression).toContain('http.request.uri.path ne "/robots.txt"');
    const order = config.waf.rules.map((r) => r.ref);
    expect(order.indexOf("tts-ai-crawlers-block")).toBeLessThan(order.indexOf("tts-search-bots-skip"));
  });

  it("skips only for the smoke key and Cloudflare-verified search engines", () => {
    const skips = config.waf.rules.filter((r) => r.action === "skip");
    expect(skips.map((r) => r.ref).sort()).toEqual(["tts-search-bots-skip", "tts-smoke-tests-skip"]);
    for (const r of skips) {
      expect(r.action_parameters?.ruleset).toBe("current");
      expect(r.action_parameters?.phases).toEqual(["http_ratelimit", "http_request_sbfm"]);
    }
    expect(skips.find((r) => r.ref === "tts-search-bots-skip")!.expression).toContain("cf.client.bot");
  });

  it("guards /api/csp-report and /api/vitals with the content types their routes accept", () => {
    const csp = config.waf.rules.find((r) => r.ref === "tts-csp-report-guard")!.expression;
    for (const t of ["application/csp-report", "application/reports+json", "application/json"])
      expect(csp).toContain(t);
    const vitals = config.waf.rules.find((r) => r.ref === "tts-vitals-guard")!.expression;
    for (const t of ["text/plain", "application/json"]) expect(vitals).toContain(t);
    for (const e of [csp, vitals]) expect(e).toContain('http.request.method ne "POST"');
  });

  it("names only API paths that exist", () => {
    for (const r of allRules)
      for (const p of pathsIn(r.expression)) expect(routeExists(p), `${r.ref}: ${p}`).toBe(true);
  });

  it("hourly caps sit above one minute of the Worker limit and below an hour of it", () => {
    const covered = new Set<string>();
    for (const r of config.ratelimit.rules) {
      const name = r["x-worker-limit"] as RateLimitName;
      const worker = RATE_LIMITS[name];
      expect(worker, r.ref).toBeDefined();
      covered.add(name);
      const { period, requests_per_period: n, characteristics, mitigation_timeout } = r.ratelimit!;
      expect(period).toBe(3600);
      expect(n).toBeGreaterThanOrEqual(worker.limit);
      expect(n).toBeLessThan((worker.limit * 3600) / worker.periodSeconds);
      expect(characteristics).toEqual(["ip.src", "cf.colo.id"]);
      expect(mitigation_timeout).toBeLessThanOrEqual(period);
    }
    expect([...covered].sort()).toEqual(["auth", "checkout", "csp", "signup", "vitals"]);
  });

  it("bot settings: Bot Fight Mode and Block AI bots on, our own robots.txt kept, each setting explained", () => {
    expect(config.bots.settings).toMatchObject({
      fight_mode: true,
      ai_bots_protection: "block",
      is_robots_txt_managed: false,
    });
    for (const key of Object.keys(config.bots.settings)) expect(config.bots["x-why"][key], key).toBeTruthy();
  });
});

describe("cloudflare/apply.mjs (pure parts; never sends anything here)", () => {
  const zoneId = "0123456789abcdef0123456789abcdef";
  const smokeKey = "s".repeat(40);

  it("is a dry run unless --apply is given", () => {
    expect(parseArgs([])).toMatchObject({ apply: false, replaceForeign: false });
    expect(parseArgs(["--apply"]).apply).toBe(true);
    expect(() => parseArgs(["--yes"])).toThrow(/unknown argument/);
    expect(() => parseArgs(["--only", "dns"])).toThrow();
  });

  it("builds one PUT per phase and one for the bot settings, without documentation keys", () => {
    const calls = buildCalls(loadConfig(), { zoneId, smokeKey });
    expect(calls.map((c: { method: string; path: string }) => `${c.method} ${c.path}`)).toEqual([
      `PUT /zones/${zoneId}/rulesets/phases/http_request_firewall_custom/entrypoint`,
      `PUT /zones/${zoneId}/rulesets/phases/http_ratelimit/entrypoint`,
      `PUT /zones/${zoneId}/bot_management`,
    ]);
    expect(JSON.stringify(calls.map((c: { body: unknown }) => c.body))).not.toMatch(/"x-[a-z-]+":/);
    expect(() => buildCalls(loadConfig(), {})).toThrow(/CLOUDFLARE_ZONE_ID/);
  });

  it("fills the smoke key, leaves the rule out without one, refuses a short one, and never prints it", () => {
    const refs = (key?: string) =>
      buildCalls(loadConfig(), { zoneId, smokeKey: key, only: "waf" })[0].body.rules.map((r: Rule) => r.ref);
    expect(refs(smokeKey)).toContain("tts-smoke-tests-skip");
    expect(refs(undefined)).not.toContain("tts-smoke-tests-skip");
    expect(() => refs("short")).toThrow(/SMOKE_KEY/);
    const [waf] = buildCalls(loadConfig(), { zoneId, smokeKey, only: "waf" });
    const text = JSON.stringify(waf.body);
    expect(text).toContain(smokeKey);
    expect(redact(text, smokeKey)).not.toContain(smokeKey);
  });

  it("--max-period keeps the hourly rate on a shorter window", () => {
    const rule = config.ratelimit.rules.find((r) => r.ref === "tts-signup-hourly")!;
    const fitted = fitPeriod(stripDocs(rule), 600) as Rule;
    expect(fitted.ratelimit).toMatchObject({ period: 600, requests_per_period: 4, mitigation_timeout: 600 });
    expect(fitPeriod(rule, 3600)).toBe(rule);
    expect((fitPeriod(rule, 10) as Rule).ratelimit!.requests_per_period).toBe(1);
  });
});
