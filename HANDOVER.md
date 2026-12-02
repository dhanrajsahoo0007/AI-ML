# Handover: governance gate (T-010, T-011, T-012)

Branch `feature/governance-gate`, WIP commit `eb86a7a6`. Plan: `/Users/dhanraj/Workspace/SYSTEM-DESIGN/plans/governance-plan.md` (sections 5, 6, 7.2, 8.2, 8.3).
**Nothing has been run yet**: no typecheck, lint, prettier, knip or test on any file below. Delete this file before the PR.

## Finished (written, unverified) in `apps/web/scripts/governance/`
- `types.ts`: `Severity`, `Mode`, `Area`, `Finding`, `Check` as in plan 5.1; `MODES`, `AREAS`; `Context`; `FeatureSwitches`; helper `finding(check, {...})` (fills id and default severity).
- `registers.ts`: strict zod schema per register, `REGISTERS` table (`file`, `format: yaml | risk-table`, `schema`, `optional`), `loadRegister(name, read)` returning `RegisterStatus` (`state: ok | missing | invalid`, `data`, `issues`). Helpers: `TODO_OWNER`, `isIsoDate`, `hostMatches` (for G-PR-02), `compilePattern` (turns a leading `(?i)` into the `i` flag, for G-CL-01), `markdownTables(text)` (rows with line numbers), `RISK_COLUMNS`.
- `context.ts`: `createContext(options)`, `REPO_ROOT`, `filesOnDisk(root)` (file list for fixtures). Injectable: `repoRoot`, `mode`, `today`, `checkIds`, `readFile`, `trackedFiles`, `git`, `business`.
- `baseline.ts`: `applyBaselines(ctx, ran, findings)` gives `{ baselined, remaining, problems }` (stale entry, baseline for a `baseline: false` check and baseline for an unknown id are errors); `updateBaselines(ctx, ran, findings, allowGrow)` refuses and writes nothing if it would add an entry; `CRASH_KEY`.
- `report.ts`: `buildReport`, `formatText` (finding lines + area table + verdict), `formatMarkdown` (step summary), `formatJson`.

## Not started
- `scripts/governance/index.ts` (CLI and runner) and `checks/index.ts`, all five check files, every test and fixture.
- The whole `governance/` tree (T-010), CODEOWNERS + `tests/unit/codeowners.test.ts`, the `check:governance` scripts in both `package.json` files.

## Design decisions (intended, so the missing parts fit)
- `ctx.appDir` = `"apps/web"` and `ctx.governanceDir` are repo-relative; `ctx.read(file)` takes repo-relative paths, returns `null` if missing.
- `ctx.registers.<name>` is `null` when missing or invalid; the check returns `[]` and G-DOC-00 reports it via `ctx.registerStatus(name)`.
- Missing register: error, except `logoVerdicts` (`optional: true`, warn) until T-002 merges. This is stricter than the brief ("missing = warn"); change it if unwanted.
- `ctx.checkIds` is passed in by the runner so G-DOC-02 needs no circular import of `CHECKS`.
- Runner plan for `index.ts`: `parseArgs`, `runCli(argv, deps)` returning the exit code (0 pass, 1 errors / stale baseline / refused growth, 2 usage), guarded `main`. Order: select by `--only` (`*` globs) and mode, run each check in try/catch (a crash = error finding with key `CRASH_KEY`), suppress, `applyBaselines`, report. `--allow-grow` only with `--update-baseline`.
- Suppression: `governance-allow: <id> <reason>` on the finding's line or the one before; needs `file` and `line`; reason mandatory.
- Checks: default export of a `Check`, files `g-doc-00-registers`, `g-id-01-business-identity`, `g-rel-01-release-blocks`, `g-doc-01-risk-reviews`, `g-doc-02-readme-table`. In `checks/index.ts` and the README, group by area with a comment or heading per area so parallel additions land in separate hunks. Wrap the README check tables in `<!-- prettier-ignore-start/end -->` (Prettier re-aligns whole tables).
- Planned extras beyond plan 5.3: G-ID-01 also flags `business.DOMAIN` ending in `.example`; G-DOC-01 also runs in `scheduled` (warn).
- Register formats beyond plan 5.4: storage items have `setIn`, `managedBy`, `devOnly`; top-level `extraKeys`; tables have `notes`; vendor role adds `identity-provider`; calendar has `lastDone`; legal versions are keyed by slug with `file`; risk table columns are `ID | Risk | Owner | Status | Why | Review by`.
- Test helper planned: `tests/unit/governance/helpers.ts` with `fixtureContext(name, overrides)` using `filesOnDisk`.

## Repo facts to reuse
- Sections: `parseRegistry(text, file)` in `src/features/sections/registry.ts` gives `SectionEntry[]` with `release` and `hubRelease` per env. Hub state = section state unless `hubRelease[hub][env]` is `off`.
- Features: use `featuresSchema` from `src/features/sections/schema.ts`. Do not import `src/config/features.ts` (it reads `process.cwd()` at import and returns only the current env).
- `business`, `todoBusinessKeys()` in `src/config/business.ts`; the rule is `value.includes("TODO")`, so `DOMAIN = "todo-domain.example"` is not caught.
- YAML: `js-yaml`; registers load with `yaml.CORE_SCHEMA` so dates stay strings.
- Scripts run as `node --import ./scripts/ts-hooks.mjs <file>` (type stripping: `import type`, no enums). Vitest includes `tests/unit/**/*.test.ts`; knip treats `scripts/**` and `tests/**` as entries.
- Release-block target for the scenarios hub: `ai-assisted-coding/scenarios` (hubs are `guide`, `scenarios`; no `hubRelease` today).
- Tables (newest snapshot `drizzle/meta/0002_snapshot.json`, 18): account, session, user, verification, customer, entitlement, fx_rate, payment, subscription, webhook_event, newsletter_event, newsletter_subscriber, audit_log, bookmark, consent_log, practice_rating, practice_story, progress. All user FKs cascade except `payment.user_id` (set null); `audit_log`, `webhook_event`, `verification`, `fx_rate` have no user FK.
- Policy gaps to record in `data-inventory.yaml` notes: `consent_log` and `subscription` cascade on account delete, but privacy.mdx promises 3 years and 8 years; `newsletter_subscriber` cascades though a suppression record is promised.
- Storage keys verified by grep: all of plan 8.2. Auth cookies are `oa.session_token`, `oa.session_data` (plus `__Secure-`), built by better-auth (`cookiePrefix: "oa"` in `features/auth/server.ts`), not literals.
- Vendor hosts in code: `static.cloudflareinsights.com`, `cloudflareinsights.com`, `challenges.cloudflare.com`; `accounts.google.com`, `lh3.googleusercontent.com` (better-auth also calls `oauth2.googleapis.com`, `www.googleapis.com`); `test.dodopayments.com`, `live.dodopayments.com`; `api.resend.com`; `us.i.posthog.com`; Sentry from the DSN; `cdn.jsdelivr.net`; Neon has no literal. privacy.mdx also lists Better Stack (no code).
- Legal pages: attributions, copyright, privacy, refunds, terms.

## Gotchas
- Prettier checks `governance/**` and fixture YAML/Markdown; `apps/web/content` is ignored.
- `registers.ts` `lineOf` reads `row?.line` on an untyped row; expect a typecheck fix there. Zod is v4.
- Baselines are read from disk with `fs`, not through `ctx.read`, so tests of them need a temp dir.
