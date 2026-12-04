# Governance

The rules about copyright, trademarks, claims, personal data, vendors, releases and risk live here as data, and a
gate checks the code against them on every PR and before every release:

```sh
npm run check:governance                     # pr mode (default)
npm run check:governance -- --mode release   # a PR into main or a push to main
npm run check:governance -- --only G-DOC-*   # a subset
```

The gate is `apps/web/scripts/governance/` (one file per check under `checks/`). The manual release review is
[CHECKLIST.md](CHECKLIST.md); the implementation log is [PROGRESS.md](PROGRESS.md). Plan:
`SYSTEM-DESIGN/plans/governance-plan.md` (outside this repo).

## Registers

Every register is validated by its zod schema in `apps/web/scripts/governance/registers.ts` (strict: unknown keys
fail). A missing or invalid register is reported by G-DOC-00; the checks that read it then skip it.

| File                                             | What it is                                                                                                                       |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| [logo-verdicts.yaml](logo-verdicts.yaml)         | One entry per brand: may its logo be shown (`ok`, `needs-permission`, `unclear`), on what basis and evidence. Created by T-002.  |
| [release-blocks.yaml](release-blocks.yaml)       | Sections, hubs and feature switches that must stay unreleased in named environments, with the exit conditions.                   |
| [data-inventory.yaml](data-inventory.yaml)       | Every cookie and browser-storage key, and every database table with its promised retention and what account deletion does to it. |
| [vendors.yaml](vendors.yaml)                     | Every third party that receives data or serves code: role, data, hosts, terms accepted, account security.                        |
| [claims.yaml](claims.yaml)                       | Wording banned on the pages that sell the site, and reviewed exceptions.                                                         |
| [license-allowlist.yaml](license-allowlist.yaml) | Licences an npm dependency may have, and reviewed exceptions.                                                                    |
| [legal-versions.yaml](legal-versions.yaml)       | Version and effective date of each legal page; `apps/web/src/config/legal-versions.ts` must match (G-PR-05).                     |
| [calendar.yaml](calendar.yaml)                   | Dated and recurring duties (renewals, drills, reviews).                                                                          |
| [risk-register.md](risk-register.md)             | Open and accepted risks with an owner and a review date (a Markdown table).                                                      |
| [threat-model.md](threat-model.md)               | Assets, actors, trust boundaries, entry points, top threats with their controls and proofs, known gaps (T-063).                  |
| [continuity.md](continuity.md)                   | Accounts the business depends on, where recovery material lives, how a trusted person takes over; owner checklist (T-063).       |
| [incident-log.md](incident-log.md)               | Incidents, newest first (stub until T-063).                                                                                      |
| `baselines/<check-id>.txt`                       | Findings that existed when a check was added; may only shrink. Only for checks with `baseline: true`.                            |

## Checks

One row per check in `CHECKS` (`apps/web/scripts/governance/checks/index.ts`); G-DOC-02 fails when this table and
`CHECKS` disagree. Modes: `pr` (default), `release` (a PR into main or a push to main), `scheduled` (weekly).

