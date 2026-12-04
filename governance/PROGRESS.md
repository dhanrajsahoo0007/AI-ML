# Governance plan: progress

Implementation log of the governance plan (`SYSTEM-DESIGN/plans/governance-plan.md`, outside this repo). After each
task card: one line under "Done" with the card id, commit or PR, date and anything left for the owner.

## Waiting on owner

Owner tasks from the plan (sections 6 and 7.1). Agents never do these; they are listed so nothing waits silently.

- [ ] **O-1** Make the GitHub repo private; then check the visibility of the related repos. Previously public
      content may be cached elsewhere (risk R-10).
- [ ] **O-2** Buy the domain (`tokenstoscale.com` at least); auto-renew on; registrar lock on.
- [ ] **O-3** Passkey or hardware-key 2FA on GitHub, Google, Cloudflare, Neon, Dodo, Resend, Sentry and the
      registrar; recovery codes in a password manager and one sealed paper copy.
- [ ] **O-4** After T-005 merges: apply the rulesets and create the `production` environment. Check that the GitHub
      plan supports rulesets on a private repo and the Actions minutes one CI run uses.
- [ ] **O-5** Fill `apps/web/src/config/business.ts`: seller legal name, a business address that is not a home
      address, prices, effective date, vendor regions (G-ID-01 lists what is still TODO).
- [ ] **O-6** Choose the seller entity; GST registration and LUT for exports, FIRA, FEMA purpose code, business bank
      account (CA).
- [ ] **O-7** Dodo Payments approval, including the 7-day refund policy and the EU withdrawal function; choose a
      standby provider.
- [ ] **O-8** Trademark search, then file "TokensToScale" in India (Class 41; consider 9 and 42); use ™ meanwhile
      (lawyer).
- [ ] **O-9** Google OAuth consent screen and brand verification on the real domain.
- [ ] **O-10** Accept and record each vendor's data-processing and acceptable-use terms in
      `governance/vendors.yaml` (the `TODO(owner)` fields).
- [ ] **O-11** One fixed-fee legal review: Terms, Privacy, Refunds, the "publicly reported questions" model, the logo
      policy, whether an EU/UK representative is needed (lawyer).
- [ ] **O-12** SPF, DKIM and DMARC on the domain and the `news.` subdomain; verify the domain in Resend.
- [ ] **O-13** Keep logs: data requests (answer within 30 days), refunds, takedowns, incidents
      (`governance/incident-log.md`).
- [ ] **O-14** Optional once revenue starts: cyber and professional-liability insurance.

## Done

- **T-010 Registers** (branch `feature/governance-gate`, 2026-12-03): every file in `governance/` except
  `logo-verdicts.yaml` (created by T-002 on another branch; its schema is in place and its absence is a warning).
  `/governance/` and `/apps/web/scripts/governance/` added to `.github/CODEOWNERS` and its test. Owner: the
  `TODO(owner)` fields in `vendors.yaml` (O-10) and the domain renewal date in `calendar.yaml` (O-2).
  `data-inventory.yaml` records six policy gaps between the privacy page and the code (`consent_log`,
  `subscription`, `customer`, `newsletter_subscriber`, `webhook_event`, `audit_log` notes); they are for T-045.
- **T-011 Check framework** (branch `feature/governance-gate`, 2026-12-03): `npm run check:governance` with
  `--mode`, `--only`, `--json`, `--update-baseline` / `--allow-grow`, inline `governance-allow`, the job summary
  and unit tests for the CLI and baselines.
- **T-012 Identity and release checks** (branch `feature/governance-gate`, 2026-12-03): G-ID-01, G-REL-01,
  G-DOC-01, G-DOC-02, plus G-DOC-00 (register schemas). Each has a passing and a failing fixture test.
  Release blocks also accept `feature:<name>` targets, so the paywall block from plan 8.3 is enforced by G-REL-01
  as well as G-ID-01.
- **T-013 Privacy checks** (branch `feature/governance-checks`, 2026-12-03): G-PR-01 (storage keys), G-PR-02 (CSP
  and fetch() hosts vs vendors), G-PR-03 (tables in the newest drizzle snapshot), G-PR-04 (legal page versions vs
  `origin/main`, release mode). No findings today.
