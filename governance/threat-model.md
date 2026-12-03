# Threat model

Written from the code as of 2026-12-03 (governance T-063). Paths are relative to the repository root. Review it
when an entry point, a trust boundary or a vendor changes, and at least once a year with the legal review
(`governance/calendar.yaml`). Known gaps at the end are also tracked in `governance/risk-register.md` or as owner
tasks in `governance/PROGRESS.md`.

## 1. Assets

| Asset                       | Where it lives                                                           | Why it matters                            |
| --------------------------- | ------------------------------------------------------------------------ | ----------------------------------------- |
| Accounts and sessions       | Postgres `user`, `session`, `account`; cookies `tts.session_token`       | Account takeover, personal data           |
| Personal data               | Postgres (`governance/data-inventory.yaml` lists every table)            | GDPR / DPDP duties, trust                 |
| Entitlements (Pro access)   | `entitlement` table; signed `tts_ent` cookie                             | Revenue; premium text is the product      |
| Premium content             | `apps/web/content/**` (premium articles), build output, R2 cache         | Must never reach a non-entitled response  |
| Payment records             | `customer`, `subscription`, `payment`, `refund_request`, `webhook_event` | Money, refunds, tax records               |
| Newsletter list and consent | `newsletter_subscriber`, `newsletter_event`, `consent_log`               | Consent proof, spam complaints            |
| Secrets                     | Worker secrets, GitHub environment secrets (names in `.env.example`)     | Each one opens a system                   |
| Deploy and source control   | GitHub repository, Actions, Cloudflare account                           | Whoever controls them controls the site   |
| Backups                     | Encrypted dumps in R2 (`.github/workflows/backup-nightly.yml`)           | Recovery; a leak would expose every table |
| The owner's accounts        | Google, GitHub, Cloudflare, Neon, Dodo, Resend, registrar                | Single point of failure (risk R-12)       |

## 2. Actors

- **Anonymous visitors and crawlers**: read free pages; can call every unauthenticated endpoint.
- **Signed-in users** (free or Pro): their own data only. **Admins**: `role = admin` in the database (never from a
  request), read-only dashboards under `/admin`.
- **Abusers**: content scrapers and AI crawlers, card testers, sign-up spammers, credential-stuffing bots (there are
  no passwords, so they target the OAuth start and sessions), someone sharing a Pro account.
- **Vendors** acting for us: Google (identity), Dodo (payments, webhooks), Resend (email, webhooks), Cloudflare
  (hosting), Neon (database), optional Sentry and PostHog.
- **Contributors and pull requests**, including code written by AI agents: can change code, not secrets.
- **A compromised dependency or GitHub Action.**

## 3. Trust boundaries

1. **Browser → Cloudflare edge → Worker.** Everything from the browser is untrusted: bodies are parsed with zod in
   `route()` (`apps/web/src/server/http.ts`), the client IP comes only from `cf-connecting-ip`.
2. **Middleware (`apps/web/src/middleware.ts`, `apps/web/src/server/edge/`) → pages.** No database; decides
   off/hidden sections, the paywall rewrite and the canonical host from build-time manifests and the signed
   `tts_ent` cookie.
3. **Worker → Postgres** (Neon through Hyperdrive or `DATABASE_URL`), as the `app_rw` role; migrations run as
   `migrator`, backups as `backup` (`apps/web/src/server/db/sql/roles.sql`).
4. **Vendors → us**: the Dodo and Resend webhooks, Google's OAuth callback.
5. **Pull request → CI → deploy.** `preview.yml` builds PR code without secrets; `preview-deploy.yml` uploads the
   artifact with the default branch's code; `deploy.yml` deploys `development` to staging and `main` to production
   through GitHub environments.
6. **Owner → consoles** (Cloudflare, Neon, Dodo, Google Cloud, Resend, GitHub): everything not in code.

## 4. Entry points

Every `/api/*` handler goes through `route()` (Origin check for state-changing requests, zod body, auth level, a named
rate limit, the `FEATURES_KILL` switch, `no-store`, uniform errors) unless noted.

