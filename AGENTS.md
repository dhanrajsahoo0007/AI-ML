# AGENTS.md

Instructions for coding agents working in this repo. Humans start with `README.md`. Keep this file short and true:
`npm run check:agents-md` (run in CI) fails if a backticked path or npm script in any `AGENTS.md` or
`.claude/skills/*/SKILL.md` doesn't exist. Things not built yet go under a **Planned** heading, which the check skips.

Deeper guides live next to the code: `apps/web/content/AGENTS.md`, `apps/web/assets/AGENTS.md`,
`apps/web/src/server/db/AGENTS.md`, `apps/web/src/server/edge/AGENTS.md` and `apps/web/src/features/<x>/AGENTS.md`
(billing: `apps/web/src/features/billing/AGENTS.md`).
Step-by-step skills are in `.claude/skills/` (`add-article`, `add-section`, `release-section`, `add-asset`,
`add-api-route`, `add-migration`, `add-dsa-problem`, `write-newsletter-issue`, `change-legal-or-privacy`,
`review-before-merge`, `governance-check`).

## Product

**TokensToScale** teaches GenAI & LLM systems, classic system design and cloud architecture, with interview
practice on top. Goal: the fastest, clearest place to learn how real systems are built, and to pass the interview.

**Audiences:** all ages (free content needs no account; under-18 accounts need a parent's or guardian's permission,
confirmed at sign-up; purchases by adults), interview candidates, working engineers, and **international buyers,
the primary source of income**.

| Section (key)                                             | Kind            | What it is for                                                                              |
| --------------------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------- |
| GenAI & LLM Foundations (`ai-system-design`)              | `docs`          | One GenAI hub in twelve groups: foundations, RAG, agents, evaluation, serving, safety       |
| GenAI System Design (`genai-system-design`)               | `docs`          | End-to-end case studies for GenAI products, RAG and search, knowledge graphs, LLM platforms |
| ML System Design (`ml-system-design`)                     | `docs`          | Classic ML systems: feature pipelines, serving, recommendations, search ranking and fraud   |
| Classic System Design Fundamentals (`system-design`)      | `docs`          | Fundamentals, databases, APIs, networking and distributed design patterns                   |
| System Design Case Studies (`system-design-case-studies`) | `docs`          | Classic interview problems: chat, video, rate limiters, payments                            |
| Behavioral & Leadership (`behavioral`)                    | `docs`          | STAR+L, Amazon LPs, FAANG & frontier AI loops, core competencies and leveling tracks        |
| Cloud (`cloud`)                                           | `docs`          | AWS / Google Cloud / Azure services by job, mapped across clouds                            |
| AI-Assisted Coding (`ai-assisted-coding`)                 | `docs`          | Real-work coding rounds with an AI assistant, each with a runnable Python starter repo      |
| Interview Practice (`interviews`)                         | `question-bank` | Question library by category, answers, company tags                                         |
| Company Questions (`companies`)                           | `directory`     | Aggregates company tags from Interview Practice and DSA                                     |
| DSA (`dsa`)                                               | `problems`      | Topics and problems with an in-browser runner (public tests only)                           |
| Newsletter (`newsletter`)                                 | `newsletter`    | Issues as MDX: web archive plus double opt-in email                                         |

Release states per environment are in `apps/web/content/sections.yaml` (today Cloud is `hidden` in production;
ML System Design, Behavioral, DSA, AI-Assisted Coding and Newsletter are `off`; no hub is parked with `hubRelease` at the moment).

**Business model:** freemium per article (hubs, outlines and chosen articles free; premium articles show a preview
and a paywall), Pro as a monthly or yearly subscription, regional purchasing-power price tiers A/B/C (100% / ~70% /
~40–50%), a **7-day money-back guarantee** (first payment and yearly renewals, once per customer). Sold through a
**merchant of record**: Dodo Payments primary; a standby MoR is still to be chosen (Paddle is ruled out because it
needs ≥ 14-day refunds). Prices are an open owner decision.

**What good looks like:** article first-load JS ≤ 150 kB (`npm run size -w web`); p75 free-page TTFB ≤ 100 ms,
LCP ≤ 1.5 s, INP ≤ 100 ms, CLS ≤ 0.05; 99.9% availability; zero premium bytes in non-entitled responses; WCAG 2.2 AA.

## Golden rules

1. **No database in page renders or middleware.** Content pages are prerendered; database access is allowed only
   in `/api/*` route handlers and the account pages. `npm run build` must succeed with **no environment variables**.
2. **Premium content never reaches a non-entitled response**: not in HTML, RSC payloads, JSON, sitemaps, search
   indexes, OG images, emails, RSS or logs. The server decides; never trust a client flag or a checkout redirect.
3. **Content lives in `apps/web/content/` only; reusable media lives in `apps/web/assets/` only**, referenced by ID
   (`<Img id>`, `<Figure id>`, `<Mermaid ref>`, `<TechIcon id>`, `<Download id>`). Never paste files into
   `apps/web/public/`.
4. **Sections exist only through `apps/web/content/sections.yaml`.** Shared code loops over the registry
   (`apps/web/src/features/sections/`); `apps/web/src/features/sections/literals.test.ts` fails on section-key
   string literals outside the registry and kind modules.