- **T-014 IP asset checks** (same branch, 2026-12-03): G-IP-01 (logo verdicts; `logo-verdicts.yaml` is no longer
  optional), G-IP-02 (attributions page vs `LICENSES.yaml`, baseline of 6 for T-032: Pinecone and Excalidraw
  libraries not credited; KaTeX, Inter, Plus Jakarta Sans and JetBrains Mono credited but not in `LICENSES.yaml`),
  G-IP-03 (adapted figures marked original, baseline of 4 for T-031: the two BERT figures from Devlin et al.),
  G-IP-06 (hotlinked images, scripts, fonts; none today).
- **T-015 Claims checks** (same branch, 2026-12-03): G-IP-04 (company tags without `source: outcome-school` or
  `reportedVia`, baseline of 474 for T-030: 205 questions and 269 follow-ups), G-CL-01 (banned claims; baseline
  empty; five disclaimer lines reviewed into `claims.yaml` `allowed`, owner to confirm in O-11).
- **T-016 Licences** (same branch, 2026-12-03): G-IP-05 (SPDX expressions vs `license-allowlist.yaml`; new
  exceptions for the sharp Windows and WebAssembly builds and khroma, whose package has no licence field but an
  MIT licence file). The CI `governance` job uploads a CycloneDX SBOM (`npm run sbom -w web`): `npm sbom` refuses
  this tree because it ignores the root `overrides`.
- **T-017 Security config** (same branch, 2026-12-03): G-SEC-01 (osv exceptions), G-SEC-02 (security.txt
  Expires), G-SEC-03 (SHA-pinned actions, digest-pinned images, top-level permissions; the three Postgres service
  images in `ci.yml` are now pinned by digest), G-OPS-02 (no test-login or debug vars in production).
- **T-018 Migrations and calendar** (same branch, 2026-12-03): G-OPS-01 (destructive SQL in migrations not on
  `origin/main`), G-CAL-01 (weekly: duties due within warnDays).
- **T-021 Weekly workflow** (same branch, 2026-12-03): `.github/workflows/governance-weekly.yml` keeps the issue
  "Governance weekly" up to date. Not yet seen running (needs a merge to the default branch). The plan's osv scan
  and "Further reading" link check are not part of it yet.
- **T-022 Docs** (same branch, 2026-12-03): `.claude/skills/governance-check/SKILL.md`, steps in
  `review-before-merge` and `release-section`, "Governance" section and command in the root `AGENTS.md`. No Gemini
  command file (not in use).
- **T-023 Local enforcement** (same branch, 2026-12-03): `scripts/guard-release.sh` with unit tests, and the
  `pre-push` governance hook in `.pre-commit-config.yaml` (run `pre-commit install` again to get it). Wiring the
  guard as an agent pre-command hook (`.claude/settings.json`) is left to the coordinator.
- **T-050 Production migrations** (branch `feature/governance-ops`, 15692070, 2026-12-03):
  `.github/workflows/migrate.yml` (manual, `MIGRATE <environment>` confirmation, production only from `main`,
  staging from `development` or `main`), `npm run db:status -w web` prints pending SQL, Neon branch snapshot when
  `NEON_API_KEY` + `NEON_PROJECT_ID` exist (staging also needs `NEON_BRANCH_ID`). Runbook "Migrations" with the
  expand-then-code order; `add-migration` skill corrected (it claimed CI migrates production). Owner: the secrets
  and variables; delete old `pre-migrate-*` branches. Not run against a real database.
- **T-051 Backups and mirror** (same branch, f77395bb): `.github/workflows/backup-nightly.yml` (pg_dump 17 custom
  format, age encryption, R2, 30 daily + 12 monthly, failure issue "Backup failed"), `scripts/restore-drill.sh`
  (empty scratch database only), `.github/workflows/mirror-weekly.yml`; `roles.sql` grants `backup` and `app_rw`
  read access to the drizzle journal (owner: re-run it). Owner: age key pair, R2 bucket and token, `backup` role
  URL, mirror repository and token, first drill. **Open:** the privacy page says "rolling 30-day backups", but 12
  monthly copies keep data up to a year; fix the page (T-046 rest) or set `KEEP_MONTHLY` to 0.
- **T-052 Monitoring** (same branch, 39e22219, 81c7dae3): `/api/health?deep=1` with a valid `x-smoke-key` pings
  the database (2 s) and reports the applied migration; the smoke test reports it without enforcing it;
  `notify-rollback` job opens or comments on "Production rollback" / "Staging rollback". Runbooks "The site is
  down" and "A deploy rolled back". Owner: uptime monitor on `/api/health`, Sentry DSNs. No webhook notifier.
