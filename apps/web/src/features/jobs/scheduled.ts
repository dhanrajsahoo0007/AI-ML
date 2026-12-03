import { sql } from "drizzle-orm";
import { z } from "zod";
import { SITE_URL } from "../../config/business";
import { createDb, type Db } from "../../server/db/connect";
import { cancelRevokedSubscriptions } from "../billing/cancellation";
import type { PaymentProvider } from "../billing/port";
import { providerFor } from "../billing/provider";
import { reconcile } from "../billing/reconcile";
import { retryRefundRequestNotifications } from "../billing/refund-notify";
import { sendRenewalReminders } from "../billing/reminders";
import { contactsFor, emailSenderFor, type ContactsPort, type EmailQueueProducer, type EmailSender } from "../email";
import {
  failingSyncCount,
  processNewsletterSync,
  reconcileSegments,
  segmentsFrom,
  type Segments,
} from "../newsletter/list-sync";
import { runRetention } from "./retention";

// Scheduled jobs (T-042): the Worker's scheduled() handler (apps/web/worker.mjs, wiring only) calls
// handleScheduled(), which maps the Cron Trigger that fired (wrangler.jsonc `triggers.crons`, per environment) to
// its jobs and runs each one:
//
//   - one at a time, each under a lease named after the job (a `job_lease` row), so an overlapping run (a slow job,
//     Cloudflare firing twice) skips it instead of running it twice. Not a session advisory lock: behind a
//     transaction pooler (Hyperdrive, Neon `-pooler`) lock and unlock can reach different server connections and a
//     lock can stick for ever; each lease statement stands alone, and a lease left behind expires after
//     JOB_LEASE_MINUTES. Jobs don't hold a transaction across provider calls: they claim their work row by row
//   - idempotent on its own: reminders remember each renewal in audit_log and pass a natural idempotency key to
//     Resend, a done cancellation is never picked again, reconciliation converges, retention deletes by age
//   - one job's failure doesn't stop the others; the run then throws, so Cloudflare marks the invocation failed
//
// `scripts/billing-jobs.ts` runs the same job functions by hand (`runJob`).
//
// Like the email queue consumer, this module is bundled into the Worker entry by wrangler, outside Next's
// react-server build, so nothing in its import graph may import `server-only` (scheduled.test.ts walks it): the
// database handle comes from server/db/connect.ts with the connection string from the Worker's env, and logs are
// JSON lines written here (server/log.ts can't be imported).

/** The Cron Triggers, UTC. Keep in sync with `triggers.crons` in wrangler.jsonc (tests/unit/wrangler-config.test.ts). */
export const CRON = {
  /** Retries that shouldn't wait a day: cancellations at the provider after a refund (T-043), refund request
   *  emails that failed (governance review B4), and the newsletter list sync to Resend (T-041). */
  hourly: "7 * * * *",
  /** Renewal reminders (each renewal within 8 days not yet reminded, so a missed day is caught up), billing and newsletter
   *  reconciliation, and the retention clean-up (T-045). */
  daily: "30 4 * * *",
} as const;

type Level = "info" | "warn" | "error";
export type JobLog = (level: Level, msg: string, fields?: Record<string, unknown>) => void;

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

/** One JSON line per entry, any address in a string masked (job results hold counts and ids only). */
const consoleLog: JobLog = (level, msg, fields = {}) => {
  const line = { ts: new Date().toISOString(), level, msg, ...fields };
  console[level](JSON.stringify(line, (_key, v: unknown) => (typeof v === "string" ? v.replace(EMAIL, "[email]") : v)));
};

export interface JobContext {
  db: Db;
  now: Date;
  log: JobLog;
  /** The billing provider, or null when it isn't configured (no API key): provider jobs are skipped. */
  provider: PaymentProvider | null;
  /** Built on first use: in production without RESEND_API_KEY it throws, failing only the jobs that send mail. */
  sender: () => EmailSender;
  queue: EmailQueueProducer | null;
  siteUrl: string;
  /** Resend contacts and the Broadcast segments, or null without RESEND_API_KEY / RESEND_SEGMENT_ID. */
  newsletter: { contacts: ContactsPort; segments: Segments } | null;
}

type JobResult = Record<string, unknown>;
type Job = (ctx: JobContext) => Promise<JobResult>;

const skipped = (reason: string): JobResult => ({ skipped: reason });

/** Plan §9.3: alert when more than 0.5% of subscriptions drifted. */
const DRIFT_ALERT = 0.005;