5. **Separate project.** Never use, copy or reference anything from Mythical (`/Users/dhanraj/Workspace/mythical-*`):
   no accounts, infrastructure, code, config, workflows or secrets.
6. **All third-party accounts belong to `dhanrajsahoo.work@gmail.com`.** Agents never create accounts, sign up,
   enter passwords or add secrets; ask the owner. Secret names may be documented, values never.
7. **No copying features.** No "Copy for LLM", raw-markdown endpoints, copy buttons or full-text feeds. Copy
   protection (`apps/web/src/features/content-protection/`) stays on for content areas (owner decision 2026-11-07).
8. **Zod at every trust boundary** (env, frontmatter, request bodies, webhook payloads); no `any`. Every API route
   goes through the `route()` wrapper (`apps/web/src/server/http.ts`, bound to sessions as `route` in
   `apps/web/src/features/auth/index.ts`): zod body, auth/role, Origin check, rate limit, `no-store`, uniform
   errors.
9. **Every bug fix lands with a test that would have caught it.**
10. Keep the dependency surface small: `npm run knip` must stay clean; add a dependency only when it's used.
11. **Production data safety:** the DB boot guard refuses non-local hosts outside known `APP_ENV`s; never seed,
    truncate or run destructive SQL against a remote database; migrations are additive (expand/contract).
12. **Governance rules** (registers in `governance/`, gate `npm run check:governance`; details under **Governance**):
    - **Originality and licences:** content in our own words; sources only as citations; no figure whose layout
      follows a paper, book or course unless its licence is in `apps/web/assets/LICENSES.yaml`; no logo without an
      `ok` verdict in `governance/logo-verdicts.yaml`; DSA statements written from scratch, never from a judge.
    - **Truthful claims:** company tags worded only by `apps/web/src/lib/company-tags.ts` ("reported" needs a source);
      no outcome promises, invented numbers or social proof (`governance/claims.yaml`).
    - **Registers move with the code:** a new table, cookie, storage key, vendor host or retention period goes into
      `governance/data-inventory.yaml` or `governance/vendors.yaml` and the privacy page in the same PR.
    - **Legal page = register = code:** a promise on a legal page matches the code and the register; a changed legal
      page bumps its version in `governance/legal-versions.yaml` and `apps/web/src/config/legal-versions.ts`
      (`.claude/skills/change-legal-or-privacy/SKILL.md`).
    - **No release of a blocked section** or feature (`governance/release-blocks.yaml`); remove a block only with its
      exit conditions met.
    - **The gate is green before `main`:** `npm run check:governance -- --mode release` and `governance/CHECKLIST.md`;
      never loosen a register, grow a baseline or add a `governance-allow` comment to pass it.

## Decision log (owner decisions)

| Date       | Decision                                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------------------------- |
| 2026-11-07 | International buyers are the primary income; sell through a merchant of record (Dodo primary)                 |
| 2026-11-07 | Standby MoR to be chosen; Paddle ruled out (needs ≥ 14-day refunds)                                           |
| 2026-11-07 | Freemium per article; Pro monthly and yearly; regional price tiers A/B/C; prices still open                   |
| 2026-11-07 | Refunds: 7-day money-back guarantee, once per customer; EU/UK withdrawal waiver still captured at checkout    |
| 2026-11-07 | All ages; under-18 accounts need parental permission (logged in `consent_log`); under-13 supervised           |
| 2026-11-07 | No copying: browser deterrents, AI-crawler blocking, watermarks, takedowns; Copy for LLM removed              |
| 2026-11-07 | Founder email `dhanrajsahoo.work@gmail.com` on Contact, Refund, Terms and Privacy pages                       |
| 2026-11-07 | Monitoring on free tiers: Sentry, Cloudflare Web Analytics + Workers Observability, PostHog, Better Stack     |
| 2026-11-07 | Hosting: Cloudflare Workers via OpenNext; Neon Postgres via Hyperdrive; Google-only sign-in (Better Auth)     |
| 2026-11-07 | Separate from Mythical; every account owned by `dhanrajsahoo.work@gmail.com`                                  |
| 2026-11-07 | Fonts 3 → 2: keep Inter, drop Plus Jakarta Sans                                                               |
| 2026-11-07 | Docs rule: `README.md` for humans, `AGENTS.md` files for agents, no other prose docs                          |
| 2026-11-07 | Copy protection stays on for content areas; legal, pricing and contact pages stay copyable                    |
| Later      | Razorpay for India, i18n, a standby merchant of record (not started). Email (Resend + queue) and search exist |

Open: domain, prices, which articles are free, seller entity, Neon region, GitHub org, launch sections.

## Glossary

- **Section kind**: the module that implements a section shape (`docs`, `question-bank`, `directory`, `problems`,
  `newsletter`) against the `SectionKind` contract in `apps/web/src/features/sections/kind.ts`.
- **Release state**: per section per environment. `on` built and listed; `hidden` built, unlisted, `noindex`, 404
  for everyone but admins; `off` not built (404).