- **T-053 Deploy hardening** (same branch, d7f48cb3): `DEPLOY_REQUIRED=true` turns missing Cloudflare credentials
  into a failure; hotfix dispatch (`hotfix` + `HOTFIX`, main only) runs `ci.yml` with `hotfix: true`, skipping
  E2E, visual, a11y, leak, size-limit and Lighthouse; `ci-gate` accepts "skipped" only for those, only then;
  follow-up issue after a hotfix. Owner: set `DEPLOY_REQUIRED` per environment once its secrets exist.
- **T-054 Feature kill switch** (same branch, eda12ff2): `FEATURES_KILL` (`checkout`, `sign-in`,
  `newsletter-signup`, `api-writes`) in `route()` and the Better Auth `before` hook; 503 with `Retry-After: 300`.
  `api-writes` covers every state-changing request automatically, except sign-out and the one-click unsubscribe.
- **T-055 Size and cost guards** (same branch, e715ee71): Worker size gate after the OpenNext build in
  `deploy.yml` and `preview.yml` (`npm run worker:size -w web`), budget 9 MB gzipped because no local OpenNext
  build existed to measure; calendar items `worker-size-budget` (tighten to 1.2 x the first measured size) and
  `spending-alerts` (Cloudflare, Neon, Resend). Not run on a real bundle yet.