| Entry point                                                                                        | Who                  | Protections                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Content pages (prerendered HTML, RSC payloads)                                                     | anyone               | No database; paywall rewrite in middleware; security headers; document CSP (T-060)                                                                               |
| `/account/*`, `/checkout`, `/sign-in*` (dynamic pages)                                             | user                 | `withPageSession()`; fresh sign-in for export and delete                                                                                                         |
| `/admin/*`                                                                                         | admin                | `adminPage()` per page (`apps/web/src/features/admin/access.ts`): 404 for others, 10-minute re-auth, audit log                                                   |
| `GET, POST /api/auth/[...all]` (Better Auth: Google OAuth, session, sign-out)                      | anyone / user        | PKCE and state, `email_verified`, `auth` 10/min/IP on sign-in paths, Better Auth limiter, `sign-in` kill switch                                                  |
| `POST /api/account/consent` (age step)                                                             | anyone               | `auth` rate limit, Origin check                                                                                                                                  |
| `GET /api/account/export`, `POST /api/account/delete`, `DELETE /api/account/sessions`              | user                 | `account` rate limit, fresh session for export and delete                                                                                                        |
| `POST /api/progress`, `/api/progress/merge`, `/api/practice*`                                      | user                 | `progress` rate limit, zod bodies, own rows only                                                                                                                 |
| `POST /api/entitlements/refresh`                                                                   | anyone / user        | `entitlements` rate limit; reads the database, signs a new `tts_ent`                                                                                             |
| `POST /api/billing/checkout`, `GET /api/billing/portal`, `POST /api/billing/refund-request`        | user                 | `checkout` / `portal` / `refund` rate limits, `checkout` kill switch, consent boxes re-checked on the server                                                     |
| `POST /api/billing/webhook/[provider]` (Dodo)                                                      | Dodo                 | Standard Webhooks signature (`apps/web/src/features/billing/standard-webhooks.ts`), `webhook_event` idempotency, no Origin check                                 |
| `POST /api/webhooks/resend`                                                                        | Resend               | Svix signature with timestamp tolerance (`apps/web/src/features/email/webhook-signature.ts`)                                                                     |
| `POST /api/newsletter/subscribe`                                                                   | anyone               | `signup` per IP and per address, database cool-down, honeypot, Turnstile (required in production when the section is on, T-062), `newsletter-signup` kill switch |
| `POST /api/newsletter/confirm`, `GET, POST /api/newsletter/unsubscribe`, `/api/newsletter/account` | link holder / user   | Signed tokens (`NEWSLETTER_TOKEN_SECRET`), `emailLink` rate limit; unsubscribe always works                                                                      |
| `POST /api/csp-report`, `POST /api/vitals`                                                         | anyone               | No Origin check (browsers omit it), size caps, per-IP limits, edge guards in `cloudflare/`                                                                       |
| `GET /api/health` (`?deep=1` needs `x-smoke-key`)                                                  | anyone               | No database without the key                                                                                                                                      |
| `POST /api/test/login`, `POST /api/dev/login`                                                      | tests                | Only with APP_ENV local, test or preview plus `ENABLE_TEST_LOGIN` and `TEST_LOGIN_KEY`; staging and production builds compile to a 404 (T-061)                   |
| `GET /dsa/problems/[slug]/judge`, `/newsletter/rss.xml`, `/newsletter/[slug]/share/[file]`         | anyone               | Static, prerendered at build                                                                                                                                     |
| `workers.dev` host of each Worker                                                                  | anyone               | Production pages redirect to the canonical host unless `x-smoke-key` matches (`apps/web/src/server/edge/host-guard.ts`)                                          |
| Cron Triggers (`scheduled`) and the email queue consumer                                           | Cloudflare           | Not reachable over HTTP                                                                                                                                          |
| Pull requests, workflow dispatches                                                                 | contributors / owner | See boundary 5; dispatches confirm by typing a word and run only from the right branch                                                                           |

## 5. Top threats, controls and proof