<!-- prettier-ignore-start -->
| ID | Area | Modes | Fails when | Data source |
| --- | --- | --- | --- | --- |
| G-ID-01 | identity | all (warn; error in release when the paywall or the newsletter is on in production) | `todoBusinessKeys()` is non-empty, or `business.DOMAIN` is still a `.example` placeholder | `src/config/business.ts`, `content/features.yaml`, `content/sections.yaml` |
| G-IP-01 | ip | all | A logo file (`logo`, `tech-icon`, `system-logo`; in-house `glyph-mark` marks excepted) has no `brand:` in its sidecar, its brand is not in `logo-verdicts.yaml`, its verdict is not `ok`, or `checkedOn` is more than 12 months old | `apps/web/assets/logos/**` sidecars, `logo-verdicts.yaml` |
| G-IP-02 | ip | all | The page loader no longer appends the list generated from `LICENSES.yaml` (`src/features/pages/attributions.ts`), an `attributionRequired` entry is not credited with its attribution text, a `licenseFile` is missing, or the page links a source that is not a `url`/`licenseUrl` in `LICENSES.yaml` | `apps/web/assets/LICENSES.yaml`, `content/pages/legal/attributions.mdx`, `src/features/pages/page-doc.tsx` |
| G-IP-03 | ip | all | "adapted from", "redrawn from" or "Figure N of/in/from" is in an asset's sidecar caption, or in the MDX tag that references it (or the line before or after), while its sidecar says `source: original` | asset sidecars, `content/**/*.mdx` |
| G-IP-04 | ip | all | A `reportedVia` (YAML question, follow-up, or an article's `<InterviewQuestion reportedVia>`) is not a list of `{ title, url }` with https URLs or backs no company tag; `companyTagBasis` marks a question without `source: outcome-school` or `reportedVia` as reported, or the representative labels say "reported" or "asked"; or code under `src/` words a company tag as reported outside `src/lib/company-tags.ts` | `content/question-bank/*.yaml`, `content/**/*.mdx`, `apps/web/src/lib/company-tags.ts`, `src/**` |
| G-IP-05 | ip | all | A package in `package-lock.json` has a licence (SPDX expression; none = `UNKNOWN`) that `license-allowlist.yaml` `allow` does not satisfy, and no exception with that package and licence | `package-lock.json`, `license-allowlist.yaml` |
| G-IP-06 | ip | all | Content (Markdown image, `<img>`, `<script>`, `<link>`, CSS `url()`, outside code) or `src/**` (a quoted URL of an image, script or font file) loads from a host that is not in `vendors.yaml`, the site's domain or a reserved example host | `content/**`, `src/**` (not tests), `vendors.yaml` |
| G-CL-01 | claims | all, baseline | A line of a file matched by `scan` matches a `banned` pattern, its `allowNear` does not match the line, and the file and phrase are not in `allowed` | `claims.yaml` |
| G-PR-01 | privacy | all | A quoted `tts_…` literal (or an `extraKeys` name) in `src/**` (not tests or comments) is not in `data-inventory.yaml` `storage`, or an inventory key without `managedBy` is no longer in the code | `src/**`, `data-inventory.yaml` |
| G-PR-02 | privacy | all | A host in the CSP (every optional tool on, page and DSA runner policies) or an `https://` literal in a `src/**` file that calls `fetch(` is not a host in `vendors.yaml` | `src/features/seo/security-headers.ts`, `src/**`, `vendors.yaml` |
| G-PR-03 | privacy | all | A table in the newest `apps/web/drizzle/meta/*_snapshot.json` is not in `data-inventory.yaml` `tables`, or an inventory table no longer exists | drizzle snapshot, `data-inventory.yaml` |
| G-PR-04 | privacy | release | A legal page differs from `origin/main` but its `version` in `legal-versions.yaml` is the same as on `origin/main` (or it has no entry); no `origin/main` is an error | `git diff origin/main`, `legal-versions.yaml` |
| G-PR-05 | privacy | all | A page's `version` in `legal-versions.yaml` differs from `LEGAL_VERSIONS` in `src/config/legal-versions.ts` (the source of the consent text versions), or either lists a page the other does not | `legal-versions.yaml`, `src/config/legal-versions.ts` |
| G-SEC-01 | security | pr/release (error at 7 days or less), scheduled (warn at 30 days or less) | An `osv-scanner.toml` exception has no id, reason or `ignoreUntil`, expires soon or has expired, is more than 90 days out, or more than 3 share one date | `osv-scanner.toml` |
| G-SEC-02 | security | all | `security.txt` has no valid `Expires`, it differs from `business.SECURITY_TXT_EXPIRES_ISO8601`, or it has passed (warn 60 days ahead) | `public/.well-known/security.txt`, `src/config/business.ts` |
| G-SEC-03 | security | all | A workflow `uses:` is not pinned to a 40-hex SHA (local `./` excepted), a container image has no `@sha256:` digest, or a workflow has no top-level `permissions:` | `.github/workflows/*.yml` |
| G-OPS-01 | ops | all | A migration SQL file not on `origin/main` drops a table or column, changes a type, sets NOT NULL, or adds a NOT NULL column without DEFAULT, without `-- governance-allow: G-OPS-01 <reason>` (no `origin/main`: warn in pr, error otherwise) | `apps/web/drizzle/*.sql`, `git ls-tree origin/main` |
| G-OPS-02 | ops | all | `wrangler.jsonc` `env.production.vars` sets `APP_ENV` to anything but `production`, or sets `ENABLE_TEST_LOGIN`, `TEST_LOGIN_KEY` or a `*DEBUG*` variable | `apps/web/wrangler.jsonc` |
| G-CAL-01 | ops | scheduled (warn; error once overdue) | A `calendar.yaml` item is due within its `warnDays`, overdue, never done (recurring) or has no date yet | `calendar.yaml` |
| G-REL-01 | release | all | A target in `release-blocks.yaml` is in a state its block forbids, or the target does not exist | `release-blocks.yaml`, `content/sections.yaml`, `content/features.yaml` |
| G-DOC-00 | docs | all | A register is missing or fails its schema | every register |
| G-DOC-01 | docs | all (warn; error in release) | An `open` or `accepted` risk has a review date in the past | `risk-register.md` |
| G-DOC-02 | docs | all | A check in `CHECKS` has no row in this table, or a row names no check | this file, `CHECKS` |
| G-DOC-03 | docs | all | A skill in `COVERED_SKILLS` (those that create or change content, assets, routes, migrations, sections, releases or legal text) never names `check:governance`, a skill folder is in neither `COVERED_SKILLS` nor `EXEMPT_SKILLS`, a covered skill is gone, or `.claude/settings.json` no longer runs `scripts/guard-release.sh` as a `PreToolUse` hook on Bash | `.claude/skills/*/SKILL.md`, `.claude/settings.json`, `checks/g-doc-03-agent-guidance.ts` |
<!-- prettier-ignore-end -->

The weekly run (`.github/workflows/governance-weekly.yml`) runs `scheduled` mode and keeps one issue titled
"Governance weekly" up to date with its findings.

## Output, exit codes, baselines and suppressions

- One line per finding: `G-DOC-01 error governance/risk-register.md:17  <what is wrong>  → <fix>`, then a table by
  area and a PASS/FAIL line. With `GITHUB_STEP_SUMMARY` set, the same goes to the job summary as Markdown.
  `--json <file>` writes the whole report (path relative to `apps/web` when run through npm).
- Exit 0 = no error; 1 = an error that is not baselined, a stale baseline entry, or a refused baseline update;
  2 = bad arguments. Warnings never fail the run.
- **Baselines** (`baselines/<check-id>.txt`, one finding key per line, `#` comments): a listed finding prints as
  `baselined` and does not fail. An entry whose finding is gone is an error. `--update-baseline` rewrites the files
  from the current findings and refuses (writing nothing) if that would add an entry, unless `--allow-grow` is
  also given. Only a check with `baseline: true` may have a file.
- **Inline suppression**: a comment `governance-allow: <check-id> <reason>` on the finding's line or the line
  before it. The reason is required; the finding is listed as `suppressed` with the reason. Use it rarely, and
  never for a check whose fix is to change the code.

## How to extend

- **New check**: add `apps/web/scripts/governance/checks/g-<area>-<nn>-<slug>.ts` exporting a `Check`; add it to
  `CHECKS`; add a test with a passing and a failing fixture; add a row to the table above (G-DOC-02 enforces this).
  Existing violations go into `governance/baselines/<id>.txt` only if `baseline: true`.
- **New logo**: add the brand to `logo-verdicts.yaml` with evidence first; then the file and the sidecar `brand:`.
- **New vendor / cookie / table**: add it to `vendors.yaml` / `data-inventory.yaml` in the same PR as the code; the
  privacy tables regenerate from them (T-046).
- **New risk or accepted exception**: add a row to `risk-register.md` with an owner and a review date.
- **Blocking a release**: add an entry to `release-blocks.yaml`; remove it only in a PR that shows the exit
  conditions met.

### Adding a check, step by step

1. Create `apps/web/scripts/governance/checks/g-<area>-<nn>-<slug>.ts`:

   ```ts
   import { finding, lineOf, type Check } from "../types";

   const check: Check = {
     id: "G-XX-01", // G-<AREA>-<NN>; area is one of AREAS in types.ts
     area: "privacy",
     title: "Short statement of the rule",
     severity: "error", // default severity of its findings
     modes: ["pr", "release", "scheduled"],
     baseline: false, // true only if existing violations may be listed in baselines/
     run(ctx) {
       const data = ctx.registers.vendors; // null when missing or invalid: G-DOC-00 reports it
       if (!data) return [];
       return [
         finding(check, {
           key: "stable/human-readable-key", // what a baseline file would list
           file: "apps/web/src/…", // repo-relative; with `line`, enables governance-allow
           line: lineOf(ctx.read("apps/web/src/…"), /pattern/),
           message: "what is wrong",
           fix: "exactly what to do",
         }),
       ];
     },
   };

   export default check;
   ```

   Read everything through `ctx` (`read`, `exists`, `trackedFiles`, `registers`, `sections`, `features`,
   `business`, `todoBusinessKeys`, `git`, `today`, `mode`); never `fs`, `process` or the clock. Reuse the app's own
   loaders rather than re-parsing formats.

2. Register it in `apps/web/scripts/governance/checks/index.ts`: one import line and one array line, in its area's
   block.
3. A new register: add its zod schema and an entry in `REGISTERS` in `registers.ts`, the file under
   `governance/`, and a row in the register table above.
4. Test it in `apps/web/tests/unit/governance/<check-file-name>.test.ts` with `fixtureContext(name, overrides)` from
   `helpers.ts`: one passing and one failing case. Fixture folders under `apps/web/tests/fixtures/governance/`
   are laid out like the repo (`governance/…`, `apps/web/content/…`).
5. Add its row to the check table above, and a line to [PROGRESS.md](PROGRESS.md).
6. Run `npm run check:governance` (and `-- --mode release`). If existing violations must be accepted for a
   `baseline: true` check, run `npm run check:governance -- --only <id> --update-baseline --allow-grow` once, and
   justify the baseline in `risk-register.md`.

## Local enforcement

- `scripts/guard-release.sh` refuses a push or merge to `main` while the gate fails in release mode, `wrangler` against
  staging or production, migrations against a remote database, and repository visibility changes.
- `.claude/settings.json` runs it before every shell command of a Claude Code session in this repository (a
  `PreToolUse` hook; exit code 2 blocks the command and shows the reason). Other agent tools should wire the same
  script to their own pre-command hook. G-DOC-03 fails if `.claude/settings.json` stops wiring it.
- **Sessions started in another folder** (working in a checkout or worktree of this repository by path) don't load
  this repository's `.claude/settings.json`. For them, `scripts/guard-release-hook.sh` is the hook: it exits 0 at
  once for commands that mention none of push, merge, wrangler, migrate, `gh repo` or `gh api`; otherwise it finds
  the folder the command targets (a leading `cd <path> &&`, else `git -C <path>`, else the payload's `cwd`), walks up
  to its git checkout, and runs that checkout's `scripts/guard-release.sh` with the same payload only when the
  checkout's `origin` ends with `/AI-ML.git` or `/AI-ML` (`GUARD_HOOK_REPO` changes the name). Any other folder
  passes untouched, and the hook never blocks on its own failure (it prints one line and exits 0). Install it once
  per folder you start sessions from:
  1. Copy it somewhere stable outside the worktrees, e.g.
     `cp scripts/guard-release-hook.sh ~/.claude/hooks/guard-release-hook.sh && chmod +x ~/.claude/hooks/guard-release-hook.sh`.
  2. In that folder's `.claude/settings.json`, add a `PreToolUse` hook on `Bash` whose command is the copy's
     absolute path:

     ```json
     {
       "hooks": {
         "PreToolUse": [
           {
             "matcher": "Bash",
             "hooks": [{ "type": "command", "command": "/Users/<you>/.claude/hooks/guard-release-hook.sh" }]
           }
         ]
       }
     }
     ```

  3. Check it: `printf '%s' '{"tool_input":{"command":"git push origin main"},"cwd":"<a worktree>"}' |
GUARD_GOVERNANCE_CMD=false ~/.claude/hooks/guard-release-hook.sh; echo $?` prints the guard's refusal and `2`.
     Re-copy the script when it changes (`apps/web/tests/unit/guard-release-hook.test.ts` covers it).
- `.pre-commit-config.yaml` runs the gate on `git push` for people (`pre-commit install --hook-type pre-push`).
- GitHub is the backstop: the `main` ruleset in `.github/rulesets/` requires the `ci-gate` check, which includes
  the `governance` job.