- **T-060 Document CSP** (branch `feature/governance-security`, 1ed2b536, 2026-12-03): the Worker
  (`apps/web/worker.mjs` → `apps/web/src/features/seo/csp.worker.ts`) reads each HTML response, gives a fresh nonce
  to every inline script it trusts (`document-csp.ts`: Next's payload pushes, Next's bootstrap and icon script,
  React's streaming runtime by SHA-256, the theme script, our speculation rules) and drops `'unsafe-inline'` from
  script-src. Pages stay prerendered (Next's own nonces would force per-request rendering; per-script hashes would
  not fit a header on the largest pages). `CSP_MODE` per environment in `wrangler.jsonc` (all `report-only`);
  enforced adds `upgrade-insecure-requests`. Turnstile's host joins script-src and frame-src when its site key is set.
  Styles keep `'unsafe-inline'`. Tests: `document-csp.test.tsx` (every tool on, light and dark, React runtime from
  Next's bundled React, a guard on new `<script>` in `src/`), `csp.worker.test.ts`, E2E `csp-enforced.spec.ts` (real
  pages under the enforced policy). Owner: runbook "Enforce the CSP", calendar `csp-enforce-staging` /
  `csp-enforce-production`. Not seen on a real Worker yet.
- **T-061 Staging exposure** (same branch, d4b9e1aa): test login only for APP_ENV local, test, preview (staging
  builds compile `/api/test/login` to a 404); smoke tests in `deploy.yml` and `preview-deploy.yml` send
  `CF-Access-Client-Id` / `-Secret` when `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET` both exist. Owner: runbook
  "Cloudflare Access for staging and previews", calendar `access-service-token`.
- **T-062 Edge rules as code** (same branch, 95c5e8a7): `cloudflare/` (WAF custom rules, hourly rate caps, bot
  settings, README, `apply.mjs` dry run by default, `npm run edge-rules`), tested against `crawlers.ts`,
  `RATE_LIMITS` and the API routes; never run with `--apply`. Turnstile required in production while the newsletter
  is on: a missing `TURNSTILE_SECRET_KEY` fails the config check and sign-ups fail closed (503). Owner: apply the
  rules (hourly periods may need `--max-period` on the zone's plan); JavaScript detections stay off until checked
  against the CSP.
- **T-063 Documents** (same branch, 8ab3bbc9): `SECURITY.md`, `governance/threat-model.md`,
  `governance/continuity.md`, `.env.example` and `apps/web/.env.example` (completeness test), root `AGENTS.md` env
  list, billing runbooks and Planned section refreshed. The founder address is written once
  (`apps/web/src/config/business.ts`); `security.txt` is generated from it (`npm run security-txt -w web`) and no
  workflow names an address. Owner: fill the continuity checklist (R-12 stays open), switch
  `SECURITY_CONTACT_EMAIL` and the other role addresses once the domain's mail exists (O-2, O-12).

- **T-030 Honest company tags** (branch `feature/governance-content`, a2a2253d): a tag is "reported" only with a
  basis in the data (`source: outcome-school`, or a new `reportedVia: [{ title, url }]` with https links on YAML
  questions, follow-ups and the `<InterviewQuestion>` prop); everything else is "representative". One function,
  `companyTagBasis` (`apps/web/src/lib/company-tags.ts`, re-exported by `question-bank.ts`), decides, and the same
  module owns every label: chips "Reported at" / "Practice for"; company headings "Reported at <Company>" /
  "Selected for <Company> interviews" with a one-line note each; `/companies` shows the two groups as separate lists.
  Intros, meta descriptions, OG images, mock loop, DSA label, case-study prompt chips, taxonomy leads and the
  `companies.yaml` header match. Counts: 420 reported (Outcome School) questions with tags; 474 representative (181
  own questions, 269 follow-ups, 24 article questions); 0 `reportedVia` yet. G-IP-04 now fails on a bad or orphan
  `reportedVia`, on a basis function that marks an unbacked question reported, on representative labels that say
  "report" or "ask", and on hard-coded reported wording under `src/`; no baseline. e2e `claims.spec.ts` updated (not
  run). Owner: approve the wording; add `reportedVia` only from public, non-NDA pages.
- **T-032 Generated attributions page** (same branch, 5bdb8952): `/legal/attributions` = short MDX intro + the list
  `attributionsMarkdown` (`apps/web/src/features/pages/attributions.ts`) builds from `LICENSES.yaml` at build time,
  with full licence texts from `apps/web/licenses/`. Added Inter, JetBrains Mono, KaTeX (fonts MIT, verified on the
  katex-fonts repository), Next.js, React, Motion, Base UI, Tailwind CSS, tw-animate-css, shadcn/ui, clsx,
  tailwind-merge, web-vitals, PostHog JS, CodeMirror, Pyodide; removed the unused Excalidraw entry (Excalifont,
  OFL-1.1, ships only inside exported Excalidraw diagrams and there are none) and Plus Jakarta Sans. G-IP-02 checks
  the loader still generates the list and every `licenseFile` exists; no baseline. `attributions` version
  `2026-12-draft-2`.
- **T-031 Paper figures** (same branch, d295e055): redesigned as our own: the encoder-decoder overview (paper
  Figure 1 two towers, bottom-up → two lanes read left to right, `laneShapes`/`laneMap` replace the Figure 1
  geometry and its locator, also used by `cross-attention`), scaled dot-product (Figure 2 left block stack → strip of
  score tables on "I love tea", mask as step 5), multi-head (Figure 2 right stacked projections → split, attend,
  rejoin with eight-slice bars), BERT input (Figure 2 grid of three embedding rows → three table lookups for one
  token), BERT recipe (Figure 1 two side-by-side bodies → three left-to-right rows sharing one encoder column).
  Sidecars `source: original`; papers cited in text only; `vaswani-2017-attention` removed. Other "after Figure/Table"
  wording reworded: attention arcs (our own layout), path length (data from Table 1, cited), feed-forward (§3.3
  cited), Jamba block (our grid layout; "layer pattern as described by Lieber et al."). No "adapted from" remains on
  a figure; the remaining uses are Outcome School text (licensed, NOTICE.md) and legal pages. G-IP-03 no baseline.
  Visual baselines for these figures are stale (not regenerated: no Docker).
- **T-034 Originality review** (same branch, see commit below):
  - `genai-system-design/case-studies/design-interview-framework.mdx`: **changed.** Removed the timing quoted from
    Educative's paid course ("deep dive at minute 17"); the step order no longer says it follows Chip Huyen's
    write-up (reasoned in our own words, kept as a plain citation); the sentence naming Hello Interview and
    ByteByteGo frameworks made generic; PracHub book-review link removed from Further reading. The ten steps, time
    plan, examples and numbers are our own (ByteByteGo's is a seven-step model-centred framework); Hello Interview
    and ByteByteGo stay as plain Further-reading citations.
  - The RAG-at-scale pages planned from the video topic list ("RAG at 10 Million Documents", Code with Lucian):
    `rag-at-scale.mdx` **changed**: the "nine systems in three groups" framing and the "three systems" headings
    echoed the video's component map; reframed around what each number breaks (headings "what the scans and formats
    break", "what 64 million chunks break", "what a million users break"); `scale-map` title and
    `rag-fundamentals.mdx` pointer updated. Running example, numbers, figures and sources are our own. Not watched:
    the review compared against the plan's topic list, not the video itself.
    `document-parsing-and-layout`, `metadata-extraction-and-enrichment`, `vector-search-at-scale`,
    `rag-security-and-red-teaming`, `rag-production-operations`: **original, no change.** Topics overlap the video
    (tool names, hybrid search, red teaming) but structure follows the house template, the Brightpost example and
    primary sources (papers, vendor docs).
  - The six newest pages by git log (`rag-scenario-new-data-source`, `rag-online-evaluation-and-feedback`,
    `rag-scenario-document-deletion`, `rag-scenario-vector-store-migration`, `rag-robustness-evaluation`,
    `rag-scenario-llm-upgrade`): **original, no change**; none comes from the video; sources are vendor docs and
    papers, cited in Further reading.

## Status on 2026-12-03 (work paused: weekly usage limit)

Plan: `plans/governance-plan.md` in the SYSTEM-DESIGN repo. Card ids below are from that plan.

### Landed on `development`

| Card                | What                                                                                                                                                                                | State                                                                       |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| T-001               | OSV exceptions renewed and staggered; `@lhci/cli` 0.16.1, `cross-spawn`, `ws`, `glob` 14 and `minimatch` 11 updated; 4 new reasoned exceptions; 5 reviewed gitleaks false positives | `osv` and `gitleaks` passed in a manual CI run                              |
| T-002               | Logo rule: 84 brand logos removed, 10 kept, name and monogram fallbacks, `governance/logo-verdicts.yaml`                                                                            | Unit tests pass; e2e and visual baselines not re-run                        |
| T-003, T-004        | Outcome School credit only where true, "publicly reported" wording, pricing bullets from the registry, footer trademark notice                                                      | Unit and e2e (chromium) passed on its branch                                |
| T-005               | `ci-gate` job and `.github/rulesets/*.json`                                                                                                                                         | Rulesets not applied (owner)                                                |
| T-010, T-011, T-012 | Registers, check framework, checks G-DOC-00, G-ID-01, G-REL-01, G-DOC-01, G-DOC-02                                                                                                  | `check:governance` passes in `pr` and `release` mode                        |
| T-020               | `governance` job in `ci.yml`, part of `ci-gate`                                                                                                                                     | Not yet seen running in CI                                                  |
| T-035, T-036        | Root `LICENSE` and `NOTICE`; terms clauses on AI-assisted content and corrections                                                                                                   | Owner to confirm the wording                                                |
| T-040 (part)        | Newsletter broadcast refuses to send with TODO seller details                                                                                                                       | Unit test passes                                                            |
| T-046 (part)        | Sentry replay off, Global Privacy Control honoured, auth cookie prefix `oa` to `tts`                                                                                                | Unit tests pass; DB-backed auth tests not run locally                       |
| T-048 (part)        | Grievance officer block on the contact page                                                                                                                                         | Done                                                                        |
| CI repair           | e2e specs pick pages from the section registry; content-protection spec fixed for Firefox and WebKit                                                                                | Production profile proven locally; preview, billing and WebKit not verified |

### Known red or unverified

- **Visual baselines are stale.** Footer, logo and wording changes alter most screenshots. Run
  `APP_ENV=production npm run build` then `npm run e2e:visual:update -w web` (Docker), review and commit the PNGs.
- **Lighthouse** fails about 3 runs in 10 on total blocking time for
  `/ai-system-design/genai-system-design/transformer-architecture` (median 211 ms, budget 150 ms). Needs less script
  work on that page or an owner decision on the budget.
- **e2e-preview-profile, e2e-billing, WebKit and iPhone projects:** fixed in the specs but only CI can confirm.
- **CI does not start on pull requests** (no checks on PR 16, on open or on push). Cause unknown; pushes to
  `development` and manual `workflow_dispatch` runs do start.
- Local note: `src/generated/` is ignored. Run `npm run assets -w web` after switching branches, or logo tests fail
  on stale data. Two worktrees must not share port 3100 for e2e; set `E2E_PORT`.

### Not started

- Wave 1 is done on `feature/governance-checks` (see Done above); not yet merged into `development`.
- Wave 2: T-030 (181 unsourced company tags), T-031 (paper figures), T-032 (generated attributions page; the
  hand-written page still names removed logo sources), T-033 exit work, T-034.
- Wave 3: T-040 rest (only its newsletter part landed); T-041 to T-049 are done on feature branches (see below).
- Wave 2: T-033 exit work. (T-030, T-031, T-032 and T-034 are done on `feature/governance-content`, not merged; see
  Done.)
- Wave 3: T-041 (newsletter list sync), T-042 (scheduled jobs), T-043 (refund cancels subscription), T-044
  (checkout consent and price), T-045 (retention and deletion; six gaps are listed in `data-inventory.yaml`),
  T-046 rest (generated cookie table), T-047 (terms at sign-up), T-048 rest (accessibility page, contrast),
  T-049 (adult box at checkout).
- Wave 4: T-050 to T-055. Wave 5: T-060 to T-063. Wave 6: T-070.

### Done on `feature/governance-billing` (2026-12-03, not pushed)

- **T-043** refund or lost dispute cancels the subscription at the provider (d6e6fda6). Migration
  `0003_refund_cancels_subscription`. Owner: confirm in Dodo's docs or support whether a refund cancels the
  subscription by itself (our cancel stays as the safety net either way); `e2e-billing` has no refund-then-cancel
  case yet.
- **T-042** Cron Triggers run the scheduled jobs (5891766a, retention added in 759eca00). Owner: the jobs need
  `DATABASE_URL` as a Worker secret (or the Hyperdrive binding) in staging and production; crons count against the
  account's Cron Trigger limit (2 per deployed environment).
- **T-041** newsletter list sync with Resend, both ways; broadcast diff and once-only guard (1c842614). Migration
  `0004_newsletter_list_sync`. Owner: subscribe the Resend webhook to `contact.updated` and `contact.deleted`; the
  broadcast step of `newsletter-send.yml` needs `DATABASE_URL` and `APP_ENV` (workflow owned by another agent).
- **T-045** deletion keeps consent and suppression without identity; retention job; privacy page §6 and the register
  agree (759eca00). Migration `0005_retention_and_anonymised_deletion`. Owner: set `PRIVACY_HASH_SECRET` (32+
  characters, never rotated) in staging and production before account deletion or newsletter sign-up is used there;
  lawyer to confirm every retention period; confirm the Neon restore window is 30 days or less.
- Wave 4: T-050 to T-055 done on `feature/governance-ops` (not merged). Wave 5: T-060 to T-063. Wave 6: T-070.

### Done on `feature/governance-checkout` (2026-12-03, not pushed)

- **T-044** checkout disclosures and the refund/withdrawal request (ecf42a6e). `/checkout` shows plan, regional
  price estimate (shared with `/pricing` through `apps/web/src/config/price-estimate.ts`), interval, automatic
  renewal and next renewal date, and adds the unticked, required automatic-renewal box (consent kind `auto_renewal`,
  version `auto-renewal-2026-12/<plan>/<usd-price|unpriced>`, re-checked by the checkout API from the same request).
  `/pricing` says "plus applicable taxes, shown at checkout". Account → Billing: "Request a refund or withdraw from
  the contract" (`POST /api/billing/refund-request`, rate limit `refund` / `RL_REFUND` in every wrangler
  environment, table `refund_request`, one open request per subscription; emails the billing address and a receipt
  to the buyer; issues no refund). Migration `0006_checkout_disclosures_refund_requests`. Owner: close requests by
  hand (`status` refunded/declined/closed plus `closed_at`) until an admin view exists; the refunds page now points
  to the form (lawyer to review); a request whose email failed has `notified_at` NULL and is not retried.
- **T-049** "I am 18 or older." box at checkout, logged as `age_confirmation` / `checkout-adult-2026-12` (ecf42a6e).
  Sign-in age wording unchanged.
- **T-047** sign-up statement next to Continue with Google; new accounts get `terms` (`signup-terms-2026-12`) and
  `privacy` (`signup-privacy-2026-12`) consent rows when the account is created through `/sign-in` (96fe63a1). No
  back-fill. Lawyer: whether "confirm you've read our Privacy Policy" is the right wording for the `privacy` row.
- **T-046 rest** privacy page cookie and storage table generated from `governance/data-inventory.yaml` at build time,
  with a test that the rendered table equals the register; GPC, no session replay, refund requests and the new
  consent records added (bdaa06d6). `privacy` 2026-12-draft-3, `refunds` 2026-12-draft-2. The replay removal and
  the GPC check themselves had already landed. Lawyer: the reworded cookie section (no banner).
- **T-048 rest** `/accessibility` statement, route, sitemap, footer link, axe coverage (ce1e36de, 8937d12a). The
  `/interviews` and `/companies` contrast allow-list was already empty (d4c740ef). Visual baselines that show the
  footer change (one new link) must be regenerated by the owner of the visual job.

### Review fixes (`fix/governance-review`, 2026-12-03, not pushed)

Independent review of billing, retention, scheduled jobs and legal consistency. Every finding was confirmed in the
code before it was changed.

- **A1** payment before subscription (8c35ffae): `payment.provider_subscription_id` (migration
  `0007_payment_provider_subscription_id`), back-fill on the subscription snapshot, both events serialised on the
  subscription's advisory lock; a refund with no subscription reference revokes the user's live subscriptions.
- **A1b** refund rule (cfac072f): a full refund ends access and cancels only when no other payment of the
  subscription still pays for the period (another succeeded, partly refunded or won payment stored at most 7 days
  before it, or any time after it); partial and duplicate-charge refunds keep Pro and write
  `billing.refund_access_kept`. A lost dispute always ends access. `refunds` 2026-12-draft-3, `terms`
  2026-12-draft-2. New `apps/web/src/features/billing/AGENTS.md`.
- **A2** (500aa529): `subscription.user_id` nullable, `ON DELETE SET NULL` (migration
  `0008_subscription_survives_account_deletion`); deletion marks cancelled subscriptions and closes open refund
  requests; retention deletes payments and orphaned subscriptions 8 years after their last change. `privacy`
  2026-12-draft-4.
- **A3** (132eb474): `audit_log` kept 13 months, pruned daily through `prune_audit_log()` (migration
  `0009_audit_log_retention`, SECURITY DEFINER). Owner: re-run `apps/web/src/server/db/sql/roles.sql` after the
  migration.
- **B1** (b0bf2dad): scheduled jobs hold a `job_lease` row (migration `0010_job_lease`) instead of a session
  advisory lock.
- **B2** (b31120b8): renewal reminders cover `[now, now + 8 days)`; a skipped day is caught up.
- **B4** (b1815edb): hourly `billing.refund-notifications` retries failed refund request emails (8 tries; migration
  `0011_refund_request_notify_retry`).
- **B5** (78b5e57b): `apps/web/src/config/legal-versions.ts`; consent versions that name a legal page carry its
  version; new check G-PR-05.
- **B6** (aaf57eeb): contact page defers to the copyright page; the gate and checklist say 14 days' notice.
- **B7** (40aad2a0): `scripts/guard-release.sh` catches `+main` refspecs and a bare push to an upstream `main`.
- **B8** (88e4650e): `BACKUP_REQUIRED` variable, prune by age as well as count; privacy page and `vendors.yaml` name
  the nightly encrypted copies and GitHub.
- **B9** (e1874f12): an effective tier change queues the newsletter list sync.
- Not changed: `apps/web/src/features/auth/auth.test.ts` "is not registered unless APP_ENV allows it" fails on the
  base commit too (it expects test-login on staging, which T-061 removed); left for its owner.

## Close-out on 2026-12-03 (T-070)

An independent read-only review of everything between `origin/main` and the integration branch found 3 blocking and
9 should-fix defects; all 12 are fixed (section "Review fixes" above). Final local verification of the integration
branch: typecheck, lint (0 errors), format, knip, check:agents-md, check:brand, content-check, `check:governance` in
pr, release and scheduled modes (22 checks, 0 errors, 0 baselined), and `REQUIRE_DB=1 npm test` on a throwaway
Postgres 17 (224 files, 5,139 tests) all pass. Visual baselines were regenerated in Docker on a production build.

### Still open

| What                                                                                      | Why it is open                                                                                                                                                 | Who                        |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Lighthouse on the Transformer article                                                     | Decided 2026-12-04: that page has its own 250 ms total-blocking-time budget (risk R-14); every other page keeps 150 ms. Trim the page later and lower it again | done; review by 2027-03-31 |
| Signed-out practice-lab pages log a 401 from `/api/practice` in the browser console       | Fails the preview crawl on Node 25 only; CI (Node 22) passes. Skip the request when signed out, answer 200, or accept it                                       | owner decision             |
| T-033 exit work: DSA originality, AI-assisted-coding scenarios built on candidate reports | Parked by the owner; both are release-blocked in `governance/release-blocks.yaml`                                                                              | owner, later               |
| CSP rewriter, scheduled jobs, backups, migrate, mirror, edge rules, Cloudflare Access     | Built and unit-tested; none has run on real infrastructure                                                                                                     | owner setup, then staging  |
| Every workflow that needs secrets                                                         | Skips with a notice until its secrets and variables exist (lists in root `AGENTS.md`, Runbooks)                                                                | owner setup                |
| Migrations 0003 to 0011                                                                   | Must be applied before this code is deployed against a real database; re-run `roles.sql` after 0009                                                            | owner (migrate workflow)   |
| Visual baselines `legal-*` (`tests/e2e/__screenshots__/visual.spec.ts/`)                  | The draft notice (2026-12-04) changes `/legal/terms`; regenerate in Docker (`npm run e2e:visual:update -w web`) and review the PNGs                            | next visual run            |
| `apps/web/tests/e2e/admin.spec.ts` with the database for `/admin/refunds`                 | Not run locally (needs a preview build with test-login); the route and queries are covered by `refund-admin.integration.test.ts`                               | CI                         |
| `scripts/guard-release-hook.sh` installed for the folder sessions start from              | Installing it edits a `.claude/settings.json` outside this repository (`governance/README.md`, Local enforcement)                                              | owner                      |
| A refund that ended access for a billing error still uses up the guarantee                | The provider doesn't tell us why a refund was issued; the refunds page does not say otherwise                                                                  | owner decision             |
| Legal wording, retention periods, the refund rule, the "no cookie banner" position        | Written to match the code, not reviewed by counsel                                                                                                             | owner, lawyer              |
| Owner steps O-1 to O-14                                                                   | See "Waiting on owner" at the top                                                                                                                              | owner                      |

## Hardening on 2026-12-04

Branch `feature/governance-hardening` (not pushed).

- **A1** (dd1d566a): while a business value a site page uses is still TODO (`todoBusinessKeys()`), the page shows a
  draft notice at the top, is `noindex` and is left out of the sitemap; all three go away once the values are filled
  (`apps/web/src/features/pages/draft.ts`, `page-doc.tsx`, `site-page.tsx`, `apps/web/src/app/sitemap.ts`). Today
  that is terms, privacy, refunds, copyright, contact and security. Tests: `draft.test.ts` (both states) and a
  `draft legal pages @core` case in `apps/web/tests/e2e/seo.spec.ts`. Public sentence added: "This page is a draft
  and is not yet in effect. TokensToScale does not take payments yet."
- **A2** (420058db): only a refund that ended access (a full refund no other payment of the same subscription
  covers) uses up the 7-day guarantee; partial refunds and refunds of duplicate charges or earlier periods don't.
  `guarantee.test.ts`. The refunds page already says nothing that contradicts it: unchanged, no version bump.
- **A3** (2d69aebd): `/admin/refunds` (open and recent requests, no note in the list) and `/admin/refunds/<id>` (the
  note, audited view), closing through `POST /api/admin/refund-requests` (admin, fresh sign-in, zod, the `refund`
  limit, `admin.refund_request_closed` audit row). It never issues a refund. `refund-admin.integration.test.ts`.
- **B1-B3** (90ec19c3): every content, asset, route, migration, section, release and newsletter skill now carries
  its governance step where it applies and names `npm run check:governance`; new skill `change-legal-or-privacy`;
  root `AGENTS.md` golden rule 12 (governance) and corrected section table, API list and `CSP_MODE` values.
- **B4** (0ddd20e4, 590011f8): `scripts/guard-release-hook.sh` for sessions started outside the repository;
  `apps/web/tests/unit/guard-release-hook.test.ts`; install steps in `governance/README.md`.
- **B5** (c2a5a41a): G-DOC-03 fails when a covered skill doesn't name the gate, a skill is unclassified, or
  `.claude/settings.json` stops wiring `scripts/guard-release.sh`.
- Verified: typecheck, lint (0 errors), format, knip, check:agents-md, check:brand, content-check,
  `check:governance` in pr and release modes (0 errors), `REQUIRE_DB=1 npm test` (231 files, 5,196 tests) on a
  throwaway Postgres 17, one production build, and the seo, admin (signed-out) and content-protection E2E specs.