| #   | Threat                                                                                         | Control                                                                                                                                                          | Proved by                                                                                                                                                                                               |
| --- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Premium text reaches a non-entitled reader (HTML, RSC, JSON, sitemap, OG, search index, email) | Server-side decision; middleware rewrites premium routes to the preview unless `tts_ent` is valid; R2 cache for paywalled builds                                 | `apps/web/tests/e2e/leak.spec.ts` (canary article), `apps/web/src/server/edge/paywall-gate.test.ts`, `apps/web/src/features/paywall/paywall.test.ts`                                                    |
| 2   | Forged or replayed entitlement cookie                                                          | HS256 with `kid` keyring, 15-minute lifetime, re-issued only from the database                                                                                   | `apps/web/src/server/edge/entitlement.test.ts`, `apps/web/src/features/entitlements/entitlements.test.ts`                                                                                               |
| 3   | Fake payment event grants Pro                                                                  | Webhook signature check, idempotency, state machine; entitlements written only from verified events                                                              | `apps/web/src/features/billing/providers/dodo.test.ts`, `apps/web/src/features/billing/state-machine.test.ts`, `apps/web/tests/e2e/webhooks.spec.ts`                                                    |
| 4   | Account takeover through sign-in                                                               | Google only (no passwords), PKCE, state, verified email, session fixation guard, 3 sessions max, safe `next` redirects                                           | `apps/web/src/features/auth/config.test.ts` (`safeNextPath`), `apps/web/src/features/auth/auth.test.ts` (database), `apps/web/tests/e2e/auth.spec.ts`                                                   |
| 5   | Cross-site request forgery on state-changing routes                                            | Origin check in `route()` against `TRUSTED_ORIGINS`, `SameSite=Lax` cookies                                                                                      | `apps/web/src/server/http.test.ts`                                                                                                                                                                      |
| 6   | Cross-site scripting                                                                           | React escaping; three reviewed inline scripts; document CSP with a per-response nonce and no `'unsafe-inline'` scripts (report-only until the owner enforces it) | `apps/web/src/features/seo/document-csp.test.tsx`, `apps/web/tests/e2e/csp-enforced.spec.ts`, `apps/web/tests/e2e/seo.spec.ts`                                                                          |
| 7   | Test login used on a public environment                                                        | Allowed only for APP_ENV local, test, preview; staging and production builds compile the route to a 404                                                          | `apps/web/src/features/auth/config.test.ts`, G-OPS-02, `apps/web/tests/e2e/auth.spec.ts`                                                                                                                |
| 8   | Abuse and cost: sign-up spam, card testing, log flooding, scraping                             | Per-minute Workers rate limits, hourly zone caps, Turnstile, AI-crawler block, Bot Fight Mode, kill switches                                                     | `apps/web/src/server/rate-limit.test.ts`, `apps/web/tests/unit/cloudflare-edge-rules.test.ts`, `apps/web/src/features/newsletter/turnstile.test.ts`, `apps/web/tests/unit/features-kill-routes.test.ts` |
| 9   | Secret leak through code, logs or CI                                                           | gitleaks, log redaction, secrets only in GitHub environments and Worker secrets, PR builds without secrets                                                       | CI `gitleaks` job, `apps/web/tests/unit/workflows.test.ts`, `apps/web/tests/unit/gitignore.test.ts`                                                                                                     |
| 10  | Malicious pull request or compromised Action reaches the deploy token                          | `workflow_run` split for previews, actions pinned by SHA, least-privilege `permissions:`, code owners, rulesets                                                  | G-SEC-03, `apps/web/tests/unit/workflows.test.ts`, `apps/web/tests/unit/codeowners.test.ts`                                                                                                             |
| 11  | Vulnerable dependency                                                                          | osv-scanner with dated exceptions, semgrep, a small dependency set (knip)                                                                                        | CI `osv` and `semgrep` jobs, G-SEC-01                                                                                                                                                                   |
| 12  | Destructive mistake on production data                                                         | Boot guard for non-local hosts, additive migrations, manual confirmed migrate workflow with snapshot, encrypted backups, restore drill                           | `apps/web/src/server/db/config.test.ts`, G-OPS-01, `apps/web/tests/unit/restore-drill.test.ts`                                                                                                          |
| 13  | Hidden or unreleased sections exposed                                                          | Release states resolved at build, 404 in middleware, `SECTIONS_KILL`                                                                                             | `apps/web/tests/e2e/edge-gate.spec.ts`, `apps/web/tests/e2e/sections.profile.spec.ts`, G-REL-01                                                                                                         |
| 14  | Losing access to an account (owner unavailable, lockout)                                       | `governance/continuity.md`, 2FA and recovery codes (owner task O-3), repository mirror                                                                           | Manual: the continuity checklist                                                                                                                                                                        |

## 6. Known gaps

- The document CSP is report-only everywhere until the owner switches `CSP_MODE` (runbook "Enforce the CSP");
  styles keep `'unsafe-inline'` (React style attributes, next/font, inline SVG diagrams).
- The zone rules in `cloudflare/` and Cloudflare Access on staging and previews are prepared but not applied (owner).
  Until then staging and previews are public, and the hourly caps do not exist.
- Workers rate limits count per Cloudflare location, Better Auth's limiter per isolate: a distributed attacker gets
  more than the nominal limits.
- One owner holds every account and no second admin exists (risk R-12).
- `NEWSLETTER_TOKEN_SECRET` has no previous-key slot; rotating it breaks sent unsubscribe links.
- The Cloudflare API token used by the deploy can deploy any Worker in its account (a Cloudflare limit); the preview
  environment should use a separate account.
- Without the Hyperdrive binding the Worker holds a full `DATABASE_URL` as a secret.
- The DSA runner runs a learner's own code in a browser worker with `'unsafe-eval'` (its policy only, never pages).
- No dedicated alerting beyond the rollback issue, the weekly governance issue and an uptime monitor (owner).