- **Build profile**: a build for one `APP_ENV`. Section states are resolved at build, so CI builds both the preview
  and the production profile.
- **Kill switch**: the `SECTIONS_KILL` Worker secret (e.g. `dsa,cloud`); middleware answers 503 for those sections
  at once, no rebuild. `FEATURES_KILL` does the same for features across sections (`checkout`, `sign-in`,
  `newsletter-signup`, `api-writes`), enforced in `route()` (`apps/web/src/server/features-kill.ts`).
- **`tts_ent`**: the signed entitlement cookie (HS256 JWT, 15 minutes, `{sub, tier, role, v}`, key chosen by the
  `kid` header). Middleware verifies it without a database (`apps/web/src/server/edge/entitlement.ts`).
- **Entitlement**: what a user may read (`tier` free/pro); the source of truth is the `entitlement` table, written
  only from verified billing events.
- **Preview route**: the public cut-down version of a premium article that non-entitled requests are rewritten to.
- **Merchant of record (MoR)**: the seller of record to the buyer (Dodo); it charges, handles worldwide tax and
  refunds, and pays us out.
- **Asset ID**: an asset's path under `apps/web/assets/` without its extension, e.g. `<Img id="logos/companies/google" />`.
- **content-check**: `npm run content-check -w web`, the validator for registry, frontmatter, nav indexes,
  questions, links and assets; also runs inside every production build.
- **Test-login**: a non-production sign-in (`/api/test/login`, `x-test-login-key` header) for seeded users,
  because Google blocks automated sign-in. Production builds compile it to a plain 404.

## Architecture

```
Browser ─► Cloudflare edge ─► static assets (/_next/static, fonts, /_a/* optimised media)
                          └─► Worker (OpenNext): src/middleware.ts (SECTIONS_KILL → 503, off → 404,
                                 hidden → 404 unless tts_ent role=admin, x-app-version; NO database)
                                 ├─ free / entitled page ─► prerendered HTML (no database)
                                 ├─ premium, not entitled ─► rewrite to the public preview (server/edge/paywall-gate.ts)
                                 └─ /api/* (auth, account, admin, billing, entitlements, progress, practice,
                                    newsletter, webhooks, csp-report, vitals, health, test, dev) ─► Postgres
```

Security headers and the baseline CSP come from `apps/web/next.config.ts` via
`apps/web/src/features/seo/security-headers.ts`, not from middleware. On Cloudflare, `apps/web/worker.mjs` then gives
every HTML document a per-response nonce and a script-src without `'unsafe-inline'`, report-only or enforced by
`CSP_MODE` (`apps/web/src/features/seo/csp.worker.ts`; runbook **Enforce the CSP**).

**Build pipeline** (`npm run build`; `prebuild` runs first): `apps/web/scripts/content-dates.mjs` (last-updated
dates from git) → `apps/web/scripts/render-mermaid.mjs` (every Mermaid fence to light + dark SVG in headless
Chromium, cached) → `apps/web/scripts/build-assets.ts` (asset manifest, AVIF/WebP, SVGO, public vs private output)
→ `next build`, whose config writes the hidden-routes manifest for middleware and runs
`apps/web/scripts/content-check.ts` before rendering → `npm run cf:build -w web` (OpenNext Worker bundle; deploy
only). Build outputs (src/generated/, .build-cache/, public/\_a/) are gitignored.

**Data model at a glance** (Postgres, `apps/web/src/server/db/schema/`): auth `user`, `session`, `account`,
`verification`; billing `customer`, `subscription`, `entitlement`, `payment`, `fx_rate`, `webhook_event`, `refund_request`
(refund and withdrawal requests from Account → Billing, closed by an admin at `/admin/refunds`), view `current_entitlement`; account data `consent_log`, `progress`, `bookmark`, `audit_log`; newsletter
`newsletter_subscriber`, `newsletter_event`, `newsletter_sync` (Resend push queue), `newsletter_broadcast` (one send
per issue and audience). IDs are UUIDv7 made in the app.

**Where logic lives:**

| Kind of logic                             | Where                                                                                              |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Routing only (thin pages)                 | `apps/web/src/app/`                                                                                |
| Section registry, kinds, nav              | `apps/web/src/features/sections/`, `apps/web/src/features/docs/`                                   |
| Kind modules with own routes              | `apps/web/src/features/dsa/`, `apps/web/src/features/newsletter/`                                  |
| Interview Practice page views and SEO     | `apps/web/src/features/interviews/`, `apps/web/src/lib/question-bank.ts`                           |
| MDX compile, loaders, icons               | `apps/web/src/lib/mdx-doc.tsx`, `apps/web/src/lib/icons.ts`                                        |
| Edge (middleware imports only this)       | `apps/web/src/server/edge/`                                                                        |
| API wrapper, env, logs                    | `apps/web/src/server/http.ts`, `apps/web/src/server/env.ts`, `apps/web/src/server/log.ts`          |
| Database client, schema, migrations       | `apps/web/src/server/db/`, `apps/web/drizzle/`                                                     |
| Scheduled jobs (Cron Triggers), retention | `apps/web/src/features/jobs/`                                                                      |
| Sign-in, sessions, account, progress      | `apps/web/src/features/auth/`, `apps/web/src/features/account/`, `apps/web/src/features/progress/` |
| Practice ratings and interview stories    | `apps/web/src/features/practice/`, `apps/web/src/lib/practice-sync.ts`                             |
| SEO, headers, OG, JSON-LD                 | `apps/web/src/features/seo/`                                                                       |
| Monitoring and analytics (off by default) | `apps/web/src/features/observability/`, `apps/web/src/features/analytics/`                         |
| Business placeholders, crawler list       | `apps/web/src/config/business.ts`, `apps/web/src/config/crawlers.ts`                               |
| Regional price tiers (country → A/B/C)    | `apps/web/src/config/pricing-tiers.ts` (pricing page, middleware, billing reporting)               |
| UI components                             | `apps/web/src/components/` (mdx, article, diagrams, teach, cloud, db, ui)                          |