export const JOBS = {
  "billing.cancellations": async ({ db, provider, now }) =>
    provider ? { ...(await cancelRevokedSubscriptions(db, provider, { now })) } : skipped("no_provider"),
  "billing.reconcile": async ({ db, provider, now, log }) => {
    if (!provider) return skipped("no_provider");
    const report = await reconcile(db, provider, now);
    if (report.driftRatio > DRIFT_ALERT) {
      log("error", "billing reconcile drift above threshold", { drift_ratio: report.driftRatio });
    }
    return { checked: report.checked, corrected: report.corrected.length, driftRatio: report.driftRatio };
  },
  "billing.refund-notifications": async ({ db, sender, queue, now, log }) => {
    const report = await retryRefundRequestNotifications(db, { sender, queue }, { now });
    if (report.givenUp > 0) log("warn", "refund request notifications given up", { given_up: report.givenUp });
    return { ...report };
  },
  "billing.renewal-reminders": async ({ db, sender, queue, siteUrl, now }) => ({
    ...(await sendRenewalReminders(db, sender(), { now, siteUrl, queue })),
  }),
  "newsletter.sync": async ({ db, newsletter, now, log }) => {
    if (!newsletter) return skipped("no_resend");
    const report = await processNewsletterSync(db, newsletter.contacts, newsletter.segments, { now });
    const failing = await failingSyncCount(db);
    if (failing > 0) log("warn", "newsletter sync rows failing", { failing });
    return { ...report, failing };
  },
  "retention.cleanup": async ({ db, now }) => ({ ...(await runRetention(db, now)) }),
  "newsletter.reconcile": async ({ db, newsletter, now }) =>
    newsletter
      ? { ...(await reconcileSegments(db, newsletter.contacts, newsletter.segments, now)) }
      : skipped("no_resend"),
} satisfies Record<string, Job>;

export type JobName = keyof typeof JOBS;

/** Which jobs each Cron Trigger runs, in order. */
export const SCHEDULE: Record<(typeof CRON)[keyof typeof CRON], readonly JobName[]> = {
  [CRON.hourly]: ["billing.cancellations", "billing.refund-notifications", "newsletter.sync"],
  [CRON.daily]: [
    "billing.cancellations",
    "billing.reconcile",
    "billing.renewal-reminders",
    "newsletter.reconcile",
    "newsletter.sync",
    "retention.cleanup",
  ],
};

export class UnknownCronError extends Error {
  override name = "UnknownCronError";
}

interface JobOutcome {
  job: JobName;
  status: "ok" | "locked" | "failed";
  result?: JobResult;
  error?: string;
}

/**
 * How long a run's lease lasts. Longer than any job runs (a Cron Trigger gets at most 15 minutes of wall time), so a
 * live run is never overlapped; a lease a crashed run left behind lets the next run in once it expires.
 */
export const JOB_LEASE_MINUTES = 30;

/**
 * Takes the job's lease if it is free or expired: one statement, atomic on the `job_lease` primary key, with the
 * database clock. True when this run holds it now.
 */
async function acquireLease(db: Db, name: JobName, holder: string): Promise<boolean> {
  const got = await db.execute<{ ok: boolean }>(sql`
    insert into job_lease (name, holder, acquired_at, expires_at)
    values (${name}, ${holder}, now(), now() + make_interval(mins => ${JOB_LEASE_MINUTES}))
    on conflict (name) do update
      set holder = excluded.holder, acquired_at = excluded.acquired_at, expires_at = excluded.expires_at
      where job_lease.expires_at <= now()
    returning true as ok`);
  return Boolean(got.rows[0]?.ok);
}

/** Gives the lease back; only the run holding it can (a later run may have taken over an expired one). */
async function releaseLease(db: Db, name: JobName, holder: string): Promise<void> {
  await db.execute(sql`delete from job_lease where name = ${name} and holder = ${holder}`);
}

/**
 * Runs `name` under its lease (see the header: safe behind a transaction pooler). Returns `locked` when another run
 * holds it.
 */
export async function runJob(name: JobName, ctx: JobContext, jobs: Record<JobName, Job> = JOBS): Promise<JobOutcome> {
  const holder = crypto.randomUUID();
  if (!(await acquireLease(ctx.db, name, holder))) {
    ctx.log("info", "scheduled job skipped: already running", { job: name });
    return { job: name, status: "locked" };
  }
  const started = Date.now();
  try {
    const result = await jobs[name](ctx);
    ctx.log("info", "scheduled job done", { job: name, duration_ms: Date.now() - started, ...result });
    return { job: name, status: "ok", result };
  } catch (err) {
    const error = (err instanceof Error ? `${err.name}: ${err.message}` : String(err)).slice(0, 300);
    ctx.log("error", "scheduled job failed", { job: name, duration_ms: Date.now() - started, error });
    return { job: name, status: "failed", error };
  } finally {
    await releaseLease(ctx.db, name, holder);
  }
}

