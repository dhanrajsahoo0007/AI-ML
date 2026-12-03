import { describe, expect, it } from "vitest";
import { SCHEDULE } from "../../src/features/jobs/scheduled";
import { readWranglerConfig } from "./wrangler-config";

// Security review M2: production (and staging) must not expose per-version preview URLs: every uploaded version,
// the canary and old buggy ones included, would stay reachable with production secrets. workers.dev stays on for
// the deploy smoke tests; middleware redirects it to the canonical host (src/server/edge/host-guard.ts).

type Triggers = { crons?: string[] };
type Vars = { APP_ENV?: string; CSP_MODE?: string };
const config = readWranglerConfig() as {
  preview_urls?: boolean;
  triggers?: Triggers;
  vars?: Vars;
  env: Record<string, { workers_dev?: boolean; preview_urls?: boolean; vars?: Vars; triggers?: Triggers }>;
};

describe("wrangler.jsonc exposure", () => {
  it("has no version preview URLs in production or staging", () => {
    expect(config.env.production?.preview_urls).toBe(false);
    expect(config.env.staging?.preview_urls).toBe(false);
    expect(config.preview_urls).toBe(false);
  });

  it("keeps preview URLs only for the per-PR preview Worker", () => {
    expect(config.env.preview?.preview_urls).toBe(true);
    expect(config.env.preview?.vars?.APP_ENV).toBe("preview");
  });
});

// T-042: the Cron Triggers that run the scheduled jobs (src/features/jobs/scheduled.ts). Every cron the Worker gets
// must have jobs (an unknown one throws), and every scheduled cron must be a trigger, or its jobs never run.
describe("wrangler.jsonc cron triggers", () => {
  const scheduled = Object.keys(SCHEDULE).sort();

  it.each(["local", "staging", "production"])("%s fires exactly the scheduled crons", (name) => {
    const triggers = name === "local" ? config.triggers : config.env[name]?.triggers;
    expect([...(triggers?.crons ?? [])].sort()).toEqual(scheduled);
  });

  it("per-PR previews set no crons (triggers are inherited, so it must be explicit)", () => {
    expect(config.env.preview?.triggers).toEqual({ crons: [] });
  });
});

// T-060: CSP_MODE is the one switch between a report-only and an enforced document CSP (src/features/seo/csp.worker.ts).
// `vars` are not inherited, so every environment states it; a typo would silently mean report-only.
describe("wrangler.jsonc CSP_MODE", () => {
  it.each(["local", "preview", "staging", "production"])("%s sets CSP_MODE to off, report-only or enforce", (name) => {
    const vars = name === "local" ? config.vars : config.env[name]?.vars;
    expect(["off", "report-only", "enforce"]).toContain(vars?.CSP_MODE);
  });
});