## Repo map

```
AGENTS.md · CLAUDE.md (@AGENTS.md) · README.md · knip.ts · .claude/skills/
.github/workflows/      ci.yml (checks, two build profiles, E2E with Postgres, visual, a11y, leak, size,
                        Lighthouse, gitleaks, semgrep, osv), deploy.yml, preview.yml (unprivileged PR build) +
                        preview-deploy.yml (trusted workflow_run upload), newsletter-send.yml (main only),
                        migrate.yml, backup-nightly.yml, mirror-weekly.yml (manual / scheduled, main only)
apps/web/
  content/              sections.yaml, features.yaml, one folder per section, question-bank, companies, pages
  assets/               asset library (brand, images, diagrams, logos, icons, og, downloads, LICENSES.yaml)
  src/app/ · src/features/ · src/server/ · src/components/ · src/lib/ · src/config/ · src/middleware.ts
  scripts/              content-check.ts, build-assets.ts, render-mermaid.mjs, check-agents-md.ts
  drizzle/              SQL migrations · tests/unit/ · tests/e2e/ · tests/fixtures/
  wrangler.jsonc · worker.mjs (Worker entry: OpenNext's handler + Sentry) · open-next.config.ts · next.config.ts
  docker-compose.dev.yml (local Postgres only)
```

## Commands

Run from the repo root (Node 22, see `.nvmrc`; npm only, `npm ci` with the committed lockfile). App scripts take
`-w web`.

| Command                                                            | What it does                                                             |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| `npm run dev`                                                      | Dev server on http://localhost:3001                                      |
| `npm run build`                                                    | Production build (no env vars needed; `APP_ENV` picks section states)    |
| `npm run typecheck` · `npm run lint`                               | `tsc --noEmit` · ESLint                                                  |
| `npm run format` / `npm run format:check`                          | Prettier write / check                                                   |
| `npm test`                                                         | Vitest unit + integration (DB tests skip without Docker)                 |
| `npm run content-check -w web`                                     | Validates registry, frontmatter, nav index, questions, assets, links     |
| `npm run e2e:chromium -w web`                                      | Playwright on Chromium (what CI runs); needs a build first               |
| `npm run size -w web`                                              | First-load JS budgets per route type                                     |
| `npm run worker:size -w web -- <dir>`                              | Gzipped Worker budget on a `wrangler deploy --dry-run --outdir` output   |
| `npm run db:up -w web` · `npm run db:migrate -w web`               | Local Postgres (Docker) · apply migrations (local/preview only)          |
| `npm run db:generate -w web` · `npm run db:seed:test -w web`       | New migration from the schema diff · seed test users (local only)        |
| `npm run db:status -w web`                                         | Newest applied migration and the SQL of pending ones (changes nothing)   |
| `npm run asset:new -w web` · `npm run asset:find -w web`           | Scaffold an asset with its sidecar · search the library                  |
| `npm run preview -w web`                                           | Cloudflare Workers build + local preview (no account needed)             |
| `npm run knip` · `npm run check:agents-md` · `npm run check:brand` | Unused code/deps · checks every agent doc · blocks the former brand name |
| `npm run check:governance` (`-- --mode release` before `main`)     | Governance gate: licences, logos, claims, privacy registers, CI pinning  |
| `npm run security-txt -w web`                                      | Rewrites security.txt from `apps/web/src/config/business.ts`             |
| `npm run edge-rules`                                               | Dry run of the zone rules in `cloudflare/` (owner adds `-- --apply`)     |

Before you finish, follow `.claude/skills/review-before-merge/SKILL.md`.

## How to build a good feature here

1. **Registry first.** Anything per section reads `apps/web/content/sections.yaml` through the registry helpers;
   never write a section key in shared code.
2. **No DB on read paths.** Pages are static; data the page needs is computed at build. User state goes through
   `/api/*` from a small client island.
3. **API routes** use `route` from `apps/web/src/features/auth/index.ts` with a zod body, an `auth` level and a
   `rateLimit` name (`.claude/skills/add-api-route/SKILL.md`).
4. **Zod** for every input you didn't write: env, frontmatter, bodies, webhooks.
5. **Tests per layer:** pure logic in colocated `*.test.ts`; DB code against Docker Postgres
   (`apps/web/src/server/db/testing.ts`); pages and journeys in `apps/web/tests/e2e/` tagged `@smoke`, `@core` or
   `@full`.
