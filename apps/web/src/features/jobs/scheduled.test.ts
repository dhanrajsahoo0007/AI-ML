import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import type { Db } from "@/server/db/client";
import { createDb } from "@/server/db/connect";
import { auditLog, subscription, user } from "@/server/db/schema";
import { createTestDatabase, testDatabaseAvailable, type TestDatabase } from "@/server/db/testing";
import type { EmailMessage, EmailSender } from "@/features/email";
import {
  CRON,
  JOBS,
  SCHEDULE,
  UnknownCronError,
  handleScheduled,
  runScheduled,
  type JobContext,
  type JobLog,
  type JobName,
} from "./scheduled";

const quiet: JobLog = () => {};
const DAY = 86_400_000;

/** A database double whose advisory lock is always free (unit tests of the dispatch logic). */
const lockFreeDb = { execute: async () => ({ rows: [{ ok: true }] }) } as unknown as Db;

function fakeJobs() {
  const calls: JobName[] = [];
  const jobs = Object.fromEntries(
    (Object.keys(JOBS) as JobName[]).map((name) => [name, async () => (calls.push(name), { ran: true })])
  ) as unknown as typeof JOBS;
  return { calls, jobs };
}

const ctxFor = (db: Db, over: Partial<JobContext> = {}): JobContext => ({
  db,
  now: new Date(),
  log: quiet,
  provider: null,
  sender: () => {
    throw new Error("no sender in this test");
  },
  queue: null,
  siteUrl: "https://example.test",
  newsletter: null,
  ...over,
});

describe("runScheduled (dispatch)", () => {
  it.each(Object.entries(SCHEDULE))("cron %s runs its jobs once each, in order", async (cron, names) => {
    const { calls, jobs } = fakeJobs();
    const outcomes = await runScheduled(cron, ctxFor(lockFreeDb), jobs);
    expect(calls).toEqual(names);
    expect(outcomes.map((o) => o.status)).toEqual(names.map(() => "ok"));
  });

  it("refuses a cron it doesn't know", async () => {
    await expect(runScheduled("* * * * *", ctxFor(lockFreeDb), fakeJobs().jobs)).rejects.toThrow(UnknownCronError);
  });

  it("runs the other jobs when one fails, then fails the run", async () => {
    const { calls, jobs } = fakeJobs();
    const failing = {
      ...jobs,
      "billing.cancellations": async () => {
        throw new Error("Dodo GET /subscriptions failed with 503");
      },
    };
    await expect(runScheduled(CRON.daily, ctxFor(lockFreeDb), failing)).rejects.toThrow(/billing.cancellations/);
    expect(calls).toEqual(SCHEDULE[CRON.daily].filter((n) => n !== "billing.cancellations"));
  });

  it("skips provider jobs when no billing provider or Resend is configured", async () => {
    const outcomes = await runScheduled(CRON.hourly, ctxFor(lockFreeDb));
    expect(outcomes).toEqual([
      { job: "billing.cancellations", status: "ok", result: { skipped: "no_provider" } },
      { job: "newsletter.sync", status: "ok", result: { skipped: "no_resend" } },
    ]);
  });
});

const available = await testDatabaseAvailable();