/** Runs every job of `cron`; throws after all ran if any failed, and at once for a cron this app doesn't know. */
export async function runScheduled(
  cron: string,
  ctx: JobContext,
  jobs: Record<JobName, Job> = JOBS
): Promise<JobOutcome[]> {
  const names = (SCHEDULE as Record<string, readonly JobName[] | undefined>)[cron];
  if (!names) throw new UnknownCronError(`No jobs are scheduled for cron "${cron}"`);
  const outcomes: JobOutcome[] = [];
  for (const name of names) outcomes.push(await runJob(name, ctx, jobs));
  const failed = outcomes.filter((o) => o.status === "failed").map((o) => o.job);
  if (failed.length) throw new Error(`Scheduled jobs failed: ${failed.join(", ")}`);
  return outcomes;
}

// ── The Worker handler ──────────────────────────────────────────────────────────────────────────────────────

const optional = z
  .string()
  .optional()
  .transform((v) => v || undefined);

/** What the jobs read from the Worker env (vars and secrets); zod at the trust boundary. */
const workerEnvSchema = z.object({
  APP_ENV: z.enum(["local", "preview", "staging", "production"]).catch("production"),
  DATABASE_URL: optional,
  BETTER_AUTH_URL: optional,
  RESEND_API_KEY: optional,
  RESEND_SEGMENT_ID: optional,
  RESEND_PRO_SEGMENT_ID: optional,
  BILLING_PRIMARY: z.enum(["dodo"]).catch("dodo"),
  DODO_API_KEY: optional,
  DODO_WEBHOOK_SECRET: optional,
  DODO_ENVIRONMENT: z.enum(["test_mode", "live_mode"]).catch("test_mode"),
  DODO_PRODUCT_PRO_MONTHLY: optional,
  DODO_PRODUCT_PRO_YEARLY: optional,
});

/** The parts of Cloudflare's ScheduledController and ExecutionContext the handler uses. */
interface ScheduledEvent {
  cron: string;
  scheduledTime: number;
}

/** Hyperdrive when bound, else the DATABASE_URL secret (the same order as server/db/client.ts). */
function scheduledConnectionString(env: CloudflareEnv): string | undefined {
  const hyperdrive = env.HYPERDRIVE?.connectionString;
  return (typeof hyperdrive === "string" && hyperdrive) || env.DATABASE_URL || process.env.DATABASE_URL || undefined;
}

export async function handleScheduled(
  controller: ScheduledEvent,
  env: CloudflareEnv,
  ctx: { waitUntil(promise: Promise<unknown>): void },
  log: JobLog = consoleLog
): Promise<void> {
  void ctx; // Everything is awaited before this returns.
  const parsed = workerEnvSchema.parse({ ...process.env, ...env });
  const connectionString = scheduledConnectionString(env);
  if (!connectionString) {
    log("error", "scheduled run without a database", { cron: controller.cron });
    throw new Error("No database: bind HYPERDRIVE or set the DATABASE_URL secret");
  }
  const handle = createDb({ connectionString, appEnv: parsed.APP_ENV, label: `cron:${controller.cron}` });
  let sender: EmailSender | undefined;
  const contacts = contactsFor(parsed);
  const segments = segmentsFrom(parsed);
  try {
    const outcomes = await runScheduled(controller.cron, {
      db: handle.db,
      now: new Date(controller.scheduledTime),
      log,
      provider: parsed.DODO_API_KEY
        ? providerFor(parsed.BILLING_PRIMARY, { ...parsed, DODO_API_BASE_URL: undefined })
        : null,
      sender: () => (sender ??= emailSenderFor({ RESEND_API_KEY: parsed.RESEND_API_KEY }, parsed.APP_ENV)),
      queue: env.EMAIL_QUEUE ?? null,
      siteUrl: (parsed.BETTER_AUTH_URL ?? SITE_URL).replace(/\/$/, ""),
      newsletter: contacts && segments ? { contacts, segments } : null,
    });
    log("info", "scheduled run done", { cron: controller.cron, jobs: outcomes.map((o) => `${o.job}:${o.status}`) });
  } finally {
    await handle.close();
  }
}