6. **Budgets:** client code goes in `*.client.tsx` islands, lazy-loaded where possible; check `npm run size -w web`.
7. **Leak suite:** anything premium gets a case in `apps/web/tests/e2e/leak.spec.ts` (canary in
   `apps/web/tests/fixtures/content/system-design/leak-canary/premium-article.mdx`).
8. **Copy protection:** content areas stay protected; mark copyable UI with `data-copy-ok`.
9. **Accessibility:** keyboard, focus, contrast, alt text; `apps/web/tests/e2e/a11y.spec.ts` runs axe.
10. **Metadata:** every page sets title, description and canonical through `apps/web/src/features/seo/metadata.ts`;
    `hidden` sections get `noindex`.
11. **Release states:** new sections start `off` in production and go `off` → `hidden` → `on` by PR.
12. **Docs:** update the nearest `AGENTS.md` and any skill whose steps changed; keep `npm run check:agents-md` green.

## Runbooks

All production commands below need the owner's Cloudflare token; agents prepare the PR or the command, the owner
runs it.

- **Rollback:** `.github/workflows/deploy.yml` rolls back automatically when smoke tests fail. By hand: list versions with
  `npx wrangler deployments list --env production`, then `npx wrangler rollback <version-id> --env production
--message "<why>"` from `apps/web`. Then revert the bad commit on `main`.
- **The site is down:** (1) `curl -sS https://<host>/api/health` answers without a database: no answer or a 5xx
  means the Worker or Cloudflare (check Cloudflare status, then roll back below if a deploy just happened).
  (2) `curl -sS -H "x-smoke-key: $SMOKE_KEY" "https://<workers.dev host>/api/health?deep=1"` adds `db` (ok, error
  or timeout after 2 s) and `migrations` (newest applied journal entry): a `db` failure is the **Neon outage**
  runbook; `migrations` behind `apps/web/drizzle/` means a migration was not run (**Migrations**). (3) One broken
  area: switch it off with the section or feature kill switch while you fix it. (4) Open an incident entry.
- **A deploy rolled back:** the smoke tests failed and `.github/workflows/deploy.yml` put the previous version back; its
  `notify-rollback` job opened or commented on the issue "Production rollback" (or "Staging rollback") with the
  commit and the run. Read the failed smoke step in that run, fix forward on `development` (or revert the commit on
  `main`), and close the issue once a deploy passes. If the issue says the rollback itself failed, roll back by hand
  now (**Rollback**).
- **Migrations (staging, production):** order is fixed: (1) merge the additive migration (expand) and run it, (2)
  then merge and deploy the code that uses it, (3) drop old columns or tables (contract) only in a later release,
  once no deployed version reads them. The owner runs `.github/workflows/migrate.yml` (Actions → Migrate database →
  environment, confirm `MIGRATE production`; production only from `main`). It prints the pending SQL
  (`npm run db:status -w web`), takes a Neon branch snapshot `pre-migrate-*` when `NEON_API_KEY` and
  `NEON_PROJECT_ID` are set, then runs `npm run db:migrate -w web` with the environment's `DATABASE_URL_DIRECT`
  (`migrator` role). A bad migration: restore from that snapshot branch (see **Restore from backup**), never by
  hand-written SQL against production.
- **Hotfix:** for an urgent fix when the full suite would take too long: merge the fix to `main` as usual, then
  Actions → Deploy → Run workflow on `main` with `hotfix` ticked and `HOTFIX` typed in `confirm`. CI runs the
  reduced set (typecheck, lint, format, unit tests, knip, both builds, governance, gitleaks, semgrep, osv), then the
  usual canary, smoke tests and automatic rollback. An issue "Hotfix <commit>: run the full CI suite" follows; run
  CI on `main` by hand and close it. Off `main` or without the confirmation the run fails before anything starts.
- **Section kill switch:** `npx wrangler secret put SECTIONS_KILL --env production` with `dsa` (comma-separated
  keys); 503 immediately (pages through middleware; the newsletter API checks it too). Undo with `npx wrangler secret delete SECTIONS_KILL --env production`. Follow up with a PR
  setting the section's `release.production` to `off` (`.claude/skills/release-section/SKILL.md`).
- **Feature kill switch:** `npx wrangler secret put FEATURES_KILL --env production` with a comma list of
  `checkout` (no new payments), `sign-in` (no new sign-ins; existing sessions keep working), `newsletter-signup`
  (subscribe and confirm; unsubscribing always works) and `api-writes` (every POST, PUT, PATCH and DELETE through
  `route()`, webhooks included, whose senders retry; not sign-out or the one-click unsubscribe). Those requests
  get 503 with `Retry-After: 300` and a plain message at once, before any database work. Undo with
  `npx wrangler secret delete FEATURES_KILL --env production`. Use it when a provider is down, a write path
  misbehaves or the database is struggling; record it in the incident log.
- **Neon outage:** content pages, middleware and the paywall gate keep working (no database). Sign-in, account,
  progress and newsletter APIs return 5xx; Pro readers keep access until their `tts_ent` expires (≤ 15 min) and
  then see previews until the refresh endpoint can read the database again. Watch Neon status; no action in code.