describe.skipIf(!available)("scheduled jobs (integration)", () => {
  let tdb: TestDatabase;
  const sent: EmailMessage[] = [];
  const sender: EmailSender = { send: async (m) => (sent.push(m), { id: `em_${sent.length}` }) };

  beforeAll(async () => {
    tdb = await createTestDatabase();
    const [u] = await tdb.db
      .insert(user)
      .values({ name: "Yearly Reader", email: "yearly@users.tokenstoscale.test" })
      .returning({ id: user.id });
    await tdb.db.insert(subscription).values({
      userId: u.id,
      provider: "dodo",
      providerSubscriptionId: "sub_cron_yearly",
      plan: "pro_yearly",
      status: "active",
      currentPeriodEnd: new Date(Date.now() + 7.5 * DAY),
      currency: "USD",
      amountMinor: 9000,
    });
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await tdb?.drop();
  });

  it("a second daily run in the same window sends no duplicate reminder", async () => {
    const ctx = ctxFor(tdb.db, { sender: () => sender });
    const first = await runScheduled(CRON.daily, ctx);
    expect(first.find((o) => o.job === "billing.renewal-reminders")).toMatchObject({
      status: "ok",
      result: { sent: 1 },
    });
    const second = await runScheduled(CRON.daily, ctx);
    expect(second.find((o) => o.job === "billing.renewal-reminders")).toMatchObject({
      status: "ok",
      result: { sent: 0 },
    });
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("yearly@users.tokenstoscale.test");
    const reminders = await tdb.db.select().from(auditLog).where(eq(auditLog.action, "billing.renewal_reminder"));
    expect(reminders).toHaveLength(1);
  });

  it("an overlapping run skips a job another run holds", async () => {
    const other = createDb({ connectionString: tdb.url, appEnv: "test" });
    try {
      let release!: () => void;
      const held = new Promise<void>((r) => (release = r));
      let entered!: () => void;
      const inside = new Promise<void>((r) => (entered = r));
      const slow = {
        ...JOBS,
        "billing.cancellations": async () => {
          entered();
          await held;
          return { slow: true };
        },
      };
      const firstRun = runScheduled(CRON.hourly, ctxFor(tdb.db), slow);
      await inside;
      const overlap = await runScheduled(CRON.hourly, ctxFor(other.db), slow);
      expect(overlap[0]).toEqual({ job: "billing.cancellations", status: "locked" });
      release();
      expect((await firstRun)[0]).toMatchObject({ status: "ok" });
      // The lock is released: the next run gets it.
      expect((await runScheduled(CRON.hourly, ctxFor(other.db)))[0].status).toBe("ok");
    } finally {
      await other.close();
    }
  });

  it("the Worker handler opens the database from its env and runs the cron's jobs", async () => {
    const lines: [string, string, Record<string, unknown> | undefined][] = [];
    const log: JobLog = (level, msg, fields) => lines.push([level, msg, fields]);
    await handleScheduled(
      { cron: CRON.hourly, scheduledTime: Date.now() },
      { APP_ENV: "local", DATABASE_URL: tdb.url },
      { waitUntil: () => {} },
      log
    );
    expect(lines.map(([, msg]) => msg)).toContain("scheduled run done");
    await expect(
      handleScheduled(
        { cron: "0 0 * * *", scheduledTime: Date.now() },
        { APP_ENV: "local", DATABASE_URL: tdb.url },
        {
          waitUntil: () => {},
        },
        log
      )
    ).rejects.toThrow(UnknownCronError);
  });

  it("the Worker handler refuses to run without a database", async () => {
    vi.stubEnv("DATABASE_URL", "");
    await expect(
      handleScheduled(
        { cron: CRON.hourly, scheduledTime: Date.now() },
        { APP_ENV: "local" },
        { waitUntil: () => {} },
        quiet
      )
    ).rejects.toThrow(/HYPERDRIVE|DATABASE_URL/);
  });
});

// Bundled into the Worker entry by wrangler, outside Next's react-server build, where `server-only` throws on import.
describe("scheduled.ts import graph", () => {
  const SRC = path.resolve(__dirname, "../..");

  function resolve(from: string, spec: string): string | null {
    const base = spec.startsWith("@/")
      ? path.join(SRC, spec.slice(2))
      : spec.startsWith(".")
        ? path.resolve(path.dirname(from), spec)
        : null;
    if (!base) return null;
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    }
    return null;
  }

  it("never reaches a module that imports server-only", () => {
    const seen = new Set<string>();
    const offenders: string[] = [];
    const visit = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const source = fs.readFileSync(file, "utf8");
      if (/^\s*import\s+["']server-only["']/m.test(source)) offenders.push(path.relative(SRC, file));
      for (const [, type, spec] of source.matchAll(
        /^\s*(?:import|export)\s+(type\s+)?(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/gm
      )) {
        if (type) continue;
        const next = resolve(file, spec);
        if (next) visit(next);
      }
    };
    visit(path.join(__dirname, "scheduled.ts"));
    expect(seen.size).toBeGreaterThan(10);
    expect(offenders).toEqual([]);
  });
});
