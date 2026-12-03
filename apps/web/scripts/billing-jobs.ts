// The scheduled jobs, run by hand (T-042). On Cloudflare the Worker's Cron Triggers run them
// (src/features/jobs/scheduled.ts); this runs the same job functions through the same runJob() (advisory lock,
// logging), for a one-off run, a backfill or a machine without the Worker:
//
//   npx tsx --import ./scripts/ts-hooks.mjs scripts/billing-jobs.ts reconcile       # cancellations + drift fix
//   npx tsx --import ./scripts/ts-hooks.mjs scripts/billing-jobs.ts reminders       # T-7 yearly renewal emails
//   npx tsx --import ./scripts/ts-hooks.mjs scripts/billing-jobs.ts <job name>      # any job in JOBS
//
// Reads DATABASE_URL, APP_ENV and the billing variables (src/server/env.ts) from the environment. Exit code 1 when
// a job failed or is unknown, 2 when another run holds a job's lock.
import { primaryProvider } from "../src/features/billing/provider";
import { contactsFor } from "../src/features/email";
import { JOBS, runJob, type JobLog, type JobName } from "../src/features/jobs/scheduled";
import { segmentsFrom } from "../src/features/newsletter/list-sync";
import { emailSender, emailQueue } from "../src/features/newsletter/server";
import { SITE_URL } from "../src/config/business";
import { withDb } from "../src/server/db/client";
import { serverEnv } from "../src/server/env";

const ALIASES: Record<string, JobName[]> = {
  reconcile: ["billing.cancellations", "billing.reconcile"],
  reminders: ["billing.renewal-reminders"],
};

const arg = process.argv[2] ?? "";
const names: JobName[] | undefined = ALIASES[arg] ?? (arg in JOBS ? [arg as JobName] : undefined);

function newsletterPorts() {
  const env = process.env;
  const contacts = contactsFor({ RESEND_API_KEY: env.RESEND_API_KEY || undefined });
  const segments = segmentsFrom({
    RESEND_SEGMENT_ID: env.RESEND_SEGMENT_ID || undefined,
    RESEND_PRO_SEGMENT_ID: env.RESEND_PRO_SEGMENT_ID || undefined,
  });
  return contacts && segments ? { contacts, segments } : null;
}

const log: JobLog = (level, msg, fields) => console[level](JSON.stringify({ level, msg, ...fields }));

if (!names) {
  console.error(`usage: billing-jobs.ts ${[...Object.keys(ALIASES), ...Object.keys(JOBS)].join(" | ")}`);
  process.exitCode = 1;
} else {
  const env = serverEnv();
  const outcomes = await withDb(
    async (db) => {
      const ctx = {
        db,
        now: new Date(),
        log,
        provider: env.DODO_API_KEY ? primaryProvider(env) : null,
        sender: emailSender,
        queue: emailQueue(),
        siteUrl: SITE_URL,
        newsletter: newsletterPorts(),
      };
      const out = [];
      for (const name of names) out.push(await runJob(name, ctx));
      return out;
    },
    { label: `job:${arg}` }
  );
  console.log(JSON.stringify(outcomes));
  if (outcomes.some((o) => o.status === "failed")) process.exitCode = 1;
  else if (outcomes.some((o) => o.status === "locked")) process.exitCode = 2;
}