- **Restore from backup:** first choice, Neon point-in-time restore (or a `pre-migrate-*` snapshot branch) into a
  new branch, verify with the smoke suite against it, then point Hyperdrive at it (owner, in the Neon and Cloudflare
  consoles). If Neon itself is lost: restore the newest R2 dump into a new database with
  `scripts/restore-drill.sh --key <age key file> --target <new database URL> --confirm-host <its host>`, then point
  Hyperdrive at it. Never restore over production in place.
- **Backups (owner setup, once):** `.github/workflows/backup-nightly.yml` dumps production nightly (pg_dump 17,
  custom format), encrypts it with age and uploads it to R2: 30 daily copies, none older than 30 days (no monthly
  copies by default, so deleted data leaves the backups within 30 days, as the privacy page says). Until it is set up
  it skips with a notice; set the variable `BACKUP_REQUIRED=true` once it is, so a lost configuration fails the run. (1) `age-keygen -o tts-backup.key` on your own machine; keep the file offline (password
  manager plus one paper or USB copy); its `age1…` public line goes into the variable `BACKUP_AGE_PUBLIC_KEY`.
  (2) Create a private R2 bucket only for backups and an R2 API token with Object Read & Write on that bucket:
  secrets `BACKUP_R2_ACCESS_KEY_ID`, `BACKUP_R2_SECRET_ACCESS_KEY`; variables `BACKUP_R2_BUCKET`,
  `BACKUP_R2_ENDPOINT` (`https://<account id>.r2.cloudflarestorage.com`). (3) Give the `backup` role of
  `apps/web/src/server/db/sql/roles.sql` a password and put its direct URL into the secret `BACKUP_DATABASE_URL`.
  All six go into the `production` environment, or into an environment `backup` (main only, no reviewers) with the
  repository variable `BACKUP_ENVIRONMENT=backup` if production has required reviewers. A failed night opens the
  issue "Backup failed".
- **Restore drill (quarterly, `governance/calendar.yaml`):** start an empty scratch Postgres 17 (local Docker is
  fine), export the four `BACKUP_R2_*` values, run `scripts/restore-drill.sh --key tts-backup.key --target <scratch
URL>`; it refuses a non-empty database or an unconfirmed remote host. Log the result in
  `governance/incident-log.md` and set `lastDone` of `restore-drill`.
- **Repository mirror:** `.github/workflows/mirror-weekly.yml` pushes every branch and tag to a second private
  remote on another account or host. Owner: create the empty private repository, set the variable
  `MIRROR_REPO_URL` (https, no credentials) and the secret `MIRROR_TOKEN` (push access to that repository only).
  Skips with a notice until both exist.
- **Secret rotation (`tts_ent`):** values are `<kid>:<base64url 32+ bytes>`. Put the current value into
  `ENTITLEMENT_SECRET_PREVIOUS`, a new kid and key into `ENTITLEMENT_SECRET`, wait ≥ 17 minutes (15 min lifetime +
  2 min skew), then delete `ENTITLEMENT_SECRET_PREVIOUS`. Nobody is signed out. Rotating `BETTER_AUTH_SECRET` signs
  everyone out. `NEWSLETTER_TOKEN_SECRET` has no previous-key slot: rotating it breaks every unsubscribe link already
  sent, so don't, until a keyring is added.
- **Webhook backlog (billing):** the provider retries failed deliveries. Find rows of `webhook_event` with
  `processed_at` still empty (index `webhook_event_unprocessed_idx`) or an error, fix the cause, replay the events
  from the Dodo dashboard and let the daily billing reconciliation (`apps/web/src/features/jobs/`) correct any drift.
  While it runs, `FEATURES_KILL=checkout` stops new payments if the cause is on our side.
- **Dodo outage:** existing Pro access is unaffected (the `tts_ent` refresh reads our database); checkout fails and
  says to try again later; `on_hold` subscriptions keep a 7-day grace (`GRACE_PERIOD_DAYS` in
  `apps/web/src/features/billing/state-machine.ts`). Switch `BILLING_PRIMARY` to a standby provider once one exists.
- **Enforce the CSP (T-060):** the HTML documents' Content-Security-Policy has one switch per environment, `CSP_MODE`
  (`off`, `report-only` or `enforce`) in the environment's `vars` in `apps/web/wrangler.jsonc`; the Worker applies it
  (`apps/web/src/features/seo/csp.worker.ts`). Production starts `off` (the Worker leaves HTML untouched and pages
  keep the older report-only header), because the rewriter is new code on every page request; it also fails open
  (`csp_rewrite_failed` in the logs). (0) After staging has run `report-only` for a week with no `csp_rewrite_failed`
  and normal response times, a PR sets production to `report-only`. (1) Deploy to staging with `report-only` and
  switch on there every optional tool production will use (Sentry, PostHog, the Cloudflare beacon, Turnstile).
  (2) For two weeks, look at the staging logs in Workers Observability for `csp_violation` (from `/api/csp-report`)
  and `csp_untrusted_inline_script` (from the Worker), and click through sign-in, account, checkout, an article, a
  premium preview and the DSA runner if it is on. (3) No unexplained violation: a PR sets `env.staging.vars.CSP_MODE`
  to `enforce`; after the deploy, check the same pages. (4) Production: once staging has enforced cleanly and
  production has run report-only for at least 7 days without unexplained violations, a PR sets
  `env.production.vars.CSP_MODE` to `enforce` (release to `main`). Dates: `csp-enforce-staging` and
  `csp-enforce-production` in `governance/calendar.yaml`. Rollback: `npx wrangler rollback` to the version before the
  switch (**Rollback**), then a PR back to `report-only`. A blocked script is fixed in
  `apps/web/src/features/seo/document-csp.ts` and its tests, never by adding `'unsafe-inline'` or `'unsafe-eval'`.
