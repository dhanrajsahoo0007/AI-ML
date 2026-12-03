# features/jobs: the scheduled jobs (Cron Triggers)

The Worker's `scheduled()` handler (`apps/web/worker.mjs`, wiring only) calls `handleScheduled()` in
`scheduled.ts`, which maps the cron that fired to its jobs. The crons are `triggers.crons` per environment in
`apps/web/wrangler.jsonc` (none for per-PR previews); `apps/web/tests/unit/wrangler-config.test.ts` keeps them equal
to `SCHEDULE`. `apps/web/scripts/billing-jobs.ts` runs the same jobs by hand through `runJob()`.

## Public API (`scheduled.ts`)

- `CRON`, `SCHEDULE` (cron → job names, in order), `JOBS` (name → job), `JobName`, `JobContext`.
- `runJob(name, ctx)`: one job under its lease, a `job_lease` row (`locked` when another run holds it). Not a
  session advisory lock, which a transaction pooler (Hyperdrive, Neon `-pooler`) could strand on a pooled
  connection; a lease left by a crashed run expires after `JOB_LEASE_MINUTES` (30).
- `runScheduled(cron, ctx)`: every job of a cron; an unknown cron throws `UnknownCronError`; a failed job doesn't
  stop the others, but the run then throws so Cloudflare marks it failed.
- Hourly: `billing.cancellations`, `billing.refund-notifications` (refund request emails that failed,
  `apps/web/src/features/billing/refund-notify.ts`), `newsletter.sync`. Daily: those that need a day, see `SCHEDULE`.
- `retention.ts`: `runRetention(db, now)` and `RETENTION` (the periods). Job `retention.cleanup`, daily: expired
  sessions and verifications, `session.ip_address` after 30 days, never-confirmed newsletter sign-ups after 30 days,
  `webhook_event` after 90 days, `newsletter_event` after 12 months, anonymised consent rows 3 years after the account
  was deleted, `refund_request` rows 3 years after they were closed (open requests are kept), `payment` rows and
  `subscription` rows without a user (deleted account) 8 years after they last changed, `audit_log` rows after 13
  months (through the `prune_audit_log()` database function, because the app role may only append to `audit_log`). **The privacy page §6 and `governance/data-inventory.yaml` state the same periods: change all three
  together.**
- `handleScheduled(controller, env, ctx)`: the Worker handler. Database: `env.HYPERDRIVE` when bound, else the
  `DATABASE_URL` secret; billing provider only when `DODO_API_KEY` is set (provider jobs are skipped otherwise).

## Invariants and gotchas

- **Every job is idempotent on its own** (the lease only stops overlap): reminders are remembered in `audit_log`
  and carry a natural idempotency key; a cancellation marked done is never picked again; reconciliation converges.
  A second run in the same window must change nothing; `scheduled.test.ts` runs the daily cron twice.
- **No `server-only` in the import graph** (it throws in the wrangler bundle): use `apps/web/src/server/db/connect.ts`,
  not `apps/web/src/server/db/client.ts`, and log JSON lines here, not through `apps/web/src/server/log.ts`. `scheduled.test.ts` walks the
  imports.
- Logs hold job names, counts and ids, never an address.

## Extend it

New job: a function in `JOBS` taking `JobContext` and returning a small result object, its name in the right
`SCHEDULE` entry, and a test. A new cron also goes into `triggers.crons` of local, staging and production.

## Tests

`scheduled.test.ts` (dispatch, failure isolation, the lease against a second run, a stale lease, a takeover, the Worker handler, the import
graph); `retention.test.ts` (every rule, and a second run deletes nothing); `apps/web/tests/unit/wrangler-config.test.ts` (crons per environment).