- **Cloudflare Access for staging and previews (T-061, owner, not enabled yet):** staging and the per-PR previews
  are public today; the test login is already refused there except on previews (`apps/web/src/features/auth/config.ts`).
  (1) Cloudflare Zero Trust (free plan is enough) → Access → Applications → add a self-hosted application for
  `staging.<domain>` once that route exists, and turn on Access for the `tokenstoscale-staging` and
  `tokenstoscale-preview` Workers' workers.dev and preview URLs (Workers → the Worker → Settings → Domains & Routes).
  Policy: Allow, your own email (plus named testers), login by one-time PIN or Google. (2) Webhook paths must still
  reach staging: add a Bypass policy (or a separate application) for `/api/billing/webhook/*` and
  `/api/webhooks/resend`, which verify their own signatures. (3) Access → Service credentials → Service Tokens →
  create `ci-smoke` (1 year), and add a Service Auth policy with it to each application. (4) Put its two halves into
  the GitHub secrets `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET` of the `staging` and `preview` environments;
  the smoke tests in `.github/workflows/deploy.yml` and `.github/workflows/preview-deploy.yml` then send them (without
  them nothing changes). Production stays public: its smoke tests use workers.dev with `SMOKE_KEY`. (5) Check:
  `curl -sI https://<staging host>/` answers a redirect to the Access login; with the two `CF-Access-Client-*` headers
  it answers 200. Record the token's expiry as `access-service-token` in `governance/calendar.yaml`.
- **Incident / post-mortem:** triage → contain (kill switch, rotate secrets, revoke sessions) → assess data exposure
  → notify users and authorities within GDPR (72 h) and DPDP timelines → blameless post-mortem with dated action
  items, each a linked PR; turn lessons into rules in this file.

## Owner-only tasks (never done by agents)

Create or sign in to any account (GitHub org, Cloudflare, Neon, Google Cloud, Dodo, standby MoR, Sentry, PostHog,
Better Stack, Resend); add secrets to GitHub environments or `wrangler secret put`; buy the domain; approve
production deploys and `release.production` changes; run `apps/web/src/server/db/sql/roles.sql`; restore backups;
answer MoR KYC; set prices and free articles.

## Environments and secrets (names only)

Every name, with a one-line description, is in `apps/web/.env.example` (what the app reads) and `.env.example`
(GitHub environment secrets and variables, the owner's tools); `apps/web/tests/unit/env-example.test.ts` fails when
the code, a workflow or this list names one the others miss. Values only in GitHub environments, Worker secrets
(`wrangler secret put`) and the password manager.

- **Environment:** `APP_ENV` (`local | preview | staging | production`, a Wrangler var per environment, inlined at
  build), `CSP_MODE` (Wrangler var, `off | report-only | enforce`, runbook **Enforce the CSP**), `NEXT_PUBLIC_GIT_SHA`,
  `NEXT_PUBLIC_SITE_URL`.
- **Database:** `DATABASE_URL` (Worker secret until the Hyperdrive binding exists; the scheduled jobs read it too),
  `DATABASE_URL_DIRECT` (migrations), `TEST_DATABASE_URL`, `REQUIRE_DB`, `DB_QUERY_LOG_FILE` (tests).
- **Auth:** `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `TRUSTED_ORIGINS`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`;
  test only: `ENABLE_TEST_LOGIN`, `TEST_LOGIN_KEY` (ignored unless `APP_ENV` is local, test or preview).
- **Edge:** `ENTITLEMENT_SECRET`, `ENTITLEMENT_SECRET_PREVIOUS`, `SECTIONS_KILL`, `FEATURES_KILL`, `SMOKE_KEY`
  (deploy smoke tests reach production on workers.dev; every other non-canonical host redirects to
  `BETTER_AUTH_URL`), `LOCAL_VIEW_AS` (`next dev` only).
- **Billing:** `BILLING_PRIMARY`, `DODO_API_KEY`, `DODO_WEBHOOK_SECRET`, `DODO_ENVIRONMENT`, `DODO_PRODUCT_PRO_MONTHLY`,
  `DODO_PRODUCT_PRO_YEARLY`, `DODO_API_BASE_URL` (test stubs only).
- **Newsletter and email:** `NEWSLETTER_TOKEN_SECRET`, `RESEND_API_KEY`, `RESEND_SEGMENT_ID`, `RESEND_PRO_SEGMENT_ID`,
  `RESEND_WEBHOOK_SECRET`, `TURNSTILE_SECRET_KEY` and `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (required in production while the
  newsletter section is on), `DEV_MAIL_DIR` (local outbox).
- **Privacy:** `PRIVACY_HASH_SECRET` (keyed hash of addresses in anonymised consent and suppression records; never
  rotate).
- **Observability** (all optional, off when unset): `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_DSN`, `SENTRY_RELEASE`,
  `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`, `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST`,
  `NEXT_PUBLIC_CF_BEACON_TOKEN`.
- **Deploy (GitHub environments):** `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, variable `DEPLOY_REQUIRED`
  (`true`: missing credentials fail the deploy instead of skipping it), `CF_ACCESS_CLIENT_ID` and
  `CF_ACCESS_CLIENT_SECRET` (Cloudflare Access service token for the staging and preview smoke tests).
- **Migrations, backups, mirror:** `NEON_API_KEY`, `NEON_PROJECT_ID`, `NEON_BRANCH_ID`, `BACKUP_DATABASE_URL`,
  `BACKUP_R2_ACCESS_KEY_ID`, `BACKUP_R2_SECRET_ACCESS_KEY`, `BACKUP_R2_BUCKET`, `BACKUP_R2_ENDPOINT`,
  `BACKUP_AGE_PUBLIC_KEY`, `BACKUP_ENVIRONMENT`, `BACKUP_REQUIRED`, `MIRROR_REPO_URL`, `MIRROR_USERNAME`, `MIRROR_TOKEN`.
- **Owner tools:** `CLOUDFLARE_ZONE_ID` (with the owner's own token, `cloudflare/apply.mjs`).
- **Build and tests:** `SKIP_CONTENT_CHECK`, `E2E_PORT`, `E2E_BASE_URL`, `E2E_DB`, `EXPECT_APP_ENV`.

## Testing expectations

- Unit: pure logic (loaders, registry, schemas, entitlement and billing state machines); billing, entitlements and
  middleware ≥ 90% line coverage. Integration tests run against Docker Postgres (`REQUIRE_DB=1` in CI).
- E2E: route crawl on both build profiles, registry contract, auth and account (test-login), DSA runner,
  newsletter double opt-in, observability off-by-default, SEO, edge gate, paywall-leak suite, axe, visual snapshots.
  CI retries 2; flaky tests get fixed or deleted.
- Known flaky: a rare React hydration error #418 under parallel load drops the font preload link
  (`apps/web/tests/e2e/fonts-prefetch.spec.ts`); investigate if it recurs.

## Branches

Work on a feature branch from `development`; PR into `development` (deploys to staging); `main` is the release
branch (deploys to production after review). Workflows, middleware, billing, entitlements, auth, the database layer
and the section registry need code-owner review (`.github/CODEOWNERS`).

The branch rules GitHub should enforce are in `.github/rulesets/` (`main`: pull request plus the `ci-gate` check, the
last job of `.github/workflows/ci.yml`; `development`: no force-push or deletion). Applying them is an owner task.

## Governance

Copyright, trademarks, claims, personal data, vendors, licences, security config and release blocks are rules kept
as data in `governance/` (registers such as `governance/vendors.yaml`, `governance/data-inventory.yaml`,
`governance/release-blocks.yaml`) and checked by `npm run check:governance` (one file per check in
`apps/web/scripts/governance/checks/`; the table of checks, baselines and how to add one: `governance/README.md`).

- Every PR: `npm run check:governance` passes (CI job `governance`, part of `ci-gate`). A new cookie, storage key,
  table, vendor host, logo or dependency licence goes into its register in the same PR.
- Before `main` (a release): `npm run check:governance -- --mode release` and the manual review in
  `governance/CHECKLIST.md` (`.claude/skills/governance-check/SKILL.md`).
- Weekly: `.github/workflows/governance-weekly.yml` runs `scheduled` mode and updates the issue "Governance weekly".
- Locally: the `pre-push` hook in `.pre-commit-config.yaml` runs the gate (release mode when pushing to `main`), and
  `scripts/guard-release.sh` refuses commands that push or merge to `main` while the gate fails, deploy with
  `wrangler --env production|staging`, migrate a non-local database or change the repository's visibility.
- Never silence a finding by loosening a register, growing a baseline or adding a `governance-allow` comment; fix it
  or record a reviewed exception with its reason. Baselines in `governance/baselines/` may only shrink.

## Planned

**Not built yet**; the AGENTS.md check skips this section. Move an item up when it lands.

- `AGENTS.md` guides for the entitlements and paywall features (`apps/web/src/features/entitlements/`,
  `apps/web/src/features/paywall/`), which exist without one.
- A standby merchant of record behind `BILLING_PRIMARY` (none chosen yet).
- DSA stage C judge; R2 media buckets and a regional cache; creating the Hyperdrive configs, Analytics Engine
  datasets and email queues (owner; the code already reads those bindings when present).
- Enforcing the document CSP (owner, runbook **Enforce the CSP**), applying `cloudflare/` and Cloudflare Access
  (owner, runbooks above), role mailboxes once the domain exists (`apps/web/src/config/business.ts`).
